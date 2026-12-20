import { getDatabase } from '@netlify/database';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function postGift({ senderWalletId, idempotencyKey, roomId, giftId, quantity }, database) {
  if (![senderWalletId, idempotencyKey, roomId, giftId].every((value) => typeof value === 'string' && value.length === 36 && uuid.test(value)) ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new TypeError('Invalid gift request');
  }

  const { sql } = database ?? getDatabase();
  const [receipt] = await sql`
    SELECT id, sender_wallet_id, idempotency_key, room_id, creator_id, gift_id, quantity,
           unit_denarii, gross_denarii::text, creator_denarii_tenths::text, platform_denarii_tenths::text,
           to_char(posted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS posted_at
    FROM gift_ledger.post_gift(${senderWalletId}::uuid, ${idempotencyKey}::uuid, ${roomId}::uuid,
                               ${giftId}::uuid, ${quantity}::integer)
  `;
  return receipt;
}
