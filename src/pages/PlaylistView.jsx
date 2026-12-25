import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { 
  Play, 
  Pause,
  SkipBack,
  SkipForward,
  Music, 
  Plus,
  Trash2,
  Clock,
  Shuffle,
  Repeat,
  Search,
  Volume2,
  ListMusic
} from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { Slider } from "@/components/ui/slider";
import { Link, useSearchParams } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { watchUrl } from '@/components/video/libraryMedia';

export default function PlaylistView() {
  const [params] = useSearchParams();
  const playlistId = params.get('id');
  const musicId = params.get('music');
  return <PlaylistDetail key={params.toString()} playlistId={playlistId} musicId={musicId} />;
}

function PlaylistDetail({ playlistId, musicId }) {
  const queryClient = useQueryClient();
  const audioRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const [playRequest, setPlayRequest] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off'); // off, all, one
  const [showAddTracks, setShowAddTracks] = useState(!!musicId);
  const [searchQuery, setSearchQuery] = useState('');

  const { data: user } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me()
  });

  const { data: playlist, isLoading: playlistLoading, isError: playlistError } = useQuery({
    queryKey: ['playlist', playlistId],
    queryFn: async () => {
      const playlists = await base44.entities.Playlist.filter({ id: playlistId }, null, 1);
      return playlists[0] || null;
    },
    enabled: !!playlistId
  });

  const { data: playlistTracks = [], isLoading: tracksLoading, isError: tracksError } = useQuery({
    queryKey: ['playlist-tracks', playlistId],
    queryFn: () => base44.entities.PlaylistTrack.filter({ playlist_id: playlistId }, 'position', 500),
    enabled: !!playlist
  });

  const { data: musicLibrary = [] } = useQuery({
    queryKey: ['music-library'],
    queryFn: () => base44.entities.Music.filter({ is_published: true }, '-created_date', 200),
    staleTime: 5 * 60 * 1000
  });

  const { data: trackMusic = [] } = useQuery({
    queryKey: ['playlist-music', playlistTracks.map(track => track.music_id)],
    queryFn: async () => {
      const { data, error } = await base44.supabase.from('music').select('*')
        .in('id', playlistTracks.map(track => track.music_id));
      if (error) throw error;
      return data;
    },
    enabled: playlistTracks.length > 0,
  });
  const { data: requestedMusic } = useQuery({
    queryKey: ['playlist-requested-music', musicId],
    queryFn: async () => (await base44.entities.Music.filter({ id: musicId, is_published: true }, null, 1))[0] || null,
    enabled: !!musicId && !!playlist,
  });

  // Map track IDs to music data
  const tracksWithData = playlistTracks.map(track => {
    const music = trackMusic.find(m => m.id === track.music_id);
    return { ...track, music };
  });
  const playableTracks = tracksWithData.filter(track => {
    const source = track.music?.audio_url || track.music?.video_url;
    return source && !/youtube\.com|youtu\.be/i.test(source);
  });

  const currentTrack = playableTracks.find(track => track.id === selectedTrackId)?.music;
  const source = currentTrack?.audio_url || currentTrack?.video_url;

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume, playlist]);

  useEffect(() => {
    if (source && playRequest) {
      audioRef.current?.play().catch(error => {
        if (error.name !== 'AbortError') toast.error('Could not play this track');
      });
    }
  }, [source, playRequest]);

  const playTrack = (track, restart = false) => {
    if (!track) return;
    if (track.id === selectedTrackId && restart) audioRef.current.currentTime = 0;
    setSelectedTrackId(track.id);
    setPlayRequest(previous => previous + 1);
  };
  const selectedIndex = playableTracks.findIndex(track => track.id === selectedTrackId);
  const togglePlay = () => {
    if (isPlaying) audioRef.current.pause();
    else playTrack(playableTracks[selectedIndex] || playableTracks[0]);
  };
  const playNext = (ended = false) => {
    if (ended && repeat === 'one') return playTrack(playableTracks[selectedIndex], true);
    if (ended && selectedIndex === playableTracks.length - 1 && repeat !== 'all') {
      setIsPlaying(false);
      return;
    }
    const others = playableTracks.filter(track => track.id !== selectedTrackId);
    const next = shuffle && others.length ? others[Math.floor(Math.random() * others.length)]
      : playableTracks[(selectedIndex + 1) % playableTracks.length];
    playTrack(next, true);
  };
  const playPrev = () => {
    if (currentTime > 3) audioRef.current.currentTime = 0;
    else playTrack(playableTracks[(selectedIndex - 1 + playableTracks.length) % playableTracks.length], true);
  };

  const handleSeek = (value) => {
    if (audioRef.current) {
      audioRef.current.currentTime = value[0];
      setCurrentTime(value[0]);
    }
  };

  const refreshTracks = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['playlist-tracks', playlistId] }),
      queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] }),
      queryClient.invalidateQueries({ queryKey: ['playlists'] }),
    ]);
  };
  const addTrackMutation = useMutation({
    mutationFn: async (music) => {
      await base44.entities.PlaylistTrack.create({
        playlist_id: playlistId,
        music_id: music.id,
        position: Math.max(-1, ...playlistTracks.map(track => track.position ?? -1)) + 1,
        added_by: user.email,
        duration_seconds: music?.duration_seconds || 0
      });
      // Update playlist stats
      await base44.entities.Playlist.update(playlistId, {
        track_count: playlistTracks.length + 1,
        total_duration_seconds: (playlist?.total_duration_seconds || 0) + (music?.duration_seconds || 0)
      });
    },
    onSuccess: () => toast.success('Track added!'),
    onError: () => toast.error('Could not finish adding the track'),
    onSettled: refreshTracks,
  });

  const removeTrackMutation = useMutation({
    mutationFn: async (trackId) => {
      const track = playlistTracks.find(t => t.id === trackId);
      await base44.entities.PlaylistTrack.delete(trackId);
      if (selectedTrackId === trackId) {
        audioRef.current?.pause();
        setSelectedTrackId(null);
        setIsPlaying(false);
      }
      await base44.entities.Playlist.update(playlistId, {
        track_count: Math.max((playlist?.track_count || 1) - 1, 0),
        total_duration_seconds: Math.max((playlist?.total_duration_seconds || 0) - (track?.duration_seconds || 0), 0)
      });
    },
    onSuccess: () => toast.success('Track removed'),
    onError: () => toast.error('Could not finish removing the track'),
    onSettled: refreshTracks,
  });

  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const isOwner = !!user?.email && user.email === playlist?.creator_id;
  const tracksUpdating = addTrackMutation.isPending || removeTrackMutation.isPending;

  const filteredLibrary = [requestedMusic, ...musicLibrary.filter(music => music.id !== requestedMusic?.id)].filter(m => m &&
    !playlistTracks.some(t => t.music_id === m.id) &&
    (m.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
     m.artist?.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  if (playlistLoading) {
    return (
      <div className="min-h-screen bg-[#050508] flex items-center justify-center">
        <Skeleton className="w-64 h-64 rounded-xl bg-stone-800" />
      </div>
    );
  }
  if (!playlist) return (
    <div className="min-h-screen bg-[#050508] text-amber-100 p-8">
      <p role="alert">{playlistError ? 'Could not load this playlist.' : 'Playlist not found.'}</p>
      <Link to={createPageUrl('Playlists')} className="text-amber-400 underline">Back to playlists</Link>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#050508] pb-40">
      <audio ref={audioRef} src={source}
        onTimeUpdate={event => setCurrentTime(event.currentTarget.currentTime)}
        onDurationChange={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onEmptied={() => { setDuration(0); setCurrentTime(0); }}
        onEnded={() => playNext(true)} onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)}
      />

      <div className="max-w-2xl mx-auto px-4">
        {/* Playlist Header */}
        <div className="flex flex-col md:flex-row gap-6 mb-8">
          <div className="w-48 h-48 bg-gradient-to-br from-purple-600/30 to-stone-900 rounded-xl flex items-center justify-center flex-shrink-0">
            {playlist.thumbnail_url ? (
              <img src={playlist.thumbnail_url} className="w-full h-full object-cover rounded-xl" alt="" />
            ) : (
              <ListMusic className="w-20 h-20 text-amber-400/50" />
            )}
          </div>
          <div className="flex-1">
            <p className="text-amber-400/60 text-sm uppercase tracking-wide mb-1">Playlist</p>
            <h1 className="text-3xl font-bold text-amber-100 mb-2">{playlist.title}</h1>
            {playlist.description && (
              <p className="text-amber-400/70 mb-3">{playlist.description}</p>
            )}
            <div className="flex items-center gap-3 text-amber-400/60 text-sm mb-4">
              <Badge className="bg-purple-600/20 text-purple-300 capitalize">{playlist.genre?.replace('_', ' ')}</Badge>
              <span>{playlist.track_count || 0} tracks</span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatTime(playlist.total_duration_seconds)}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Button onClick={togglePlay} disabled={!playableTracks.length} size="lg" className="bg-purple-600 hover:bg-purple-700 rounded-full px-8">
                {isPlaying ? <Pause className="w-5 h-5 mr-2" /> : <Play className="w-5 h-5 mr-2" />}
                {isPlaying ? 'Pause' : 'Play'}
              </Button>
              <Button
                onClick={() => setShuffle(!shuffle)}
                aria-label="Shuffle"
                aria-pressed={shuffle}
                disabled={playableTracks.length < 2}
                variant="outline"
                size="icon"
                className={`rounded-full ${shuffle ? 'bg-purple-600/20 border-purple-500 text-purple-300' : 'border-amber-600/30 text-amber-300'}`}
              >
                <Shuffle className="w-4 h-4" />
              </Button>
              {isOwner && (
                <Button onClick={() => setShowAddTracks(true)} variant="outline" className="border-amber-600/30 text-amber-300">
                  <Plus className="w-4 h-4 mr-2" />
                  Add Tracks
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Track List */}
        <Card className="bg-stone-800/30 border-amber-600/20">
          <CardContent className="p-0">
            {tracksError ? <p role="alert" className="p-4 text-red-400">Could not load tracks.</p> : tracksLoading ? (
              <div className="p-4 space-y-2">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-16 bg-stone-800" />
                ))}
              </div>
            ) : tracksWithData.length > 0 ? (
              <div className="divide-y divide-amber-600/10">
                {tracksWithData.map((track, index) => (
                  <motion.div
                    key={track.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className={`flex items-center gap-4 p-4 hover:bg-stone-800/50 transition-colors group ${
                      selectedTrackId === track.id ? 'bg-purple-600/20' : ''
                    }`}
                  >
                    <span className="w-6 text-amber-400/50 text-sm text-center">
                      {selectedTrackId === track.id && isPlaying ? (
                        <div className="flex items-center justify-center gap-0.5">
                          <span className="w-1 h-3 bg-purple-400 animate-pulse" />
                          <span className="w-1 h-4 bg-purple-400 animate-pulse" style={{ animationDelay: '0.2s' }} />
                          <span className="w-1 h-2 bg-purple-400 animate-pulse" style={{ animationDelay: '0.4s' }} />
                        </div>
                      ) : (
                        index + 1
                      )}
                    </span>
                    <div className="w-12 h-12 bg-stone-900 rounded flex-shrink-0 overflow-hidden">
                      {track.music?.cover_url ? (
                        <img src={track.music.cover_url} className="w-full h-full object-cover" alt="" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music className="w-5 h-5 text-amber-400/30" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      {playableTracks.includes(track) ? (
                        <button type="button" className="text-left font-medium text-amber-100 hover:underline" onClick={() => playTrack(track)}>{track.music.title}</button>
                      ) : track.music ? (
                        <Link to={watchUrl(track.music.id, 'music')} className="font-medium text-amber-100 hover:underline">{track.music.title}</Link>
                      ) : <p className="text-amber-100">Track unavailable</p>}
                      <p className="text-amber-400/60 text-sm truncate">{track.music?.artist || 'Unknown Artist'}</p>
                    </div>
                    <span className="text-amber-400/50 text-sm">{formatTime(track.music?.duration_seconds)}</span>
                    {isOwner && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${track.music?.title || 'unavailable track'}`}
                        disabled={tracksUpdating}
                        onClick={() => removeTrackMutation.mutate(track.id)}
                        className="text-red-400 hover:text-red-300 hover:bg-red-600/20"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="text-center py-16">
                <Music className="w-12 h-12 text-amber-400/30 mx-auto mb-4" />
                <p className="text-amber-100 font-semibold mb-2">No tracks yet</p>
                <p className="text-amber-400/60 text-sm mb-4">Add music to this playlist</p>
                {isOwner && (
                  <Button onClick={() => setShowAddTracks(true)} className="bg-purple-600 hover:bg-purple-700">
                    <Plus className="w-4 h-4 mr-2" />
                    Add Tracks
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Now Playing Bar */}
      {currentTrack && (
        <div className="fixed bottom-16 left-0 right-0 bg-stone-900/95 backdrop-blur-lg border-t border-amber-600/20 p-3 z-40">
          <div className="max-w-2xl mx-auto flex items-center gap-4">
            <div className="w-12 h-12 bg-stone-800 rounded flex-shrink-0 overflow-hidden">
              {currentTrack.cover_url ? (
                <img src={currentTrack.cover_url} className="w-full h-full object-cover" alt="" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Music className="w-5 h-5 text-amber-400/30" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-amber-100 font-medium truncate text-sm">{currentTrack.title}</p>
              <p className="text-amber-400/60 text-xs truncate">{currentTrack.artist}</p>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" aria-label="Previous track" onClick={playPrev} className="text-amber-200 hover:text-white h-8 w-8">
                <SkipBack className="w-4 h-4" />
              </Button>
              <Button onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'} size="icon" className="bg-purple-600 hover:bg-purple-700 rounded-full h-10 w-10">
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </Button>
              <Button variant="ghost" size="icon" aria-label="Next track" onClick={() => playNext()} className="text-amber-200 hover:text-white h-8 w-8">
                <SkipForward className="w-4 h-4" />
              </Button>
            </div>

            <div className="hidden md:flex items-center gap-2 flex-1 max-w-md">
              <span className="text-amber-400/60 text-xs w-10 text-right">{formatTime(currentTime)}</span>
              <Slider
                value={[currentTime]}
                aria-label="Seek"
                max={duration || 1}
                disabled={!duration}
                step={0.1}
                onValueChange={handleSeek}
                className="flex-1"
              />
              <span className="text-amber-400/60 text-xs w-10">{formatTime(duration)}</span>
            </div>

            <div className="hidden md:flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}
                aria-label={`Repeat: ${repeat}`}
                className={`h-8 w-8 ${repeat !== 'off' ? 'text-amber-400' : 'text-amber-400/60'}`}
              >
                <Repeat className="w-4 h-4" />
                {repeat === 'one' && <span className="absolute text-[8px] font-bold">1</span>}
              </Button>
              <Volume2 className="w-4 h-4 text-amber-400/60" />
              <Slider
                value={[volume]}
                aria-label="Volume"
                max={1}
                step={0.01}
                onValueChange={(v) => setVolume(v[0])}
                className="w-20"
              />
            </div>
          </div>
        </div>
      )}

      {/* Add Tracks Dialog */}
      <Dialog open={isOwner && showAddTracks} onOpenChange={setShowAddTracks}>
        <DialogContent className="bg-stone-900 border-amber-600/30 max-w-lg max-h-[80vh]">
          <DialogHeader>
            <DialogTitle className="text-amber-100">Add Tracks</DialogTitle>
          </DialogHeader>
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/50" />
            <Input
              placeholder="Search music..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 bg-stone-800 border-amber-600/20 text-amber-100"
            />
          </div>
          <ScrollArea className="h-96">
            <div className="space-y-2">
              {filteredLibrary.map(music => (
                <div
                  key={music.id}
                  className="flex items-center gap-3 p-3 bg-stone-800/50 rounded-lg hover:bg-stone-800 transition-colors"
                >
                  <div className="w-10 h-10 bg-stone-900 rounded flex-shrink-0 overflow-hidden">
                    {music.cover_url ? (
                      <img src={music.cover_url} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Music className="w-4 h-4 text-amber-400/30" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-amber-100 font-medium text-sm truncate">{music.title}</p>
                    <p className="text-amber-400/60 text-xs truncate">{music.artist}</p>
                  </div>
                  <Button
                    size="sm"
                    aria-label={`Add ${music.title}`}
                    onClick={() => addTrackMutation.mutate(music)}
                    disabled={tracksLoading || tracksError || tracksUpdating}
                    className="bg-purple-600 hover:bg-purple-700"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              ))}
              {filteredLibrary.length === 0 && (
                <p className="text-amber-400/60 text-center py-8">No tracks found</p>
              )}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
