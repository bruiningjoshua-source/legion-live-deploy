import { supabase } from '@/lib/supabase/supabaseCore';

// Guest listings use the existing public read policies and fetch card metadata only.
export async function listGuestStreams(limit) {
  const { data, error } = await supabase.from('streams')
    .select('id, creator_id, title, thumbnail_url, viewer_count, category, stream_type')
    .eq('status', 'live')
    .eq('platform_type', 'legion_live')
    .order('viewer_count', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data;
}

export async function listGuestCreators() {
  const { data, error } = await supabase.from('creators')
    .select('id, display_name, avatar_url, bio, category, is_live, follower_count')
    .order('follower_count', { ascending: false })
    .limit(50);

  if (error) throw error;
  return data;
}
