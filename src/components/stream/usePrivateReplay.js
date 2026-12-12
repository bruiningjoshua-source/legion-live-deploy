import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';

export const replayAction = (action, extra) => base44.functions.invoke('privateReplay', { action, ...extra }).then(result => result.data);

function encodeSegment(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',', 2)[1]);
    reader.onerror = () => reject(new Error('Could not read the recording segment.'));
    reader.readAsDataURL(blob);
  });
}

export default function usePrivateReplay(streamId) {
  const active = useRef(null);
  const generation = useRef(0);
  const [status, setStatus] = useState('idle');
  const stop = useCallback(async () => {
    generation.current++;
    const record = active.current;
    if (!record) return;
    if (record.recorder.state !== 'inactive') record.recorder.stop();
    return record.saved;
  }, []);

  useEffect(() => () => { stop().catch(() => {}); }, [stop, streamId]);

  const start = async (stream) => {
    if (active.current || !stream || !globalThis.MediaRecorder) throw new Error('Recording is unavailable on this device.');
    const video = stream.getVideoTracks().length > 0;
    const types = video ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const mimeType = types.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('This browser does not support a replay recording format.');
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 700_000, audioBitsPerSecond: 96_000 });
    const request = ++generation.current;
    const { id } = await replayAction('start', { streamId, mimeType });
    if (request !== generation.current || stream.getTracks().some(track => track.readyState !== 'live')) {
      await replayAction('delete', { id }).catch(() => {});
      throw new Error('The broadcast changed before the recording could start.');
    }
    let index = 0;
    let writing = Promise.resolve();
    let failure;
    let resolveSaved;
    let rejectSaved;
    let queuedBytes = 0;
    const saved = new Promise((resolve, reject) => { resolveSaved = resolve; rejectSaved = reject; });
    saved.catch(() => {});
    active.current = { recorder, saved };
    recorder.ondataavailable = ({ data }) => {
      if (!data.size || failure) return;
      queuedBytes += data.size;
      if (queuedBytes > 12 * 1024 * 1024) {
        failure = new Error('Upload could not keep up with the recording. Check your connection.');
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      const part = index++;
      writing = writing.then(async () => {
        if (failure) return;
        const payload = await encodeSegment(data);
        try { await replayAction('append', { id, part, payload }); }
        catch { await replayAction('append', { id, part, payload }); }
      }).catch(error => {
        failure = error;
        if (recorder.state !== 'inactive') recorder.stop();
      }).finally(() => { queuedBytes -= data.size; });
    };
    recorder.onerror = () => { failure = new Error('The browser stopped recording.'); };
    const timer = setTimeout(() => { stop().catch(() => {}); }, 20 * 60_000);
    recorder.onstop = async () => {
      clearTimeout(timer);
      setStatus('saving');
      try {
        await writing;
        if (failure) throw failure;
        await replayAction('finish', { id, part: index });
        setStatus('saved');
        resolveSaved(id);
      } catch (error) {
        await replayAction('delete', { id }).catch(() => {});
        setStatus(error.message || 'The replay could not be saved.');
        rejectSaved(error);
      } finally {
        active.current = null;
      }
    };
    try {
      recorder.start(4000);
      setStatus('recording');
    } catch (error) {
      clearTimeout(timer);
      active.current = null;
      await replayAction('delete', { id }).catch(() => {});
      throw error;
    }
  };

  return { status, start, stop };
}
