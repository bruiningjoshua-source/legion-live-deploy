CREATE TABLE IF NOT EXISTS live_room_programs (
  stream_id uuid PRIMARY KEY,
  topic text NOT NULL DEFAULT '',
  program text NOT NULL DEFAULT '',
  youtube_id text NOT NULL DEFAULT '',
  youtube_started_at timestamptz,
  welcome boolean NOT NULL DEFAULT false,
  chat_mode text NOT NULL DEFAULT 'all' CHECK (chat_mode IN ('all', 'slow', 'followers', 'subscribers', 'locked')),
  pinned_message text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS live_room_slow_chat (
  stream_id uuid NOT NULL,
  user_id uuid NOT NULL,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (stream_id, user_id)
);

CREATE TABLE IF NOT EXISTS live_room_replays (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  stream_id uuid NOT NULL,
  title text NOT NULL,
  mime_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  size_bytes integer NOT NULL DEFAULT 0,
  parts integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS live_room_replays_owner ON live_room_replays (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS live_room_replays_abandoned ON live_room_replays (created_at) WHERE finished_at IS NULL;

CREATE TABLE IF NOT EXISTS live_room_support (
  id uuid PRIMARY KEY,
  stream_id uuid NOT NULL,
  requester_email text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS live_room_youtube_relays (
  stream_id uuid PRIMARY KEY,
  destination text NOT NULL,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
