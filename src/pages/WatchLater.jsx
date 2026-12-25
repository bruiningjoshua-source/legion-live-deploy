import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { toast } from 'sonner';
import AmphitheatreSidebar from '@/components/amphitheatre/AmphitheatreSidebar';
import { Link } from 'react-router-dom';
import { loadLibraryMedia, watchUrl } from '@/components/video/libraryMedia';

export default function WatchLater() {
  const queryClient = useQueryClient();

  const { data: user } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    staleTime: 5 * 60 * 1000
  });

  const { data: watchLater = [], isLoading, isError } = useQuery({
    queryKey: ['watch-later', user?.email],
    queryFn: async () => {
      if (!user?.email) return [];
      const results = await base44.entities.WatchLater.filter({ user_email: user.email }, '-added_at', 100);
      return loadLibraryMedia(results);
    },
    enabled: !!user?.email,
    staleTime: 2 * 60 * 1000
  });

  const removeMutation = useMutation({
    mutationFn: (id) => base44.entities.WatchLater.delete(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['watch-later'] });
      toast.success('Removed from Watch Later');
    },
    onError: () => toast.error('Could not remove this saved video'),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-stone-950 pb-24 flex">
        <AmphitheatreSidebar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 pb-24 flex">
      <AmphitheatreSidebar />
      <div className="flex-1 max-w-2xl mx-auto px-4">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-white mb-2">Watch Later</h1>
          {!isError && <p className="text-stone-400">{watchLater.length} videos saved</p>}
        </div>

        {isError ? <p role="alert" className="text-red-400">Could not load Watch Later.</p> : watchLater.length > 0 ? (
          <div className="space-y-4">
            {watchLater.map(({ entry, media: video }) => (
              <div key={entry.id} className="flex gap-4 bg-stone-800/30 rounded-lg p-4 border border-stone-700">
                {video ? (
                  <Link to={watchUrl(video.id, entry.video_type)} className="flex flex-1 min-w-0 gap-4 text-white font-medium hover:text-amber-300">
                    <div className="w-24 sm:w-40 aspect-video rounded-lg overflow-hidden flex-shrink-0 bg-stone-900">
                      {(video.thumbnail_url || video.cover_url) && (
                        <img src={video.thumbnail_url || video.cover_url} alt="" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <span className="line-clamp-2 self-start">{video.title}</span>
                  </Link>
                ) : <p className="flex-1 text-stone-400">Video unavailable</p>}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${video?.title || 'unavailable video'} from Watch Later`}
                  disabled={removeMutation.isPending}
                  onClick={() => removeMutation.mutate(entry.id)}
                  className="text-red-400 hover:text-red-300"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <Card className="bg-stone-800/30 border-amber-600/20">
            <CardContent className="py-12 text-center">
              <p className="text-amber-400/70 mb-4">Your Watch Later list is empty</p>
              <p className="text-stone-400 text-sm">Save videos to watch them later</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
