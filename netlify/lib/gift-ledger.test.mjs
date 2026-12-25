import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { getDatabase } from '@netlify/database';
import { postGift } from './gift-ledger.mjs';

const sender = randomUUID();
const otherSender = randomUUID();
const hostWallet = randomUUID();
const creator = randomUUID();
const room = randomUUID();
const gift = randomUUID();
const anotherGift = randomUUID();
const request = (overrides) => ({
  senderWalletId: sender, idempotencyKey: randomUUID(), roomId: room, giftId: gift, quantity: 1, ...overrides,
});
const withCode = (code) => (error) => error?.code === code || error?.cause?.code === code;
const migration = new URL('../database/migrations/20261220180000_create_gift_ledger.sql', import.meta.url);

let directory;
let started = false;
let database;
const runPostgres = (program, ...args) => execFileSync(
  process.env.PG_BIN ? join(process.env.PG_BIN, program) : program,
  args,
  { stdio: 'pipe' },
);

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'gift-ledger-'));
  runPostgres('initdb', '-D', join(directory, 'data'), '-U', 'ledger_test', '-A', 'trust', '--no-locale');
  runPostgres('pg_ctl', '-D', join(directory, 'data'), '-l', join(directory, 'postgres.log'),
    '-o', `-c listen_addresses='' -c unix_socket_directories='${directory}'`, '-w', 'start');
  started = true;
  database = getDatabase({ connectionString: `postgresql://ledger_test@localhost/postgres?host=${encodeURIComponent(directory)}` });
  assert.equal(database.driver, 'server');
  await database.pool.query(await readFile(migration, 'utf8'));
});

after(async () => {
  try {
    await database?.pool.end();
  } finally {
    if (started) runPostgres('pg_ctl', '-D', join(directory, 'data'), '-m', 'immediate', '-w', 'stop');
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

beforeEach(async () => {
  const { sql } = database;
  await sql`TRUNCATE gift_ledger.postings, gift_ledger.rooms, gift_ledger.creators, gift_ledger.wallets, gift_ledger.catalog`;
  await sql`INSERT INTO gift_ledger.wallets VALUES (${sender}, 15), (${otherSender}, 15), (${hostWallet}, 0)`;
  await sql`INSERT INTO gift_ledger.creators VALUES (${creator}, ${hostWallet}, true)`;
  await sql`INSERT INTO gift_ledger.rooms VALUES (${room}, ${creator}, true)`;
  await sql`INSERT INTO gift_ledger.catalog VALUES (${gift}, 5, true), (${anotherGift}, 7, true)`;
});

async function balance(wallet = sender) {
  const [row] = await database.sql`SELECT spendable_denarii::text AS balance FROM gift_ledger.wallets WHERE id = ${wallet}`;
  return row.balance;
}

async function postingCount() {
  const [row] = await database.sql`SELECT count(*)::integer AS count FROM gift_ledger.postings`;
  return row.count;
}

test('posts an exact fractional split once and replays the original receipt after inputs change', async () => {
  const input = request({ quantity: 3, amountDenarii: 1, creatorId: randomUUID() });
  const receipt = await postGift(input, database);
  assert.deepEqual(receipt, {
    id: receipt.id, sender_wallet_id: sender, idempotency_key: input.idempotencyKey, room_id: room,
    creator_id: creator, gift_id: gift, quantity: 3, unit_denarii: 5, gross_denarii: '15',
    creator_denarii_tenths: '105', platform_denarii_tenths: '45', posted_at: receipt.posted_at,
  });
  assert.match(receipt.id, /^[a-f0-9-]{36}$/);
  assert.match(receipt.posted_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
  assert.equal(await balance(), '0');
  assert.equal(await balance(hostWallet), '0');
  await database.sql`UPDATE gift_ledger.catalog SET unit_denarii = 9, is_active = false`;
  await database.sql`UPDATE gift_ledger.creators SET gifts_enabled = false`;
  await database.sql`UPDATE gift_ledger.rooms SET is_live = false`;
  assert.deepEqual(await postGift(input, database), receipt);
  assert.equal(await postingCount(), 1);
});

test('rejects changed intent and scopes keys to the sender wallet', async () => {
  const input = request();
  await postGift(input, database);
  for (const change of [{ quantity: 2 }, { giftId: anotherGift }, { roomId: randomUUID() }]) {
    await assert.rejects(postGift({ ...input, ...change }, database), withCode('L0002'));
  }
  await postGift({ ...input, senderWalletId: otherSender }, database);
  assert.equal(await postingCount(), 2);
  assert.equal(await balance(), '10');
  assert.equal(await balance(otherSender), '10');
});

test('enforces trusted catalog, live room, eligibility, self-gift and request constraints', async () => {
  const { sql } = database;
  await assert.rejects(postGift(request({ giftId: 'not-a-uuid' }), database), TypeError);
  await assert.rejects(postGift(request({ quantity: 1.5 }), database), TypeError);
  await assert.rejects(async () => sql`SELECT gift_ledger.post_gift(${sender}, ${randomUUID()}, ${room}, ${gift}, 101)`, withCode('22023'));
  await assert.rejects(postGift(request({ senderWalletId: randomUUID() }), database), withCode('L0001'));
  await assert.rejects(postGift(request({ senderWalletId: hostWallet }), database), withCode('L0003'));
  await assert.rejects(postGift(request({ roomId: randomUUID() }), database), withCode('L0003'));
  await assert.rejects(postGift(request({ giftId: randomUUID() }), database), withCode('L0004'));
  await sql`UPDATE gift_ledger.rooms SET is_live = false`;
  await assert.rejects(postGift(request(), database), withCode('L0003'));
  await sql`UPDATE gift_ledger.rooms SET is_live = true`;
  await sql`UPDATE gift_ledger.creators SET gifts_enabled = false`;
  await assert.rejects(postGift(request(), database), withCode('L0003'));
  await sql`UPDATE gift_ledger.creators SET gifts_enabled = true`;
  await sql`UPDATE gift_ledger.catalog SET is_active = false`;
  await assert.rejects(postGift(request(), database), withCode('L0004'));
  assert.equal(await balance(), '15');
  assert.equal(await postingCount(), 0);
});

test('serializes duplicate requests and prevents distinct requests from overspending', async () => {
  const input = request();
  const duplicates = await Promise.all(Array.from({ length: 8 }, () => postGift(input, database)));
  for (const receipt of duplicates) assert.deepEqual(receipt, duplicates[0]);
  const competing = await Promise.allSettled(Array.from({ length: 8 }, () => postGift(request({ quantity: 2 }), database)));
  assert.equal(competing.filter(({ status }) => status === 'fulfilled').length, 1);
  for (const result of competing.filter(({ status }) => status === 'rejected')) {
    assert.ok(withCode('L0005')(result.reason));
  }
  assert.equal(await balance(), '0');
  assert.equal(await postingCount(), 2);
});

test('rolls the debit back on journal failure and allows the same key to succeed afterward', async () => {
  const input = request();
  await database.sql`ALTER TABLE gift_ledger.postings ADD CONSTRAINT reject_test_posting CHECK (quantity = 100)`;
  try {
    await assert.rejects(postGift(input, database), withCode('23514'));
    assert.equal(await balance(), '15');
    assert.equal(await postingCount(), 0);
  } finally {
    await database.sql`ALTER TABLE gift_ledger.postings DROP CONSTRAINT reject_test_posting`;
  }
  await postGift(input, database);
  assert.equal(await balance(), '10');
  assert.equal(await postingCount(), 1);
});

test('does not grant unrelated database roles access to posting or balance writes', async () => {
  const { sql } = database;
  await sql`CREATE ROLE unrelated_client NOLOGIN`;
  const [permissions] = await sql`
    SELECT has_schema_privilege('unrelated_client', 'gift_ledger', 'USAGE') AS schema_usage,
           has_function_privilege('unrelated_client', 'gift_ledger.post_gift(uuid, uuid, uuid, uuid, integer)', 'EXECUTE') AS can_post,
           has_table_privilege('unrelated_client', 'gift_ledger.wallets', 'UPDATE') AS can_update
  `;
  assert.deepEqual(permissions, { schema_usage: false, can_post: false, can_update: false });
});
