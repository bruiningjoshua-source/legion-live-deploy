import { base44 } from '@/api/base44Client';
import { createPageUrl } from '@/utils';
import { toast } from 'sonner';

export function watchUrl(id, type) {
  const params = new URLSearchParams({ id });
  if (type === 'music') params.set('type', type);
  return `${createPageUrl('WatchVideo')}?${params}`;
}

export async function loadLibraryMedia(entries) {
  const groups = await Promise.all(['video', 'music'].map(async type => {
    const ids = [...new Set(entries.filter(entry => entry.video_id &&
      (entry.video_type === 'music') === (type === 'music')).map(entry => entry.video_id))];
    if (!ids.length) return [];
    const { data, error } = await base44.supabase.from(type === 'music' ? 'music' : 'vlog_videos')
      .select('*').in('id', ids);
    if (error) throw error;
    return data.map(media => [`${type}:${media.id}`, media]);
  }));
  const byId = new Map(groups.flat());
  return entries.map(entry => ({
    entry,
    media: byId.get(`${entry.video_type === 'music' ? 'music' : 'video'}:${entry.video_id}`),
  }));
}

export async function shareLibraryLink(path, title) {
  const url = new URL(path, window.location.origin).href;
  try {
    if (navigator.share) await navigator.share({ title, url });
    else {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    }
  } catch (error) {
    if (error.name !== 'AbortError') toast.error('Could not share this link');
  }
}
