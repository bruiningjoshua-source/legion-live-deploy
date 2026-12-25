import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Headphones, Clock, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import EpisodeCard from './EpisodeCard';

export default function PodcastDetailPanel({ podcast, onBack, onPlayEpisode, currentEpisodeId, isSubscribed, onSubscribe, subscriptionPending, subscriptionError, signedIn }) {
  const { data: episodes = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['podcast-episodes', podcast.id],
    queryFn: () => base44.entities.PodcastEpisode.filter(
      { podcast_id: podcast.id, is_published: true },
      'episode_number',
      100
    ),
    enabled: !!podcast.id
  });

  // Group by season
  const seasons = {};
  const orderedEpisodes = [...episodes].sort((first, second) =>
    (first.season_number || 1) - (second.season_number || 1) || (first.episode_number || 0) - (second.episode_number || 0)
  );
  const playableEpisodes = orderedEpisodes.filter(episode => episode.audio_url);
  orderedEpisodes.forEach(ep => {
    const s = ep.season_number || 1;
    if (!seasons[s]) seasons[s] = [];
    seasons[s].push(ep);
  });

  const totalDuration = episodes.reduce((acc, ep) => acc + (ep.duration_seconds || 0), 0);
  const totalPlays = episodes.reduce((acc, ep) => acc + (ep.play_count || 0), 0);

  return (
    <div>
      {/* Header */}
      <div className="flex items-start gap-4 mb-6">
        <button onClick={onBack} aria-label="Back to podcasts" className="mt-1 text-amber-400/60 hover:text-amber-300">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex gap-4 flex-1">
          {podcast.cover_art_url ? (
            <img src={podcast.cover_art_url} alt="" className="w-28 h-28 rounded-xl object-cover shrink-0" />
          ) : (
            <div className="w-28 h-28 rounded-xl bg-gradient-to-br from-amber-600 to-amber-800 flex items-center justify-center shrink-0">
              <Headphones className="w-10 h-10 text-white/50" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <h2 className="text-2xl font-bold text-amber-100">{podcast.title}</h2>
            <p className="text-amber-400/60 text-sm mt-1 line-clamp-3">{podcast.description}</p>
            <div className="flex items-center gap-4 mt-3 text-xs text-amber-400/50">
              <Badge className="bg-amber-600/20 text-amber-300 border-amber-500/30 capitalize">{podcast.category}</Badge>
              <span>{episodes.length} episodes</span>
              <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{Math.round(totalDuration / 60)}m total</span>
              <span className="flex items-center gap-1"><Headphones className="w-3 h-3" />{totalPlays} plays</span>
            </div>
          </div>
        </div>
      </div>

      <Button onClick={onSubscribe} disabled={subscriptionPending} className="bg-amber-600 hover:bg-amber-700 mb-6">
        {subscriptionError ? 'Retry loading subscription' : !signedIn ? 'Sign in to subscribe' : isSubscribed ? 'Unsubscribe' : 'Subscribe'}
      </Button>

      {/* Episodes by season */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 text-amber-400 animate-spin" /></div>
      ) : isError ? (
        <div className="py-8 text-center text-amber-200" role="alert">
          <p>Could not load episodes.</p>
          <Button variant="ghost" onClick={() => refetch()}>Retry</Button>
        </div>
      ) : episodes.length === 0 ? (
        <div className="text-center py-12">
          <Headphones className="w-12 h-12 text-amber-400/20 mx-auto mb-3" />
          <p className="text-amber-400/50">No episodes published yet.</p>
        </div>
      ) : (
        Object.entries(seasons).sort(([a], [b]) => Number(a) - Number(b)).map(([season, eps]) => (
          <div key={season} className="mb-6">
            {Object.keys(seasons).length > 1 && (
              <h3 className="text-amber-200 font-semibold text-sm mb-3">Season {season}</h3>
            )}
            <div className="space-y-2">
              {eps.map((ep, i) => (
                <motion.div key={ep.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <EpisodeCard
                    episode={ep}
                    coverFallback={podcast.cover_art_url}
                    isCurrent={currentEpisodeId === ep.id}
                    onPlay={() => onPlayEpisode(ep, playableEpisodes)}
                  />
                </motion.div>
              ))}
            </div>
          </div>
        ))
      )}

    </div>
  );
}
