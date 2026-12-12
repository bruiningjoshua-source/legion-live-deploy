import { createClient } from '@supabase/supabase-js';
import { pruneAbandonedReplays, pruneEndedYoutubeRelays } from '../lib/live-room-tools.mjs';

export default async () => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  const admin = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  await Promise.all([pruneAbandonedReplays(), pruneEndedYoutubeRelays(admin)]);
};

export const config = { schedule: '*/30 * * * *' };
