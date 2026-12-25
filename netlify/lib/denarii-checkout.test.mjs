import assert from 'node:assert/strict';
import { test } from 'node:test';
import { denariiCheckoutParams, ownsStripePayment, recordCatalogPurchase } from './denarii-checkout.mjs';
import { handler, processStripeEvent } from '../functions/legion-payments-background.mjs';
import { handler as synchronousHandler } from '../functions/legion-payments-webhook.mjs';
import apiHandler from '../functions/legion-api.mjs';

const buyer = { id: 'fixture-buyer', email: 'buyer@example.invalid' };
const params = denariiCheckoutParams({ id: 'recruit', cents: 1, denarii: 999 }, buyer, 'https://example.invalid');
const session = {
  id: 'cs_fixture', object: 'checkout.session', status: 'complete', mode: params.mode,
  client_reference_id: params.client_reference_id, customer_email: params.customer_email,
  payment_intent: { id: 'pi_fixture' }, payment_status: 'paid',
  amount_total: 500, currency: 'usd', metadata: params.metadata,
};
const eventFor = (object, type = 'checkout.session.completed') => ({ id: 'evt_fixture', type, data: { object } });

test('checkout params use catalog values and bind both provider objects to the owner', () => {
  assert.equal(params.line_items[0].price_data.unit_amount, 500);
  assert.equal(params.metadata.denarii_amount, '400');
  assert.throws(() => denariiCheckoutParams({ id: 'unknown' }, buyer, 'https://example.invalid'));
  assert.equal(ownsStripePayment(session, buyer), true);
  assert.equal(ownsStripePayment(session, { id: 'other' }), false);
  assert.equal(ownsStripePayment({ object: 'payment_intent', ...params.payment_intent_data }, buyer), true);
  assert.equal(ownsStripePayment({ object: 'charge', ...params.payment_intent_data }, buyer), false);
});

test('both entry points export the same locked handler', async () => {
  assert.equal(synchronousHandler, handler);
  assert.equal((await handler({ httpMethod: 'GET' })).statusCode, 405);
  assert.equal((await synchronousHandler({ httpMethod: 'POST' })).statusCode, 503);
});

test('payment dispatch rejects guarded routes and non-string route names', async () => {
  const invoke = functionName => apiHandler(new Request('http://localhost/.netlify/functions/legion-api', {
    method: 'POST', body: JSON.stringify({ functionName }),
  }));
  for (const action of [
    'sendGift', 'requestWithdrawal', 'requestPayout', 'processPayoutWithKyc', 'stripeConnectOnboard',
    'stripeConnectStatus', 'liveStripeTest', 'retryPayment', 'cancelSubscription', 'createDenariiCheckout',
    'createTipCheckout', 'createFanClubCheckout', 'createCreatorMonetizationCheckout', 'createBrandSubscription',
    'createHostSubscription', 'createPPVCheckout', 'createCampaignCheckout', 'startStreamLottery',
    'enterStreamLottery', 'drawStreamLottery', 'claimDailyReward', 'processCreatorReferral',
  ]) {
    const result = await invoke(action);
    assert.equal(result.status, 503, action);
    assert.equal((await result.json()).code, 'PAID_LAUNCH_PAUSED', action);
  }
  for (const value of ['', [], {}, 1, null]) assert.equal((await invoke(value)).status, 400);
  for (const value of ['nonexistent', 'constructor', 'toString']) assert.equal((await invoke(value)).status, 404);
});

test('paid Denarii fulfillment uses the transactional RPC with catalog amounts', async () => {
  await processStripeEvent({ rpc: async (name, args) => {
    assert.equal(name, 'record_currency_purchase');
    assert.equal(args.p_user_email, buyer.email);
    assert.equal(args.p_amount_denarii, 400);
    assert.equal(args.p_amount_usd, 5);
    assert.equal(args.p_stripe_session_id, 'cs_fixture');
    assert.equal(args.p_stripe_payment_intent_id, 'pi_fixture');
    return { data: 'fixture-receipt', error: null };
  } }, eventFor(session));
});

test('legacy, mismatched, and malformed Denarii sessions cannot write', async () => {
  for (const changes of [
    { metadata: { ...session.metadata, catalog_version: undefined } },
    { metadata: { ...session.metadata, catalog_version: 'unknown' } },
    { metadata: { ...session.metadata, denarii_amount: '401' } },
    { amount_total: 499 }, { currency: 'eur' }, { status: 'open' }, { object: 'payment_intent' },
    { payment_intent: { id: 12 } }, { client_reference_id: ' ' }, { customer_email: 'other@example.invalid' },
  ]) {
    await assert.rejects(processStripeEvent({}, eventFor({ ...session, ...changes })), /Invalid .*checkout/i);
  }
});

test('unpaid sessions and zero-payment subscriptions do not fulfill; wrong type or currency rejects', async () => {
  const subscription = { ...session, mode: 'subscription', subscription: 'sub_fixture', metadata: { purchase_type: 'fan_club' } };
  await processStripeEvent({}, eventFor({ ...session, payment_status: 'unpaid' }));
  await processStripeEvent({}, eventFor({ ...subscription, payment_status: 'unpaid' }));
  await processStripeEvent({}, eventFor({ ...subscription, payment_status: 'no_payment_required' }));
  await assert.rejects(processStripeEvent({}, eventFor({ ...subscription, mode: 'payment' })), /Invalid paid/);
  await assert.rejects(processStripeEvent({}, eventFor({ ...subscription, currency: 'eur' })), /Invalid paid/);
});

test('later paid event and a replay use the same checkout session receipt', async () => {
  const receipt = { user_email: buyer.email, amount_denarii: '400', amount_usd: '5.00', status: 'completed', stripe_payment_intent_id: 'pi_fixture' };
  let attempts = 0;
  const db = {
    rpc: async (name, args) => {
      assert.equal(args.p_stripe_session_id, 'cs_fixture');
      attempts += 1;
      return attempts === 1 ? { data: 'fixture-receipt' } : { error: { code: '23505' } };
    },
    from: (table) => {
      assert.equal(table, 'currency_purchases');
      return { select: () => ({ eq: (column, id) => {
        assert.equal(column, 'stripe_session_id');
        assert.equal(id, 'cs_fixture');
        return { maybeSingle: async () => ({ data: receipt }) };
      } }) };
    },
  };
  await processStripeEvent(db, eventFor({ ...session, payment_status: 'unpaid' }));
  assert.equal(attempts, 0);
  await processStripeEvent(db, eventFor(session, 'checkout.session.async_payment_succeeded'));
  await processStripeEvent(db, { ...eventFor(session), id: 'evt_second' });
  assert.equal(attempts, 2);
  receipt.stripe_payment_intent_id = 'pi_other';
  await assert.rejects(recordCatalogPurchase(db, session), /Could not record/);
});

test('unexpected or failed RPC results are not mistaken for a receipt', async () => {
  for (const result of [{ data: null }, { error: { code: '42501' } }]) {
    await assert.rejects(recordCatalogPurchase({ rpc: async () => result }, session), /Could not record/);
  }
});

test('non-catalog webhook never fulfills after idempotency lookup failure', async () => {
  const db = { from: (table) => {
    assert.equal(table, 'idempotency_keys');
    return { select: () => ({ eq: () => ({ limit: async () => ({ error: { code: 'fixture' } }) }) }) };
  } };
  const tip = { ...session, metadata: { purchase_type: 'tip' } };
  await assert.rejects(processStripeEvent(db, eventFor(tip)), /Could not check Stripe event completion/);
});
