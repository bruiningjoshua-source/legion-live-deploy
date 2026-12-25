import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { createPageUrl } from '@/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useWatchLater } from '@/components/video/WatchLaterButton';
import { shareLibraryLink, watchUrl } from '@/components/video/libraryMedia';
import VideoContextMenu from './VideoContextMenu';

export default function VideoFeedCard({ content, isShort = false, user = null }) {
  const [showPlaylists, setShowPlaylists] = useState(false);
  const short = isShort || content.video_type === 'short';
  const type = content.type === 'music' ? 'music' : short ? 'short' : 'vlog';
  const url = watchUrl(content.id, type);
  const { isInWatchLater, toggleMutation, disabled } = useWatchLater(content.id, type, user);
  const { data: playlists = [], isLoading, isError } = useQuery({
    queryKey: ['playlists', user?.email],
    queryFn: () => base44.entities.Playlist.filter({ creator_id: user.email }, '-created_date', 100),
    enabled: !!user?.email && showPlaylists,
  });
  const source = type === 'music' ? content.audio_url || content.video_url : content.video_url;
  const canDownload = /^https?:\/\/.*\.(mp4|webm|mov|mp3|m4a|wav|ogg|aac|flac)(?:[?#]|$)/i.test(source || '');

  const download = async () => {
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error('Download failed');
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = new URL(source).pathname.split('/').pop();
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      toast.error('This media could not be downloaded');
    }
  };

  const actions = [
    ...(user?.email ? [{
      label: isInWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later',
      onSelect: () => toggleMutation.mutate(),
      disabled,
    }] : []),
    ...(user?.email && type === 'music' ? [{ label: 'Add to Playlist', onSelect: () => setShowPlaylists(true) }] : []),
    ...(canDownload ? [{ label: 'Download', onSelect: download }] : []),
    { label: 'Share', onSelect: () => shareLibraryLink(url, content.title) },
  ];
  const thumbnail = content.thumbnail_url || content.cover_url;
  const creator = content.artist || content.creator?.display_name;
  const duration = Math.floor(content.duration_seconds || 0);

  return (
    <article>
      <Link to={url} aria-label={`Watch ${content.title}`} className={`block group relative bg-stone-900 rounded-xl overflow-hidden ${short ? 'aspect-[9/16]' : 'aspect-video'}`}>
        {thumbnail ? <img src={thumbnail} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform" /> : (
          <div className="w-full h-full flex items-center justify-center"><Play className="w-10 h-10 text-white/20" /></div>
        )}
        {duration > 0 && (
          <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs text-white">
            {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')}
          </span>
        )}
      </Link>
      <div className="flex items-start justify-between gap-2 mt-2">
        <div className="min-w-0">
          <Link to={url} className="text-stone-100 font-medium text-sm line-clamp-2 hover:text-white">{content.title}</Link>
          <p className="text-stone-400 text-xs mt-1">{creator ? `${creator} · ` : ''}{(content.view_count || content.play_count || 0).toLocaleString()} views</p>
        </div>
        <VideoContextMenu title={content.title} actions={actions} />
      </div>
      <Dialog open={showPlaylists} onOpenChange={setShowPlaylists}>
        <DialogContent className="bg-stone-900 border-stone-700 text-white">
          <DialogHeader><DialogTitle>Add to Playlist</DialogTitle></DialogHeader>
          {isLoading ? <p>Loading playlists…</p> : isError ? <p role="alert">Could not load playlists.</p> : playlists.length ? (
            <ul className="space-y-2">
              {playlists.map(playlist => (
                <li key={playlist.id}>
                  <Link className="text-amber-300 hover:underline" to={`${createPageUrl('PlaylistView')}?${new URLSearchParams({ id: playlist.id, music: content.id })}`}>
                    {playlist.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Link className="text-amber-300 hover:underline" to={createPageUrl('Playlists')}>Create a playlist first</Link>}
        </DialogContent>
      </Dialog>
    </article>
  );
}
