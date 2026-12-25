CREATE SCHEMA gift_ledger;
REVOKE ALL ON SCHEMA gift_ledger FROM PUBLIC;

CREATE TABLE gift_ledger.wallets (
  id uuid PRIMARY KEY,
  spendable_denarii bigint NOT NULL DEFAULT 0 CHECK (spendable_denarii >= 0)
);

CREATE TABLE gift_ledger.creators (
  id uuid PRIMARY KEY,
  wallet_id uuid NOT NULL UNIQUE REFERENCES gift_ledger.wallets (id),
  gifts_enabled boolean NOT NULL DEFAULT false
);

CREATE TABLE gift_ledger.rooms (
  id uuid PRIMARY KEY,
  creator_id uuid NOT NULL REFERENCES gift_ledger.creators (id),
  is_live boolean NOT NULL DEFAULT false
);

CREATE TABLE gift_ledger.catalog (
  id uuid PRIMARY KEY,
  unit_denarii integer NOT NULL CHECK (unit_denarii > 0),
  is_active boolean NOT NULL DEFAULT false
);

CREATE TABLE gift_ledger.postings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_wallet_id uuid NOT NULL REFERENCES gift_ledger.wallets (id),
  idempotency_key uuid NOT NULL,
  room_id uuid NOT NULL REFERENCES gift_ledger.rooms (id),
  creator_id uuid NOT NULL REFERENCES gift_ledger.creators (id),
  gift_id uuid NOT NULL REFERENCES gift_ledger.catalog (id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  unit_denarii integer NOT NULL CHECK (unit_denarii > 0),
  gross_denarii bigint GENERATED ALWAYS AS (unit_denarii::bigint * quantity) STORED,
  creator_denarii_tenths bigint GENERATED ALWAYS AS (unit_denarii::bigint * quantity * 7) STORED,
  platform_denarii_tenths bigint GENERATED ALWAYS AS (unit_denarii::bigint * quantity * 3) STORED,
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (sender_wallet_id, idempotency_key)
);

REVOKE ALL ON ALL TABLES IN SCHEMA gift_ledger FROM PUBLIC;

CREATE FUNCTION gift_ledger.post_gift(
  sender_wallet uuid, request_key uuid, room uuid, gift uuid, gift_quantity integer
) RETURNS gift_ledger.postings
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  receipt gift_ledger.postings;
  sender_balance bigint;
  recipient_creator uuid;
  recipient_wallet uuid;
  unit_price integer;
  gross bigint;
BEGIN
  IF sender_wallet IS NULL OR request_key IS NULL OR room IS NULL OR gift IS NULL
    OR gift_quantity IS NULL OR gift_quantity NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid gift request' USING ERRCODE = '22023';
  END IF;

  SELECT spendable_denarii INTO sender_balance
  FROM gift_ledger.wallets WHERE id = sender_wallet FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sender wallet not found' USING ERRCODE = 'L0001';
  END IF;

  SELECT * INTO receipt FROM gift_ledger.postings
  WHERE sender_wallet_id = sender_wallet AND idempotency_key = request_key;
  IF FOUND THEN
    IF (receipt.room_id, receipt.gift_id, receipt.quantity) <> (room, gift, gift_quantity) THEN
      RAISE EXCEPTION 'Gift idempotency key reused with different intent' USING ERRCODE = 'L0002';
    END IF;
    RETURN receipt;
  END IF;

  SELECT creator.id, creator.wallet_id INTO recipient_creator, recipient_wallet
  FROM gift_ledger.rooms AS live_room
  JOIN gift_ledger.creators AS creator ON creator.id = live_room.creator_id
  WHERE live_room.id = room AND live_room.is_live AND creator.gifts_enabled
  FOR SHARE OF live_room, creator;
  IF NOT FOUND OR recipient_wallet = sender_wallet THEN
    RAISE EXCEPTION 'Gift recipient unavailable or ineligible' USING ERRCODE = 'L0003';
  END IF;

  SELECT unit_denarii INTO unit_price FROM gift_ledger.catalog
  WHERE id = gift AND is_active FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift unavailable' USING ERRCODE = 'L0004';
  END IF;

  gross := unit_price::bigint * gift_quantity;
  IF sender_balance < gross THEN
    RAISE EXCEPTION 'Insufficient Denarii' USING ERRCODE = 'L0005';
  END IF;

  UPDATE gift_ledger.wallets SET spendable_denarii = spendable_denarii - gross WHERE id = sender_wallet;
  INSERT INTO gift_ledger.postings (sender_wallet_id, idempotency_key, room_id, creator_id, gift_id, quantity, unit_denarii)
  VALUES (sender_wallet, request_key, room, recipient_creator, gift, gift_quantity, unit_price)
  RETURNING * INTO receipt;
  RETURN receipt;
END;
$function$;

REVOKE ALL ON FUNCTION gift_ledger.post_gift(uuid, uuid, uuid, uuid, integer) FROM PUBLIC;
