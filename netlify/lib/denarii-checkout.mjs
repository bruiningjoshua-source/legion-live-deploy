import { DENARII_CATALOG_VERSION, findDenariiPack } from '../../src/lib/denarii-catalog.mjs';

export function denariiCheckoutParams(pack, user, origin) {
  const catalogPack = findDenariiPack(pack?.id);
  if (!catalogPack || !isNonEmptyString(user?.id) || !isNonEmptyString(user.email)) {
    throw new Error('Invalid Denarii checkout request.');
  }
  return {
    mode: 'payment',
    payment_method_types: ['card'],
    customer_email: user.email,
    client_reference_id: user.id,
    line_items: [{
      price_data: {
        currency: 'usd',
        unit_amount: catalogPack.cents,
        product_data: { name: `${catalogPack.denarii.toLocaleString('en-US')} Denarii` },
      },
      quantity: 1,
    }],
    success_url: `${origin}/wallet?session_id={CHECKOUT_SESSION_ID}&success=true`,
    cancel_url: `${origin}/wallet?cancelled=true`,
    metadata: {
      user_email: user.email,
      package_id: catalogPack.id,
      denarii_amount: String(catalogPack.denarii),
      purchase_type: 'denarii',
      catalog_version: DENARII_CATALOG_VERSION,
    },
    payment_intent_data: { metadata: { legion_user_id: user.id } },
  };
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export async function recordCatalogPurchase(db, session) {
  const metadata = session?.metadata || {};
  const pack = findDenariiPack(metadata.package_id);
  const paymentIntent = typeof session?.payment_intent === 'string' ? session.payment_intent : session?.payment_intent?.id;
  if (!pack || metadata.catalog_version !== DENARII_CATALOG_VERSION || metadata.purchase_type !== 'denarii' ||
      metadata.denarii_amount !== String(pack.denarii) || session.amount_total !== pack.cents || session.currency !== 'usd' ||
      session.object !== 'checkout.session' || session.mode !== 'payment' || session.status !== 'complete' ||
      session.payment_status !== 'paid' || !/^cs_\S+$/.test(typeof session.id === 'string' ? session.id : '') ||
      !/^pi_\S+$/.test(typeof paymentIntent === 'string' ? paymentIntent : '') ||
      !isNonEmptyString(session.client_reference_id) || !isNonEmptyString(metadata.user_email) ||
      session.customer_email !== metadata.user_email) {
    throw new Error('Invalid Denarii checkout session.');
  }
  const { data: purchaseId, error } = await db.rpc('record_currency_purchase', {
    p_user_email: metadata.user_email,
    p_amount_denarii: pack.denarii,
    p_amount_usd: pack.cents / 100,
    p_stripe_session_id: session.id,
    p_stripe_payment_intent_id: paymentIntent,
    p_metadata: { package_id: pack.id, package_name: pack.name, catalog_version: DENARII_CATALOG_VERSION },
  });
  if (!error && isNonEmptyString(purchaseId)) return;
  if (error?.code === '23505') {
    const { data, error: lookupError } = await db.from('currency_purchases')
      .select('user_email, amount_denarii, amount_usd, status, stripe_payment_intent_id')
      .eq('stripe_session_id', session.id).maybeSingle();
    if (!lookupError && data?.user_email === metadata.user_email && Number(data.amount_denarii) === pack.denarii &&
        Number(data.amount_usd) === pack.cents / 100 && data.status === 'completed' && data.stripe_payment_intent_id === paymentIntent) return;
  }
  throw new Error('Could not record Denarii purchase.');
}

export function ownsStripePayment(payment, user) {
  if (!isNonEmptyString(user?.id)) return false;
  if (payment?.object === 'checkout.session') return payment.client_reference_id === user.id;
  if (payment?.object === 'payment_intent') return payment.metadata?.legion_user_id === user.id;
  return false;
}
