import React, { useState, useEffect, useRef, useCallback } from 'react';
import AudioLiveStage from '@/components/stream/AudioLiveStage';
import BigoMultiPanel from '@/components/stream/BigoMultiPanel';
import { DEFAULT_PANEL_SEATS, isPanelSeatCount } from '@/lib/panel-seats.mjs';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Radio, FlipHorizontal, Gift, ArrowRight, X, Camera, Mic } from 'lucide-react';
import LegionAREngine from '@/components/stream/LegionAREngine';
import StreamToolsRail from '@/components/stream/StreamToolsRail';
import CustomStreamBackground from '@/components/stream/CustomStreamBackground';
import Soundboard from '@/components/stream/Soundboard';
import LegionMoCap from '@/components/mocap/LegionMoCap';
import { startMicLipSync, stopMicLipSync } from '@/components/mocap/LegionMicLipSync';
import OBSSetupPanel from '@/components/stream/OBSSetupPanel';
import { AnimatePresence } from 'framer-motion';
import GoLiveToolbar from '@/components/stream/GoLiveToolbar';
import SpinWheel from '@/components/stream/SpinWheel';
import StreamLottery from '@/components/stream/StreamLottery';
import ViewerChallenge from '@/components/stream/ViewerChallenge';
import HostGoalBar from '@/components/stream/HostGoalBar';
import GoLiveStreamModeSelector from '@/components/stream/GoLiveStreamModeSelector';
import SeatsPanel from '@/components/stream/golive/SeatsPanel';
import ThemePanel from '@/components/stream/golive/ThemePanel';
import BeautyPanel from '@/components/stream/golive/BeautyPanel';
import GameSelectPanel from '@/components/stream/golive/GameSelectPanel';
import GameLivePreview from '@/components/stream/golive/GameLivePreview';
import GameLiveToolbar from '@/components/stream/golive/GameLiveToolbar';
import { toast } from 'sonner';
import ZegoService from '@/components/stream/ZegoService';
import Orchestrator from '@/components/engine/EngineOrchestrator';
import DebugOverlay from '@/components/engine/DebugOverlay';

// Detect if coming from affiliate marketplace or gaming hub
const getInitialPlatformType = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('platform') === 'affiliate' ? 'affiliate_marketplace' : 'legion_live';
};

const getInitialTitle = () => {
  const params = new URLSearchParams(window.location.search);
  const gameTitle = params.get('gameTitle');
  return (params.get('title') || (gameTitle ? `Playing ${gameTitle}` : '')).slice(0, 100);
};

const isGamingEntry = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'gaming' || !!params.get('gameTitle') || params.get('screenShare') === 'true';
};

export default function GoLive() {
  const [streamType, setStreamType] = useState(() => isGamingEntry() ? 'game_live' : 'solo');
  const [title, setTitle] = useState(getInitialTitle);
  const [category, setCategory] = useState(() => isGamingEntry() ? 'gaming' : '');
  const [platformType] = useState(getInitialPlatformType);
  const [cameraStream, setCameraStream] = useState(null);
  const [hasPermissions, setHasPermissions] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [requestingMedia, setRequestingMedia] = useState(false);
  const [showBeauty, setShowBeauty] = useState(false);
  const [showSoundboard, setShowSoundboard] = useState(false);
  const [mocapMode, setMocapMode] = useState(false);
  const [backdropMode, setBackdropMode] = useState(false);
  const [activeTool, setActiveTool] = useState(null);
  const [showSpinWheel, setShowSpinWheel] = useState(false);
  const [showLottery, setShowLottery] = useState(false);
  const [showChallenge, setShowChallenge] = useState(false);
  const [showGoalBar, setShowGoalBar] = useState(true);
  const [streamGoal, setStreamGoal] = useState(null);
  const [showOBS, setShowOBS] = useState(false);
  const [seatCount, setSeatCount] = useState(DEFAULT_PANEL_SEATS);
  const [selectedGame, setSelectedGame] = useState(() => {
    const gameTitle = new URLSearchParams(window.location.search).get('gameTitle')?.trim();
    return gameTitle ? { title: gameTitle } : null;
  });
  const [showGameSelect, setShowGameSelect] = useState(false);
  const [gameDeviceMode, setGameDeviceMode] = useState('mobile');
  const mounted = useRef(false);
  const videoRef = useRef(null);
  const [panelCameraSurface, setPanelCameraSurface] = useState(null);
  const bindPanelCamera = useCallback(video => {
    videoRef.current = video;
    setPanelCameraSurface(video?.parentElement ?? null);
  }, []);
  const handedOffPreview = useRef(null);
  const startingStream = useRef(null);
  const previewScene = useRef(null);
  const navigate = useNavigate();

  const { data: user } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me()
  });

  const { data: creator } = useQuery({
    queryKey: ['my-creator', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const creators = await base44.entities.Creator.filter({ user_email: user.email }, null, 1);
      return creators[0] || null;
    },
    enabled: !!user?.email
  });

  const { data: hostSubscription } = useQuery({
    queryKey: ['host-subscription', user?.email],
    queryFn: async () => {
      const subs = await base44.entities.CreatorSubscription.filter({ 
        user_email: user.email, status: 'active' 
      }, '-created_date', 1);
      return subs[0] || null;
    },
    enabled: !!user?.email
  });

  // Don't auto-request camera on load — causes double permission dialog and
  // duplicate error toasts. User explicitly taps "Enable Camera" instead.
  // Camera is still auto-requested when user clicks Go Live.
  // useEffect(() => {
  //   if (user && !hasPermissions && !cameraStream) requestCamera();
  // }, [user?.email]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Attach stream to video element
  useEffect(() => {
    if (cameraStream && videoRef.current) {
      const el = videoRef.current;
      el.srcObject = cameraStream;
      el.muted = true;
      el.playsInline = true;
      el.play().catch(() => {});
    }
  }, [cameraStream, streamType]);

  // Stop camera on unmount + shutdown production engine
  useEffect(() => {
    return () => {
      if (cameraStream !== handedOffPreview.current) cameraStream?.getTracks().forEach(t => t.stop());
    };
  }, [cameraStream]);

  useEffect(() => () => {
    stopMicLipSync();
    Orchestrator.shutdown();
  }, []);

  // Boot production engine when camera is ready
  useEffect(() => {
    if (hasPermissions) {
      Orchestrator.init(ZegoService);
    }
  }, [hasPermissions]);

  // Host heartbeat is defined AFTER goLiveMutation (see below) to avoid a
  // temporal-dead-zone crash — it depends on goLiveMutation.data.

  const requestCamera = async () => {
    setRequestingMedia(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast.error('Open Legion Live over HTTPS in your browser to use the camera and microphone.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: streamType !== 'audio_live' && { facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      setCameraStream(stream);
      setHasPermissions(true);
      setPermissionDenied(false);
    } catch (error) {
      // Don't show toast — show inline instructions instead
      // Toast was firing twice (once on auto-request, once on manual tap)
      const isDenied = error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError';
      setPermissionDenied(isDenied);
      if (!isDenied) {
        toast.error('Camera not available. Check if another app is using it.');
      }
    } finally {
      setRequestingMedia(false);
    }
  };

  const handleClose = () => {
    cameraStream?.getTracks().forEach(t => t.stop());
    setCameraStream(null);
    setHasPermissions(false);
    navigate(createPageUrl('Home'));
  };

  const flipCamera = async () => {
    if (!cameraStream || requestingMedia) return;
    const currentFacing = cameraStream.getVideoTracks()[0]?.getSettings().facingMode || 'user';
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    setRequestingMedia(true);
    cameraStream.getTracks().forEach(track => track.stop());
    const acceptPreview = stream => {
      if (mounted.current) setCameraStream(stream);
      else stream.getTracks().forEach(track => track.stop());
    };
    try {
      const nextFacing = currentFacing === 'environment' ? 'user' : 'environment';
      const nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: nextFacing } }, audio });
      acceptPreview(nextStream);
    } catch {
      if (!mounted.current) return;
      try {
        const restoredStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: currentFacing }, audio });
        acceptPreview(restoredStream);
        toast.info('No other camera is available.');
      } catch {
        setCameraStream(null);
        setHasPermissions(false);
        toast.error('Camera preview stopped. Re-enable your camera and microphone to continue.');
      }
    } finally {
      setRequestingMedia(false);
    }
  };

  const goLiveMutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('Please sign in to go live');
      const isAudioOnly = streamType === 'audio_live';
      if (streamType !== 'game_live' && !isAudioOnly && (!hasPermissions || !cameraStream)) throw new Error('Camera permissions required');
      const trimmedTitle = (title.trim() || (selectedGame ? `Playing ${selectedGame.title}` : '')).trim();
      if (!trimmedTitle) throw new Error('Stream title is required');
      if (trimmedTitle.length > 100) throw new Error('Title must be under 100 characters');
      const effectiveCategory = streamType === 'game_live' ? 'gaming' : category;
      if (!effectiveCategory) throw new Error('Please select a category');

      let creatorId = creator?.id;

      // Clean up stale live streams for this creator
      if (creatorId) {
        const stale = await base44.entities.Stream.filter({ creator_id: creatorId, status: 'live' }, '-created_date', 10);
        for (const s of stale) {
          await base44.entities.Stream.update(s.id, { 
            status: 'ended', 
            duration_minutes: Math.floor((Date.now() - new Date(s.created_date).getTime()) / 60000), 
            viewer_count: 0 
          });
        }
        await base44.entities.Creator.update(creatorId, { is_live: false, current_stream_id: null });
      }

      // Create creator profile if needed
      if (!creatorId) {
        const existing = await base44.entities.Creator.filter({ user_email: user.email }, null, 1);
        if (existing[0]) {
          creatorId = existing[0].id;
        } else {
          const newCreator = await base44.entities.Creator.create({
            user_email: user.email,
            display_name: user.full_name || 'New Creator',
            category: category || 'other'
          });
          creatorId = newCreator.id;
        }
      }

      // Create stream record
       const stream = await base44.entities.Stream.create({
         creator_id: creatorId,
         title: trimmedTitle.substring(0, 100),
         category: effectiveCategory,
         ...(streamType === 'game_live' && selectedGame ? { game_name: selectedGame.title } : {}),
         stream_type: streamType === 'game_live' ? 'solo' : streamType,
         platform_type: platformType,
         status: 'scheduled',
         viewer_count: 0,
         peak_viewers: 0,
         total_gifts_received: 0,
         total_denarii_earned: 0,
       });
      startingStream.current = stream;

      if (streamType === 'multi_panel') {
        await base44.functions.invoke('liveRoomTools', { streamId: stream.id, action: 'panel_seat_count', value: seatCount });
      }

      // Initialize ZegoCloud
      const userId = user.email.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 32);
      const tokenResponse = await base44.functions.invoke('generateZegoToken', {
        roomId: stream.id, userId, role: 'host'
      });
      
      const { appId: ZEGO_APP_ID, token, serverUrl } = tokenResponse.data || {};
      if (!ZEGO_APP_ID || !token) throw new Error('Invalid token response');

      const previewHasVideo = !!cameraStream?.getVideoTracks().some(track => track.readyState === 'live');
      const previewHasAudio = !!cameraStream?.getAudioTracks().some(track => track.readyState === 'live');
      const source = previewHasAudio && previewHasVideo === !isAudioOnly ? cameraStream : null;
      if (cameraStream && !source) {
        cameraStream.getTracks().forEach(t => t.stop());
        setCameraStream(null);
      }

      await ZegoService.initialize(ZEGO_APP_ID, serverUrl);
      await ZegoService.loginRoom(stream.id, userId, user.full_name || 'Host', token);
      await ZegoService.createLocalStream({ audioOnly: isAudioOnly, source });
      handedOffPreview.current = source;
      await ZegoService.startPublishing(stream.id);
      const liveStream = await base44.entities.Stream.update(stream.id, { status: 'live', started_at: new Date().toISOString() });

      // Set creator live
      await base44.entities.Creator.update(creatorId, { is_live: true, current_stream_id: stream.id });

      // PK battle init
      if (streamType === 'pk_battle') {
        await base44.entities.PKBattle.create({
          stream_id: stream.id,
          host_creator_id: creatorId,
          opponent_creator_id: '',
          status: 'pending',
          duration_minutes: 5
        });
      }

      // System welcome (non-blocking)
      base44.entities.ChatMessage.create({
        stream_id: stream.id,
        sender_email: 'system',
        sender_name: 'System',
        message: `${user.full_name || 'The host'} started a live stream!`,
        message_type: 'system'
      }).catch(() => {});

      return liveStream;
    },
    onSuccess: (stream) => {
      startingStream.current = null;
      ZegoService.previewScene = { streamId: stream.id, scene: previewScene.current };
      navigate(createPageUrl(`WatchStream?id=${stream.id}`));
    },
    onError: async (error) => {
      console.error('[GoLive] Failed:', error.message);
      const failedStream = startingStream.current;
      if (failedStream) {
        startingStream.current = null;
        await ZegoService.leave().catch(() => {});
        handedOffPreview.current = null;
        setCameraStream(null);
        setHasPermissions(false);
        await base44.entities.Stream.update(failedStream.id, { status: 'ended', viewer_count: 0 }).catch(() => {});
        await base44.entities.Creator.update(failedStream.creator_id, { is_live: false, current_stream_id: null }).catch(() => {});
      }
      toast.error(error.message || 'Failed to start stream.');
    }
  });

  // Host heartbeat: while live, ping the server every 30s so the stream-reaper
  // (which ends streams stale >90s) keeps this stream alive. Declared here,
  // AFTER goLiveMutation, because it reads goLiveMutation.data.
  const liveStreamId = goLiveMutation.data?.id;
  useEffect(() => {
    if (!liveStreamId) return;
    let cancelled = false;
    const ping = () => {
      if (cancelled) return;
      // supabase.rpc returns a thenable builder (not a native Promise), so
      // use .then with an error handler instead of .catch.
      Promise.resolve(base44.rpc('stream_heartbeat', { p_stream_id: liveStreamId }))
        .then(() => {}, () => {});
    };
    ping(); // immediate first beat
    const iv = setInterval(ping, 30000);
    return () => { cancelled = true; clearInterval(iv); };
  }, [liveStreamId]);

  const isFormValid = streamType === 'game_live' 
    ? (selectedGame || title.trim()) 
    : (title.trim() && category);
  const isAdmin = user?.role === 'admin';
  const panelMode = streamType === 'multi_panel';
  const studioBusy = goLiveMutation.isPending || requestingMedia;
  const changePanelSeatCount = count => {
    if (panelMode && !studioBusy && isPanelSeatCount(count) && count !== seatCount) setSeatCount(count);
  };
  const canMonetize = isAdmin || hostSubscription?.status === 'active' || hostSubscription?.admin_activated;
  const obsPanel = (
    <AnimatePresence>
      {showOBS && (
        <OBSSetupPanel
          user={user}
          creator={creator}
          initialTitle={title}
          onClose={() => setShowOBS(false)}
          onOpenRoom={stream => navigate(createPageUrl(`WatchStream?id=${stream.id}`))}
        />
      )}
    </AnimatePresence>
  );

  // ── Camera preview UI ──
  if (hasPermissions) {
    return (
      <main className="fixed inset-0 z-50 overflow-y-auto bg-[#121110] text-white">
        {/* Debug overlay — toggle via console: window.__legionDebug() */}
        <DebugOverlay />
        <div className="mx-auto flex min-h-full max-w-[1440px] flex-col gap-4 px-3 sm:px-6"
          style={{ paddingTop: 'max(16px, env(safe-area-inset-top))', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <header className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-amber-300">Legion Live / Studio</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">Set up your stream</h1>
            </div>
            <button type="button" onClick={handleClose} disabled={goLiveMutation.isPending || requestingMedia} aria-label="Close stream setup"
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/15 text-white/80 hover:bg-white/10 disabled:opacity-40">
              <X className="size-5" />
            </button>
          </header>

          <div className="grid flex-1 content-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section aria-label="Stream preview" className="relative isolate min-h-[min(420px,65dvh)] overflow-hidden rounded-2xl border border-white/10 bg-[#080808] lg:min-h-[min(640px,74dvh)]">
              {streamType === 'game_live' ? (
                <div className="absolute inset-0 flex flex-col items-center gap-3 bg-[#171614] px-4 pb-4 pt-12">
                  <GameLivePreview
                    selectedGame={selectedGame}
                    deviceMode={gameDeviceMode}
                    onSelectGame={() => setShowGameSelect(true)}
                  />
                  <video ref={videoRef} autoPlay playsInline muted aria-label="Private camera preview"
                    className="h-24 max-w-full rounded-xl border border-white/10 object-contain sm:h-36"
                    style={{ transform: 'scaleX(-1)' }} />
                </div>
              ) : streamType === 'audio_live' ? (
                <>
                  {/* Audio mode has no camera feed to preview — show the same host
                      avatar + seat visual the viewer will see. The mic still needs a
                      live capture, so a hidden video element keeps that pipeline. */}
                  <AudioLiveStage
                    hostCreator={{ display_name: user?.full_name, avatar_url: user?.avatar_url }}
                    isHost={true}
                    seatParticipants={[]}
                    seatCount={8}
                  />
                  <video ref={videoRef} autoPlay playsInline muted className="hidden" />
                </>
              ) : panelMode ? (
                <div className="absolute inset-x-0 bottom-8 top-12">
                  <BigoMultiPanel
                    previewVideoRef={bindPanelCamera}
                    isPreview
                    isHost
                    hostCreator={{ display_name: user?.full_name || 'Host', avatar_url: user?.avatar_url }}
                    seatCount={seatCount}
                    onChangeSeatCount={changePanelSeatCount}
                    seatCountDisabled={studioBusy}
                  />
                </div>
              ) : (
                <video
                  ref={videoRef}
                  autoPlay playsInline muted
                  aria-label="Private camera preview"
                  className="absolute inset-0 size-full object-contain"
                  style={{ transform: 'scaleX(-1)' }}
                />
              )}

              <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2">
                <span className="inline-flex min-h-8 items-center gap-2 rounded-lg border border-white/15 bg-black/80 px-2.5 font-mono text-[10px] uppercase tracking-widest text-white">
                  <span className="size-1.5 rounded-full bg-amber-300" /> Private preview
                </span>
                {streamType !== 'game_live' && streamType !== 'audio_live' && !mocapMode && (
                  <button type="button" aria-label="Flip camera" title="Flip camera"
                    disabled={goLiveMutation.isPending || requestingMedia} onClick={flipCamera}
                    className="pointer-events-auto grid size-11 place-items-center rounded-xl border border-white/15 bg-black/80 hover:bg-[#292723] disabled:opacity-40">
                    <FlipHorizontal className="w-4 h-4 text-white" />
                  </button>
                )}
              </div>

              {streamType !== 'game_live' && (
                <p className="pointer-events-none absolute bottom-3 left-3 z-10 inline-flex items-center gap-2 rounded-lg bg-black/80 px-2.5 py-1.5 text-xs text-white/80">
                  {streamType === 'audio_live' ? <Mic className="size-3.5" /> : <Camera className="size-3.5" />}
                  {streamType === 'audio_live' ? 'Audio preview' : mocapMode ? 'Avatar preview' : 'Mirrored camera'} · Local playback muted
                </p>
              )}
              {streamType !== 'game_live' && streamType !== 'audio_live' && (
                <>
                  <StreamToolsRail className="bottom-12 left-3 top-14">
                    {toolTarget => (
                      <LegionAREngine
                        videoRef={videoRef}
                        toolTarget={toolTarget}
                        mirrored
                        previewCanvasTarget={panelMode ? panelCameraSurface : undefined}
                        panelOpen={activeTool === 'magic'}
                        onPanelOpenChange={open => {
                          if (open) setShowBeauty(false);
                          setActiveTool(current => open ? 'magic' : current === 'magic' ? null : current);
                        }}
                        onSceneChange={scene => { previewScene.current = scene; }}
                      />
                    )}
                  </StreamToolsRail>
                  {mocapMode && (
                    <LegionMoCap
                      videoRef={videoRef}
                      onProcessedStream={(stream) => {
                        if (!stream) return;
                        if (cameraStream) startMicLipSync(cameraStream);
                        const track = stream.getVideoTracks()[0];
                        if (track && typeof ZegoService.replaceTrack === 'function') {
                          ZegoService.replaceTrack(track).catch(console.warn);
                        }
                      }}
                      onClose={() => { setMocapMode(false); stopMicLipSync(); }}
                    />
                  )}
                </>
              )}
            </section>

            <section aria-label="Broadcast settings" className="self-start space-y-4 rounded-2xl border border-white/10 bg-[#1b1917] p-4">
              <div>
                <h2 className="text-base font-semibold">Broadcast settings</h2>
                <p className="mt-0.5 truncate text-xs text-white/60">Hosting as {creator?.display_name || user?.full_name || 'Creator'}</p>
              </div>
              <GoLiveStreamModeSelector
                streamType={streamType}
                disabled={goLiveMutation.isPending || requestingMedia}
                onStreamTypeChange={(type) => {
                  setStreamType(type);
                  if (type !== streamType) {
                    setActiveTool(null);
                    setShowBeauty(false);
                    setBackdropMode(false);
                    setMocapMode(false);
                    stopMicLipSync();
                  }
                  if (type === 'game_live' && !selectedGame) setShowGameSelect(true);
                }}
              />
              <label className="block text-xs font-medium text-white/80">
                Stream title
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} maxLength={100}
                  disabled={goLiveMutation.isPending} placeholder="Give your stream a title"
                  className="mt-1.5 block w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2.5 text-base text-white placeholder:text-white/40 focus:border-amber-300 focus:outline-none" />
              </label>

              {/* Category chips — hidden in game mode */}
              {streamType !== 'game_live' && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stream category">
                  {[
                    { value: 'talk_show', label: 'Chat' },
                    { value: 'other', label: 'Dating' },
                    { value: 'gaming', label: 'Games' },
                    { value: 'education', label: 'Interests' },
                    { value: 'music', label: 'Emotional' },
                  ].map(cat => (
                    <button
                      key={cat.value}
                      type="button"
                      aria-pressed={category === cat.value}
                      disabled={goLiveMutation.isPending}
                      onClick={() => setCategory(cat.value)}
                      className={`min-h-9 shrink-0 px-3 rounded-full text-xs font-semibold border transition-colors ${
                        category === cat.value
                          ? 'bg-amber-300 text-[#17120a] border-amber-300'
                          : 'bg-black/20 text-white/75 border-white/15 hover:bg-white/10'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="border-t border-white/10 pt-3">
                <h3 className="mb-2 text-xs font-semibold text-white/80">Studio tools</h3>
                {streamType === 'game_live' ? (
                  <GameLiveToolbar onSelectGame={() => setShowGameSelect(true)} onOpenOBS={() => setShowOBS(true)}
                    disabled={goLiveMutation.isPending || requestingMedia} />
                ) : (
                  <GoLiveToolbar
                    activeTool={activeTool}
                    audioOnly={streamType === 'audio_live'}
                    showSeats={panelMode}
                    disabled={studioBusy}
                    onToolSelect={(tool) => {
                      if (tool === 'spin')      { setShowSpinWheel(true); return; }
                      if (tool === 'lottery')   { setShowLottery(true); return; }
                      if (tool === 'challenge') { setShowChallenge(true); return; }
                      if (tool === 'goal')      { setShowGoalBar(true); return; }
                      if (tool === 'obs') {
                        setShowOBS(true);
                        return;
                      }
                      if (tool === 'vtuber') {
                        setMocapMode(v => !v);
                        setActiveTool(null);
                        return;
                      }
                      if (tool === 'backdrop') {
                        setBackdropMode(v => !v);
                        setActiveTool(null);
                        return;
                      }
                      setActiveTool(tool);
                      if (tool === 'beauty') setShowBeauty(true);
                      else setShowBeauty(false);
                    }}
                  />
                )}
              </div>

              {panelMode && activeTool === 'seats' && (
                <SeatsPanel seats={seatCount} onSeatsChange={changePanelSeatCount} disabled={studioBusy}
                  onClose={() => setActiveTool(null)} />
              )}

              {/* Device mode toggle for Game LIVE */}
              {streamType === 'game_live' && (
                <div className="flex justify-center">
                  <div className="flex bg-white/[0.06] rounded-full p-0.5 border border-white/[0.08]">
                    <button
                      onClick={() => setGameDeviceMode('mobile')}
                      aria-pressed={gameDeviceMode === 'mobile'}
                      className={`flex items-center gap-1 px-4 py-1.5 rounded-full text-[11px] font-semibold transition-all ${
                        gameDeviceMode === 'mobile' ? 'bg-white text-black' : 'text-white/40'
                      }`}
                    >
                      Mobile
                    </button>
                    <button
                      onClick={() => setGameDeviceMode('pc')}
                      aria-pressed={gameDeviceMode === 'pc'}
                      className={`flex items-center gap-1 px-4 py-1.5 rounded-full text-[11px] font-semibold transition-all ${
                        gameDeviceMode === 'pc' ? 'bg-white text-black' : 'text-white/40'
                      }`}
                    >
                      Desktop
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2 border-t border-white/10 pt-3">
                {!isFormValid && (
                  <p id="broadcast-requirements" className="text-xs text-white/65">
                    {streamType === 'game_live' ? 'Select a game or add a title to continue.' : 'Add a title and choose a category to go live.'}
                  </p>
                )}
                <button type="button" onClick={() => goLiveMutation.mutate()}
                  disabled={!isFormValid || goLiveMutation.isPending || requestingMedia}
                  aria-describedby={!isFormValid ? 'broadcast-requirements' : undefined}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 font-semibold text-[#17120a] transition-colors hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-45">
                  <Radio className={`size-4 ${goLiveMutation.isPending ? 'motion-safe:animate-pulse' : ''}`} />
                  {goLiveMutation.isPending ? 'Starting broadcast…' : 'Go live'}
                </button>
                {!canMonetize && (
                  <button type="button" onClick={() => navigate(createPageUrl('CreatorMonetization'))}
                    className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-amber-200/85 hover:bg-white/5">
                    <Gift className="size-4 shrink-0" />
                    <span className="flex-1">Set up monetization to receive gifts</span>
                    <ArrowRight className="size-3.5 shrink-0" />
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* ── Gamification overlays ── */}
        {showSpinWheel  && <SpinWheel    streamId={liveStreamId} isHost onClose={()=>setShowSpinWheel(false)} />}
        {showLottery    && <StreamLottery streamId={liveStreamId} isHost onClose={()=>setShowLottery(false)} />}
        {showChallenge  && <ViewerChallenge streamId={liveStreamId} isHost onClose={()=>setShowChallenge(false)} />}

        {/* ── Host Goal Bar ── */}
        {showGoalBar && goLiveMutation.data?.id && (
          <div className="absolute z-20 left-3 right-3" style={{top:'calc(max(12px, env(safe-area-inset-top)) + 60px)'}}>
            <HostGoalBar streamId={goLiveMutation.data.id} isHost currentTotal={goLiveMutation.data?.viewer_count || 0}
              onGoalUpdate={(goal)=>setStreamGoal(goal)} />
          </div>
        )}

        {/* Tool panel overlays */}
        <AnimatePresence>
          {activeTool === 'theme' && (
            <ThemePanel
              onClose={() => setActiveTool(null)}
              onThemeChange={(change) => toast.success(`${change.type} applied`)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {(activeTool === 'beauty' || showBeauty) && (
            <BeautyPanel
              onClose={() => { setActiveTool(null); setShowBeauty(false); }}
              onApply={(effect) => toast.success(`${effect.type} applied`)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showSoundboard && <Soundboard onClose={() => setShowSoundboard(false)} />}
        </AnimatePresence>

        <AnimatePresence>
          {backdropMode && (
            <CustomStreamBackground
              videoRef={videoRef}
              onClose={() => setBackdropMode(false)}
              onProcessedStream={(stream) => {
                if (!stream) {
                  // Revert to raw camera track when background is cleared
                  const raw = cameraStream?.getVideoTracks?.()[0];
                  if (raw && typeof ZegoService.replaceTrack === 'function') {
                    ZegoService.replaceTrack(raw).catch(() => {});
                  }
                  return;
                }
                const track = stream.getVideoTracks()[0];
                if (track && typeof ZegoService.replaceTrack === 'function') {
                  ZegoService.replaceTrack(track).catch(err =>
                    console.warn('[CustomBG] replaceTrack:', err.message)
                  );
                }
              }}
            />
          )}
        </AnimatePresence>

        {obsPanel}

        {/* Game Select Panel */}
        <AnimatePresence>
          {showGameSelect && (
            <GameSelectPanel
              onGameSelect={(game) => {
                setSelectedGame(game);
                if (!title.trim()) setTitle(`Playing ${game.title}`);
                if (!category) setCategory('gaming');
                setShowGameSelect(false);
              }}
              onClose={() => setShowGameSelect(false)}
              deviceMode={gameDeviceMode}
              onDeviceModeChange={setGameDeviceMode}
            />
          )}
        </AnimatePresence>
      </main>
    );
  }

  // ── Pre-permission state ──
  return (
    <main className="fixed inset-0 z-50 grid overflow-y-auto bg-[#121110] px-4 text-white">
      <div className="m-auto w-full max-w-lg py-6">
        <section className="rounded-2xl border border-white/10 bg-[#1b1917] p-5 sm:p-7">
          <header className="mb-5 flex items-center justify-between gap-4 border-b border-white/10 pb-3">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-amber-300">Legion Live / Studio</p>
            <button type="button" onClick={handleClose} aria-label="Close stream setup" disabled={requestingMedia}
              className="grid size-11 place-items-center rounded-xl border border-white/15 text-white/80 hover:bg-white/10 disabled:opacity-40">
              <X className="size-5" />
            </button>
          </header>
          <Radio className="mb-3 size-6 text-amber-300" />
          <h1 className="text-2xl font-semibold tracking-tight">{permissionDenied ? 'Camera and microphone access blocked' : 'Open your private preview'}</h1>
          <p className="mb-5 mt-2 text-sm leading-relaxed text-white/70" role={permissionDenied ? 'alert' : undefined}>
            {permissionDenied
              ? 'Allow camera and microphone access in your browser’s site settings, then try again. If you’re in an embedded preview, open it in a separate browser tab.'
              : 'Enable your camera and microphone to check your setup. Nothing is broadcast until you select Go live.'}
          </p>
          <button type="button" onClick={requestCamera} disabled={requestingMedia}
            className="min-h-11 w-full rounded-xl bg-amber-300 px-4 text-sm font-semibold text-[#17120a] hover:bg-amber-200 disabled:opacity-50">
            {requestingMedia ? 'Waiting for browser permission…' : permissionDenied ? 'Try again' : 'Enable camera and microphone'}
          </button>
          <button type="button" onClick={() => setShowOBS(true)} disabled={requestingMedia}
            className="mt-2 min-h-11 w-full rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-50">
            Set up OBS instead
          </button>
        </section>
      </div>
      {obsPanel}
    </main>
  );
}
