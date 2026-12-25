import React, { useState, useRef, useEffect, useCallback } from 'react';
import { SkipBack, SkipForward, Play, Pause, Volume2, ZoomIn, ZoomOut, Trash2, AlignLeft, Music, ChevronRight } from 'lucide-react';

function formatTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
}

export default function StudioAudioEditor({ audioUrl, onExport }) {
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [chapters, setChapters] = useState([]);
  const [playbackError, setPlaybackError] = useState(false);

  const audioRef = useRef(null);
  const canvasRef = useRef(null);
  const waveDataRef = useRef(null);

  useEffect(() => {
    if (!audioUrl) return;
    const audio = new Audio();
    audio.onloadedmetadata = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => setPlaybackError(true);
    audio.src = audioUrl;
    audio.ontimeupdate = () => setCurrent(audio.currentTime);
    audio.onended = () => setPlaying(false);
    audioRef.current = audio;
    const controller = new AbortController();
    generateWaveform(audioUrl, controller.signal);
    return () => {
      controller.abort();
      audio.pause();
      audio.onloadedmetadata = null;
      audio.ontimeupdate = null;
      audio.onended = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
    };
  }, [audioUrl]);

  const generateWaveform = async (url, signal) => {
    let audioContext;
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      audioContext = new AudioContext();
      const decoded = await audioContext.decodeAudioData(buf);
      if (signal.aborted) return;
      setDuration(decoded.duration);
      const data = decoded.getChannelData(0);
      const samples = 800;
      const blockSize = Math.floor(data.length / samples);
      const peaks = [];
      for (let i = 0; i < samples; i++) {
        let max = 0;
        for (let j = 0; j < blockSize; j++) max = Math.max(max, Math.abs(data[i * blockSize + j] || 0));
        peaks.push(max);
      }
      waveDataRef.current = peaks;
      drawWaveform(peaks, 0, decoded.duration);
    } catch {
      waveDataRef.current = null;
    } finally {
      audioContext?.close().catch(() => {});
    }
  };

  const drawWaveform = useCallback((peaks, cur, dur) => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // bg
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, W, H);

    // time grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const gridCount = 10;
    for (let i = 0; i <= gridCount; i++) {
      const x = (i / gridCount) * W;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.font = '10px monospace';
      if (dur) ctx.fillText(formatTime((i / gridCount) * dur), x + 2, H - 4);
    }

    // waveform bars
    const barW = (W / peaks.length) * zoom;
    for (let i = 0; i < peaks.length; i++) {
      const x = i * (W / peaks.length);
      const barH = peaks[i] * H * 0.85;
      ctx.fillStyle = 'rgba(99,179,237,0.7)';
      ctx.fillRect(x, (H - barH) / 2, Math.max(1, barW - 0.5), barH);
    }

    // playhead
    if (dur) {
      const px = (cur / dur) * W;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(px, 8, 5, 0, Math.PI * 2); ctx.fill();
    }

    // chapter markers
    chapters.forEach(ch => {
      if (!dur) return;
      const x = (ch.time / dur) * W;
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 2]);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText(ch.title.slice(0,12), x + 3, 12);
    });
  }, [zoom, chapters]);

  useEffect(() => {
    if (waveDataRef.current) {
      drawWaveform(waveDataRef.current, currentTime, duration);
    }
  }, [currentTime, duration, drawWaveform]);

  const handleCanvasClick = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const t = ratio * duration;
    if (audioRef.current) audioRef.current.currentTime = t;
    setCurrent(t);
  };

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) { a.pause(); setPlaying(false); }
    else { a.play().then(() => { setPlaying(true); setPlaybackError(false); }).catch(() => setPlaybackError(true)); }
  };

  const skip = (n) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, Math.min(duration, currentTime + n));
  };

  const addChapterAtPlayhead = () => {
    const title = `Chapter ${chapters.length + 1}`;
    setChapters(prev => [...prev, { time: currentTime, title }].sort((a,b) => a.time - b.time));
  };

  if (!audioUrl) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-white/20">
        <Music className="w-16 h-16 mb-4 opacity-30" />
        <p className="text-sm">Record or upload an episode to start editing</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Transport Controls */}
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.06]">
        <button onClick={() => skip(-10)} className="text-white/60 hover:text-white transition-colors">
          <SkipBack className="w-5 h-5" />
        </button>
        <button
          onClick={togglePlay}
          className="w-10 h-10 rounded-full bg-amber-500 hover:bg-amber-400 flex items-center justify-center text-black transition-colors"
        >
          {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
        </button>
        <button onClick={() => skip(10)} className="text-white/60 hover:text-white transition-colors">
          <SkipForward className="w-5 h-5" />
        </button>

        <div className="font-mono text-sm text-white/80 tabular-nums">
          {formatTime(currentTime)} / {formatTime(duration)}
        </div>

        <div className="flex-1" />

        {/* Volume */}
        <Volume2 className="w-4 h-4 text-white/40" />
        <input type="range" min={0} max={1} step={0.01} value={volume}
          onChange={e => { setVolume(+e.target.value); if (audioRef.current) audioRef.current.volume = +e.target.value; }}
          className="w-20 accent-amber-500"
        />

        {/* Zoom */}
        <button onClick={() => setZoom(z => Math.max(0.5, z - 0.5))} className="text-white/40 hover:text-white transition-colors">
          <ZoomOut className="w-4 h-4" />
        </button>
        <button onClick={() => setZoom(z => Math.min(4, z + 0.5))} className="text-white/40 hover:text-white transition-colors">
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>

      {/* Waveform */}
      <div className="rounded-xl overflow-hidden border border-white/[0.06] cursor-crosshair relative">
        <canvas
          ref={canvasRef}
          width={800}
          height={140}
          className="w-full"
          style={{ height: 140 }}
          onClick={handleCanvasClick}
        />
      </div>

      <p className="text-sm text-white/55">Preview your audio and add timestamps to the show notes. Audio is published as uploaded; waveform editing and effects are not available here.</p>
      {playbackError && <p role="alert" className="text-sm text-red-300">Could not preview this audio.</p>}
      <button type="button" onClick={addChapterAtPlayhead} disabled={!duration} className="flex items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-2 text-sm text-white/70 disabled:opacity-50">
        <AlignLeft className="w-4 h-4" /> Add chapter
      </button>

      {/* Chapters list */}
      {chapters.length > 0 && (
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
          <p className="text-white/60 text-xs font-medium uppercase tracking-wide mb-3">Chapters ({chapters.length})</p>
          <div className="space-y-1.5">
            {chapters.map((ch, i) => (
              <div key={i} className="flex items-center gap-3 py-1.5 px-3 rounded-lg bg-white/[0.03] group">
                <span className="font-mono text-xs text-green-400 w-12">{formatTime(ch.time)}</span>
                <input
                  value={ch.title}
                  onChange={e => setChapters(prev => prev.map((c, j) => j === i ? { ...c, title: e.target.value } : c))}
                  className="flex-1 bg-transparent text-white/80 text-sm outline-none"
                />
                <button
                  onClick={() => setChapters(prev => prev.filter((_, j) => j !== i))}
                  className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-300 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Export */}
      <button
        onClick={() => onExport?.({ duration_seconds: Math.round(duration), show_notes: chapters.map(chapter => `${formatTime(chapter.time)} - ${chapter.title.trim()}`).join('\n') })}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold text-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
      >
        <ChevronRight className="w-4 h-4" /> Continue to Publish
      </button>
    </div>
  );
}
