import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Clock, Check } from 'lucide-react';
import { toast } from 'sonner';

export function useWatchLater(videoId, videoType, user) {
  const queryClient = useQueryClient();

  const { data: isInWatchLater, isLoading, isError } = useQuery({
    queryKey: ['watch-later', 'entry', user?.email, videoType, videoId],
    queryFn: async () => {
      const items = await base44.entities.WatchLater.filter({
        user_email: user.email,
        video_id: videoId
      });
      return items.find(item => (item.video_type === 'music') === (videoType === 'music')) || null;
    },
    enabled: !!user?.email && !!videoId
  });

  const toggleMutation = useMutation({
    mutationFn: async () => {
      if (isInWatchLater) {
        await base44.entities.WatchLater.delete(isInWatchLater.id);
      } else {
        await base44.entities.WatchLater.create({
          user_email: user.email,
          video_id: videoId,
          video_type: videoType,
          added_at: new Date().toISOString()
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['watch-later'] });
      toast.success(isInWatchLater ? 'Removed from Watch Later' : 'Added to Watch Later');
    },
    onError: () => toast.error('Could not update Watch Later'),
  });

  return { isInWatchLater, toggleMutation, disabled: isLoading || isError || toggleMutation.isPending };
}

export default function WatchLaterButton({ videoId, videoType = 'vlog', user, size = 'icon', showLabel = false }) {
  const { isInWatchLater, toggleMutation, disabled } = useWatchLater(videoId, videoType, user);

  if (!user) return null;

  return (
    <Button
      variant="ghost"
      size={size}
      aria-label={isInWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        toggleMutation.mutate();
      }}
      className={`${isInWatchLater ? 'text-amber-400' : 'text-amber-400/70'} hover:text-amber-300`}
    >
      {isInWatchLater ? (
        <Check className="w-4 h-4" />
      ) : (
        <Clock className="w-4 h-4" />
      )}
      {showLabel && <span className="ml-2">{isInWatchLater ? 'Added' : 'Watch Later'}</span>}
    </Button>
  );
}
