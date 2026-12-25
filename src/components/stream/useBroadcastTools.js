import { useCallback, useEffect, useRef, useState } from 'react';
import ZegoService from './ZegoService';

export default function useBroadcastTools(streamId, localBroadcast) {
  const [screenStream, setScreenStream] = useState(null);
  const [videoReady, setVideoReady] = useState(false);
  const [micMuted, setMicMuted] = useState(() => ZegoService.localMicMuted);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [singing, setSinging] = useState(false);
  const outputTrack = useRef(null);
  const screenRef = useRef(null);
  const screenRequest = useRef(null);
  const mixerRef = useRef(null);
  const liveOwner = useRef(null);
  const currentMicMuted = useRef(micMuted);

  useEffect(() => {
    liveOwner.current = localBroadcast ? streamId : null;
    setVideoReady(false);
    setScreenStream(null);
    setMusicPlaying(false);
    setSinging(false);
    currentMicMuted.current = ZegoService.localMicMuted;
    setMicMuted(currentMicMuted.current);
    return () => {
      liveOwner.current = null;
      screenRef.current?.getTracks().forEach(track => track.stop());
      screenRef.current = null;
      screenRequest.current = null;
      const mixer = mixerRef.current;
      if (mixer) {
        mixer.music.pause();
        if (mixer.url) URL.revokeObjectURL(mixer.url);
        mixer.sourceTrack.stop();
        mixer.context.close().catch(() => {});
      }
      mixerRef.current = null;
      outputTrack.current = null;
    };
  }, [streamId, localBroadcast]);

  const getCameraSource = useCallback(() => ZegoService.getCameraSource(), []);
  const attachVideo = useCallback(async (stream) => {
    const track = stream.getVideoTracks()[0];
    if (ZegoService.publishStreamId !== streamId || !track || !await ZegoService.replaceTrack(track)) return false;
    outputTrack.current = track;
    setVideoReady(true);
    return true;
  }, [streamId]);

  const stopScreen = () => {
    screenRef.current?.getTracks().forEach(track => track.stop());
    screenRef.current = null;
    setScreenStream(null);
  };
  const toggleScreen = async () => {
    if (screenRef.current) return stopScreen();
    if (screenRequest.current) return;
    if (!videoReady || !navigator.mediaDevices?.getDisplayMedia) throw new Error('Screen sharing requires an active camera broadcast and a compatible desktop browser.');
    const request = navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    screenRequest.current = request;
    try {
      const source = await request;
      const videoTrack = source.getVideoTracks()[0];
      if (screenRequest.current !== request || liveOwner.current !== streamId || !videoTrack) {
        source.getTracks().forEach(track => track.stop());
        return;
      }
      screenRef.current = source;
      setScreenStream(source);
      videoTrack.addEventListener('ended', () => { if (screenRef.current === source) stopScreen(); }, { once: true });
    } finally {
      if (screenRequest.current === request) screenRequest.current = null;
    }
  };

  const activateMixer = async () => {
    if (mixerRef.current) {
      await mixerRef.current.ready;
      await mixerRef.current.context.resume();
      return mixerRef.current;
    }
    const microphone = localBroadcast?.getAudioTracks()[0];
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!microphone || !AudioContextClass || liveOwner.current !== streamId) throw new Error('A local microphone and a compatible browser are required.');
    const context = new AudioContextClass();
    const sourceTrack = microphone.clone();
    sourceTrack.enabled = true;
    const destination = context.createMediaStreamDestination();
    const limiter = context.createDynamicsCompressor();
    limiter.connect(destination);
    const input = context.createMediaStreamSource(new MediaStream([sourceTrack]));
    const mic = context.createGain();
    mic.gain.value = currentMicMuted.current ? 0 : 1;
    const voice = context.createBiquadFilter();
    voice.type = 'highpass';
    voice.frequency.value = 20;
    input.connect(voice).connect(mic).connect(limiter);
    const music = new Audio();
    music.preload = 'auto';
    const musicVolume = context.createGain();
    musicVolume.gain.value = 0.5;
    context.createMediaElementSource(music).connect(musicVolume).connect(limiter);
    music.onended = () => setMusicPlaying(false);
    const mixedTrack = destination.stream.getAudioTracks()[0];
    const mixer = { context, destination, sourceTrack, mic, music, musicVolume, limiter, voice };
    mixerRef.current = mixer;
    mixer.ready = (async () => {
      await context.resume();
      const response = await ZegoService.engine.replaceTrack(localBroadcast, mixedTrack);
      if (response?.errorCode) throw new Error('Could not send mixed audio.');
      ZegoService.setBroadcastMicMuted(streamId, false);
    })();
    try { await mixer.ready; }
    catch (error) {
      mixerRef.current = null;
      sourceTrack.stop();
      await context.close();
      throw error;
    }
    return mixer;
  };

  const toggleMic = () => {
    const next = !currentMicMuted.current;
    if (mixerRef.current) mixerRef.current.mic.gain.value = next ? 0 : mixerRef.current.micLevel ?? 1;
    else if (!ZegoService.setBroadcastMicMuted(streamId, next)) throw new Error('Could not change your microphone.');
    currentMicMuted.current = next;
    setMicMuted(next);
  };
  const changeLevel = (channel, level) => {
    const mixer = mixerRef.current;
    if (!mixer) return;
    if (channel === 'mic') {
      mixer.micLevel = level;
      if (!currentMicMuted.current) mixer.mic.gain.value = level;
    } else mixer.musicVolume.gain.value = level;
  };
  const playMusic = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('audio/') || file.size > 50 * 1024 * 1024) throw new Error('Choose an audio file under 50 MB.');
    const mixer = await activateMixer();
    mixer.music.pause();
    setMusicPlaying(false);
    if (mixer.url) URL.revokeObjectURL(mixer.url);
    mixer.url = URL.createObjectURL(file);
    mixer.music.src = mixer.url;
    await mixer.music.play();
    setMusicPlaying(true);
  };
  const stopMusic = () => { mixerRef.current?.music.pause(); setMusicPlaying(false); };
  const playSound = async (notes) => {
    const { context, limiter } = await activateMixer();
    notes.forEach((frequency, index) => {
      const tone = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + index * 0.13;
      tone.type = 'sine';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      tone.connect(gain).connect(limiter);
      tone.start(start);
      tone.stop(start + 0.25);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    });
  };
  const toggleSinging = async () => {
    const { voice, limiter } = await activateMixer();
    voice.frequency.value = singing ? 20 : 85;
    limiter.threshold.value = singing ? -24 : -17;
    setSinging(!singing);
  };

  const getRecordingStream = async () => {
    if (!localBroadcast || (localBroadcast.getVideoTracks().length && !outputTrack.current)) throw new Error('Wait for the live video track before recording.');
    const mixer = await activateMixer();
    const tracks = mixer.destination.stream.getAudioTracks();
    if (outputTrack.current) tracks.push(outputTrack.current);
    return new MediaStream(tracks);
  };

  return { getCameraSource, attachVideo, videoReady, screenStream, toggleScreen, stopScreen, toggleMic, micMuted,
    activateMixer, changeLevel, musicPlaying, playMusic, stopMusic, playSound, singing, toggleSinging,
    getRecordingStream };
}
