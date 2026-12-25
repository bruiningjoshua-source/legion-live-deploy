import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines, CircleHelp, Clock, Database, FlipHorizontal, Headphones, Image, LayoutDashboard, ListVideo, MessageCircle,
  Mic, Music, ScreenShare, Share2, SlidersHorizontal, Sparkles, Sun, UserPlus, Users, Video, Volume2, Wand2, Youtube, ZoomIn,
} from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import ZegoService from './ZegoService';
import PrivateReplayLibrary from './PrivateReplayLibrary';

const button = 'rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-amber-300 disabled:opacity-50';
const input = 'w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white';

export function youtubeVideoId(value) {
  value = value.trim();
  if (/^[\w-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    const id = url.hostname === 'youtu.be' ? parts[0] :
      ['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname) ?
        (parts[0] === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : null) : null;
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}

function ConnectionMetrics({ viewerCount, peakViewers, includeAudience }) {
  const [stats, setStats] = useState(() => ZegoService.getStats());
  useEffect(() => ZegoService.onQualityChange(setStats), []);
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm">
      {[
        ['Connection', stats.rtt || stats.latency || stats.videoBitrate ? stats.networkQuality : 'Waiting for data'],
        ['Delay', stats.rtt || stats.latency ? `${Math.round(stats.rtt || stats.latency)} ms` : '—'],
        ['Video bitrate', stats.videoBitrate ? `${Math.round(stats.videoBitrate)} kbps` : '—'],
        ['Packet loss', stats.rtt || stats.latency || stats.videoBitrate ? `${Math.round(stats.packetLoss || 0)}%` : '—'],
        ...(includeAudience ? [['Watching now', viewerCount || 0], ['Peak viewers', peakViewers || 0]] : []),
      ].map(([label, value]) => <div key={label} className="rounded-lg bg-white/5 p-3"><dt className="text-white/55">{label}</dt><dd className="mt-1 font-semibold capitalize">{value}</dd></div>)}
    </dl>
  );
}

export default function RoomToolsSheet({
  open, onClose, initialSection, isHost, isModerator, isSignedIn, accountKey, hasCamera, hasMic, hasGuestCamera, settings, saveSetting, broadcast, replay,
  showChat, toggleChat, showUsers, share, showManagement, showModeration, showEffects, toggleMirror, mirrored, brightness, setBrightness,
  zoom, setZoom, playbackVolume, setPlaybackVolume, restoreSound, toggleGuestCamera, guestCameraOn,
  showDuration, toggleDuration, sendSupport, viewerCount, peakViewers,
  relayActive, toggleSimulcast,
}) {
  const [active, setActive] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [playingVideo, setPlayingVideo] = useState(null);
  const [micLevel, setMicLevel] = useState(1);
  const [musicLevel, setMusicLevel] = useState(0.5);
  const [key, setKey] = useState('');
  const [mixerReady, setMixerReady] = useState(false);
  const [replayTab, setReplayTab] = useState('record');
  const pending = useRef(false);
  const sectionVersion = useRef(0);
  useEffect(() => {
    sectionVersion.current++;
    setActive(open ? initialSection ?? null : null);
    setDraft('');
    setKey('');
    setPlayingVideo(null);
    setMessage('');
  }, [open, initialSection, accountKey, isHost]);
  useEffect(() => {
    sectionVersion.current++;
    setMixerReady(false);
    setMicLevel(1);
    setMusicLevel(0.5);
  }, [accountKey, hasMic]);
  const run = async (work, onSuccess) => {
    if (pending.current) return;
    pending.current = true;
    const version = sectionVersion.current;
    setBusy(true);
    setMessage('');
    try {
      const result = await work();
      if (version === sectionVersion.current) {
        onSuccess?.();
        if (typeof result === 'string') setMessage(result);
      }
    } catch (error) {
      if (version === sectionVersion.current) setMessage(error?.message || 'Could not complete that action.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const close = () => { sectionVersion.current++; onClose(); };
  const launch = (action) => { close(); action(); };
  const visit = (section) => {
    sectionVersion.current++;
    setDraft(section === 'Topic' ? settings.topic || '' : section === 'Program list' ? settings.program || '' : '');
    setMessage('');
    setActive(section);
    setPlayingVideo(null);
    setKey('');
  };
  const cameraControlsReady = broadcast.videoReady && !broadcast.screenStream;
  const joinedVideo = playingVideo && playingVideo.id === settings.youtube_id && playingVideo.startedAt === settings.youtube_started_at;
  const joinVideo = () => {
    const startedAt = settings.youtube_started_at;
    const elapsed = (Date.now() - Date.parse(startedAt)) / 1000;
    setPlayingVideo(previous => ({
      id: settings.youtube_id,
      startedAt,
      start: Number.isFinite(elapsed) ? Math.max(0, Math.floor(elapsed)) : 0,
      attempt: (previous?.attempt || 0) + 1,
    }));
  };
  const hostTools = isHost ? [
    ...(hasCamera ? [
      [Sparkles, 'Beauty', () => launch(() => showEffects('beauty'))],
      [Wand2, 'Magic', () => launch(() => showEffects('filters'))],
      [Image, 'Backgrounds', () => launch(() => showEffects('background'))],
      [FlipHorizontal, mirrored ? 'Unmirror broadcast' : 'Mirror broadcast', () => run(toggleMirror), !cameraControlsReady],
      [Sun, 'Fill light', () => visit('Fill light'), !cameraControlsReady], [ZoomIn, 'Zoom in', () => visit('Zoom in'), !cameraControlsReady],
      [ScreenShare, broadcast.screenStream ? 'Stop sharing' : 'Share screen', () => run(broadcast.toggleScreen), !broadcast.videoReady && !broadcast.screenStream],
    ] : []),
    ...(hasMic ? [
      [Mic, broadcast.micMuted ? 'Unmute mic' : 'Mute mic', () => run(broadcast.toggleMic)],
      [SlidersHorizontal, 'Mixer', () => visit('Mixer')], [Music, 'Music', () => visit('Music')],
      [AudioLines, 'Sounds', () => visit('Sounds')], [Headphones, 'Singing', () => visit('Singing')],
    ] : []),
    [MessageCircle, 'Topic', () => visit('Topic')], [ListVideo, 'Program list', () => visit('Program list')],
    [Youtube, 'YouTube', () => visit('YouTube')], [Video, 'Recorder', () => visit('Recorder')],
    [UserPlus, 'Newcomers', () => visit('Newcomers')], [Database, 'Data Center', () => visit('Data Center')],
  ] : [];
  const roomTools = [
    ...(showUsers ? [[Users, 'Users', () => launch(showUsers)]] : []), [Share2, 'Share link', () => run(share)],
    ...(toggleChat ? [[MessageCircle, showChat ? 'Hide chat' : 'Show chat', () => launch(toggleChat)]] : []),
    ...(setPlaybackVolume ? [[Volume2, 'Playback', () => visit('Playback')]] : []),
    ...(hasGuestCamera ? [[Video, guestCameraOn ? 'Turn off my camera' : 'Turn on my camera', () => run(toggleGuestCamera)]] : []),
    ...(!isHost && settings.program ? [[ListVideo, 'Program list', () => visit('Program list')]] : []),
    ...(!isHost && settings.youtube_id ? [[Youtube, 'Watch together', () => visit('YouTube')]] : []),
    ...((isHost || isModerator) && showManagement ? [[LayoutDashboard, 'Management', () => launch(showManagement)]] : []),
    ...(showModeration ? [[Users, 'Moderate participants', () => launch(showModeration)]] : []),
    [CircleHelp, 'Live Assistance', () => visit('Live Assistance')],
    ...(toggleDuration ? [[Clock, showDuration ? 'Hide live time' : 'Show live time', () => launch(toggleDuration)]] : []),
  ];
  const title = active === 'YouTube' && !isHost ? 'Watch together' : active || (isHost ? 'Host tools' : 'Viewer tools');
  const grid = (tools) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{tools.map(([Icon, label, onClick, disabled]) => (
    <button key={label} type="button" disabled={disabled || busy} onClick={onClick}
      className={`${button} flex min-h-12 items-center gap-2 text-left`}><Icon aria-hidden="true" className="size-4 shrink-0 text-amber-300" />{label}</button>
  ))}</div>;
  const slider = (label, value, min, max, step, change, display, disabled) => <label className="block space-y-2 text-sm">
    <span className="flex justify-between"><span>{label}</span><span className="font-mono text-amber-200">{display}</span></span>
    <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={event => change(Number(event.target.value))} className="w-full accent-amber-300" />
  </label>;

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) close(); }}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto border-white/15 bg-[#1b1917] text-white sm:max-w-xl">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="text-white/60">{!active && (isHost ? 'Control your broadcast and manage the room.' : 'Manage what you see and hear without changing the broadcast.')}</DialogDescription>
        {active && <button type="button" className="w-fit text-sm text-amber-200" onClick={() => visit(null)}>Back to all tools</button>}
        {!active && <div className="space-y-4">{hostTools.length > 0 && grid(hostTools)}<h3 className="text-sm font-semibold text-white/65">Room and playback</h3>{grid(roomTools)}</div>}
        {active === 'Fill light' && isHost && hasCamera && slider('Broadcast brightness', brightness, 0.8, 1.8, 0.05, setBrightness, `${Math.round(brightness * 100)}%`, !cameraControlsReady)}
        {active === 'Zoom in' && isHost && hasCamera && slider('Broadcast camera crop', zoom, 1, 2.5, 0.05, setZoom, `${zoom.toFixed(2)}×`, !cameraControlsReady)}
        {active === 'Playback' && setPlaybackVolume && <div className="space-y-4">
          {slider('Volume on this device', playbackVolume, 0, 1, 0.05, setPlaybackVolume, `${Math.round(playbackVolume * 100)}%`)}
          <button type="button" className={button} disabled={busy} onClick={() => run(restoreSound)}>Resume live playback</button>
        </div>}
        {active === 'Mixer' && isHost && hasMic && <div className="space-y-4">
          {!mixerReady ? <button type="button" className={button} disabled={busy} onClick={() => run(broadcast.activateMixer, () => setMixerReady(true))}>Enable broadcast mixer</button> : <>
            {slider('Microphone', micLevel, 0, 1.5, 0.05, value => { setMicLevel(value); broadcast.changeLevel('mic', value); }, `${Math.round(micLevel * 100)}%`)}
            {slider('Music', musicLevel, 0, 1, 0.05, value => { setMusicLevel(value); broadcast.changeLevel('music', value); }, `${Math.round(musicLevel * 100)}%`)}
          </>}
        </div>}
        {active === 'Music' && isHost && hasMic && <div className="space-y-3">
          <p className="text-sm text-white/65">Play an audio file you have permission to broadcast. Viewers hear it alongside your microphone.</p>
          <input className={input} type="file" aria-label="Broadcast music file" accept="audio/*" disabled={busy} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) run(() => broadcast.playMusic(file));
          }} />
          {broadcast.musicPlaying && <button type="button" className={button} disabled={busy} onClick={() => run(broadcast.stopMusic)}>Stop music</button>}
        </div>}
        {active === 'Sounds' && isHost && hasMic && <div className="flex flex-wrap gap-2">
          {[['Chime', [523, 659, 784]], ['Celebration', [392, 523, 659, 1047]], ['Countdown', [440, 440, 440, 880]]].map(([label, notes]) =>
            <button key={label} type="button" className={button} disabled={busy} onClick={() => run(() => broadcast.playSound(notes))}>{label}</button>)}
        </div>}
        {active === 'Singing' && isHost && hasMic && <div className="space-y-3">
          <p className="text-sm text-white/65">Enable a vocal preset that cuts low-frequency rumble and gives louder vocals more headroom.</p>
          <button type="button" className={button} disabled={busy} aria-pressed={broadcast.singing} onClick={() => run(broadcast.toggleSinging)}>{broadcast.singing ? 'Restore standard mic' : 'Enable singing preset'}</button>
        </div>}
        {(active === 'Topic' || active === 'Program list') && (isHost ? <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          run(async () => { await saveSetting(active === 'Topic' ? 'topic' : 'program', draft); return 'Updated for everyone in the room.'; });
        }}>
          {active === 'Topic' ? <input className={input} maxLength={100} aria-label="Room topic" value={draft} onChange={event => setDraft(event.target.value)} /> :
            <textarea className={input} maxLength={1200} rows={5} aria-label="Program list" placeholder="Enter each planned segment on its own line" value={draft} onChange={event => setDraft(event.target.value)} />}
          <button className={button} disabled={busy}>Save {active === 'Topic' ? 'topic' : 'program'}</button>
        </form> : <p className="whitespace-pre-wrap text-sm text-white/80">{settings.program || 'The host has not posted a program.'}</p>)}
        {active === 'Newcomers' && isHost && <div className="space-y-3">
          <p className="text-sm text-white/65">Show a welcome message with the current topic when someone first opens this room.</p>
          <button type="button" className={button} aria-pressed={!!settings.welcome} disabled={busy} onClick={() => run(async () => { await saveSetting('welcome', !settings.welcome); })}>{settings.welcome ? 'Turn off welcome' : 'Welcome new viewers'}</button>
        </div>}
        {active === 'YouTube' && <div className="space-y-5">
          <section className="space-y-3">
            <h3 className="font-semibold">Watch together</h3>
            {isHost && <form className="flex flex-wrap gap-2" onSubmit={event => {
              event.preventDefault();
              run(async () => {
                const id = youtubeVideoId(draft);
                if (!id) throw new Error('Enter a valid YouTube video link or ID.');
                await saveSetting('youtube', id);
                return 'Video shared with the room.';
              });
            }}>
              <input className={`${input} min-w-40 flex-1`} type="text" aria-label="YouTube video link" placeholder="YouTube video link" value={draft} onChange={event => setDraft(event.target.value)} maxLength={300} />
              <button className={button} disabled={busy}>Share video</button>
            </form>}
            {settings.youtube_id && <>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button} onClick={joinVideo}>{joinedVideo ? 'Rejoin playback' : 'Join playback'}</button>
                {isHost && <button type="button" className={button} disabled={busy} onClick={() => run(() => saveSetting('youtube', ''), () => setPlayingVideo(null))}>Stop sharing video</button>}
              </div>
              {joinedVideo && <iframe key={playingVideo.attempt} title="Shared YouTube video" className="aspect-video w-full rounded-lg" allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen src={`https://www.youtube-nocookie.com/embed/${playingVideo.id}?autoplay=1&start=${playingVideo.start}`} />}
              <p className="text-xs text-white/55">The player joins at the room’s current timestamp. Some videos do not allow embedding.</p>
            </>}
          </section>
          {isHost && <form className="space-y-3 border-t border-white/10 pt-4" autoComplete="off" onSubmit={event => {
            event.preventDefault();
            if (busy) return;
            const streamKey = key.trim();
            setKey('');
            run(() => toggleSimulcast(relayActive ? undefined : streamKey));
          }}>
            <h3 className="font-semibold">Simulcast to your channel</h3>
            <p className="text-sm text-white/65">Use a stream key from YouTube Studio. Once the relay is requested, confirm it is receiving video in YouTube Studio.</p>
            {!relayActive && <input className={input} type="password" aria-label="YouTube Live stream key" value={key} onChange={event => setKey(event.target.value)} maxLength={100} disabled={busy} required />}
            <button className={button} disabled={busy || (!relayActive && !key.trim())}>{relayActive ? 'Disconnect YouTube relay' : 'Request YouTube relay'}</button>
            {relayActive && <p role="status" className="text-sm text-amber-200">Relay requested. Check YouTube Studio for ingest status.</p>}
          </form>}
        </div>}
        {active === 'Recorder' && isHost && <div className="space-y-3">
          <div className="flex gap-2"><button type="button" className={button} aria-pressed={replayTab === 'record'} onClick={() => setReplayTab('record')}>Record</button><button type="button" className={button} aria-pressed={replayTab === 'library'} onClick={() => setReplayTab('library')}>Private replays</button></div>
          {replayTab === 'library' ? <PrivateReplayLibrary key={accountKey} accountKey={accountKey} /> : <>
            <p className="text-sm text-white/65">Record your outgoing camera or shared screen and broadcast audio. Replays are private. Keep this tab open while recording and saving. Each replay can run up to 20 minutes.</p>
            {replay.status !== 'idle' && <p role="status" className="text-sm text-amber-200">{{ recording: 'Recording in progress', saving: 'Saving private replay…', saved: 'Saved to Private replays' }[replay.status] || replay.status}</p>}
            {replay.status === 'recording' ? <button type="button" className={button} disabled={busy} onClick={() => run(async () => { await replay.stop(); })}>Stop and save</button> :
              <button type="button" className={button} disabled={busy || replay.status === 'saving' || !hasMic} onClick={() => run(async () => { await replay.start(await broadcast.getRecordingStream()); })}>Start recording</button>}
          </>}
        </div>}
        {(active === 'Live Assistance' || (active === 'Data Center' && isHost)) && <ConnectionMetrics viewerCount={viewerCount} peakViewers={peakViewers} includeAudience={active === 'Data Center'} />}
        {active === 'Live Assistance' && <div className="space-y-3">
          <p className="text-sm text-white/65">Check your network, confirm camera and microphone permissions in your browser, and reconnect if the feed stalls.</p>
          {isSignedIn ? <form className="space-y-3" onSubmit={event => {
            event.preventDefault();
            run(async () => { await sendSupport(draft); return 'Request sent to Legion staff.'; }, () => setDraft(''));
          }}>
            <textarea className={input} aria-label="Message to Legion support" placeholder="Describe what happened. Do not include passwords or stream keys." value={draft} onChange={event => setDraft(event.target.value)} maxLength={1500} rows={3} disabled={busy} required />
            <button className={button} disabled={busy || !draft.trim()}>Contact Legion support</button>
          </form> : <p className="text-sm text-white/65">Sign in to contact Legion support.</p>}
        </div>}
        {message && <p role="status" className="text-sm text-amber-200">{message}</p>}
      </DialogContent>
    </Dialog>
  );
}
