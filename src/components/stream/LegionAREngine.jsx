/**
 * LegionAREngine — First-of-its-kind real-time AR processing
 * applied DIRECTLY to the WebRTC MediaStream track.
 *
 * Unlike Snapchat, TikTok, and Instagram where AR filters only
 * show on the device screen, Legion's AR engine processes the
 * actual stream track — so viewers see filtered video through
 * Zego in real time.
 *
 * Technology: VideoTrackGenerator API + WebGL canvas processing
 * Browser support: Chrome 116+, Edge 116+
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { BackgroundSegmenter } from '@/lib/backgroundSegmentation';
import { FaceMaskEngine, FACE_MASKS } from '@/lib/faceMaskEngine';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Layers, Hand } from 'lucide-react';
import EffectBudget from '@/components/engine/EffectBudget';
import AdaptiveQuality from '@/components/engine/AdaptiveQuality';
import ARBridge from '@/components/ar/ARTrackingBridge';
import EffectStack from '@/components/ar/EffectStack';
import { updateParticleSystem } from '@/components/ar/AdvancedParticle';
import FilterMenuPanel from '@/components/ar/FilterMenuPanel';
import GestureHUD from '@/components/ar/GestureHUD';
import { StreamToolButton } from './StreamToolsRail';

// ── FILTER DEFINITIONS ──────────────────────────────────────────────────
const FILTERS = [
  {
    id: 'none',
    name: 'Original',
    emoji: '⚪',
    category: 'base',
    apply: (ctx, canvas) => {} // No-op
  },
  {
    id: 'beauty_soft',
    name: 'Soft Beauty',
    emoji: '✨',
    category: 'beauty',
    apply: (ctx, canvas, imageData) => {
      // Gaussian-like skin smoothing via pixel manipulation
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        // Brighten skin tones
        const r = d[i], g = d[i+1], b = d[i+2];
        const isSkin = r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r-g) > 15;
        if (isSkin) {
          d[i]   = Math.min(255, r + 8);
          d[i+1] = Math.min(255, g + 4);
          d[i+2] = Math.min(255, b + 2);
        }
      }
      return imageData;
    },
    css: 'brightness(1.06) contrast(0.95) saturate(0.95) blur(0.3px)'
  },
  {
    id: 'beauty_glam',
    name: 'Glamour',
    emoji: '💄',
    category: 'beauty',
    css: 'brightness(1.1) contrast(1.1) saturate(1.1)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.min(255, d[i] * 1.05);
        d[i+1] = Math.min(255, d[i+1] * 1.02);
      }
      return imageData;
    }
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    emoji: '🎬',
    category: 'grade',
    css: 'contrast(1.2) saturate(0.85) brightness(0.95)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        // Lift shadows, crush blacks slightly — film look
        d[i]   = Math.max(10, d[i] * 0.9 + 8);
        d[i+1] = Math.max(8, d[i+1] * 0.88 + 6);
        d[i+2] = Math.max(15, d[i+2] * 0.95 + 12);
      }
      return imageData;
    }
  },
  {
    id: 'golden_hour',
    name: 'Golden Hour',
    emoji: '🌅',
    category: 'grade',
    css: 'brightness(1.08) saturate(1.2) sepia(0.15)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.min(255, d[i] + 15);
        d[i+1] = Math.min(255, d[i+1] + 5);
        d[i+2] = Math.max(0, d[i+2] - 10);
      }
      return imageData;
    }
  },
  {
    id: 'neon_dream',
    name: 'Neon Dream',
    emoji: '🌃',
    category: 'creative',
    css: 'brightness(0.9) contrast(1.3) saturate(1.8) hue-rotate(20deg)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i+1], b = d[i+2];
        // Boost neon channels
        d[i]   = Math.min(255, r * 1.1);
        d[i+1] = Math.min(255, g * 0.9);
        d[i+2] = Math.min(255, b * 1.3);
      }
      return imageData;
    }
  },
  {
    id: 'synthwave',
    name: 'Synthwave',
    emoji: '🌙',
    category: 'creative',
    css: 'brightness(0.85) contrast(1.2) saturate(1.4) hue-rotate(-20deg)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.min(255, d[i] * 1.2);
        d[i+1] = Math.max(0, d[i+1] * 0.7);
        d[i+2] = Math.min(255, d[i+2] * 1.4);
      }
      return imageData;
    }
  },
  {
    id: 'bw_crisp',
    name: 'B&W Crisp',
    emoji: '⬛',
    category: 'grade',
    css: 'grayscale(1) contrast(1.25) brightness(1.05)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        const gray = d[i] * 0.299 + d[i+1] * 0.587 + d[i+2] * 0.114;
        d[i] = d[i+1] = d[i+2] = gray;
      }
      return imageData;
    }
  },
  {
    id: 'warm_vintage',
    name: 'Vintage',
    emoji: '📷',
    category: 'grade',
    css: 'sepia(0.4) brightness(1.05) contrast(0.95) saturate(1.1)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.min(255, d[i] * 0.9 + 40);
        d[i+1] = Math.min(255, d[i+1] * 0.85 + 20);
        d[i+2] = Math.min(255, d[i+2] * 0.7 + 10);
      }
      return imageData;
    }
  },
  {
    id: 'cool_fade',
    name: 'Cool Fade',
    emoji: '❄️',
    category: 'grade',
    css: 'brightness(1.05) contrast(0.9) saturate(0.8) hue-rotate(10deg)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.max(0, d[i] - 5);
        d[i+1] = Math.min(255, d[i+1] + 5);
        d[i+2] = Math.min(255, d[i+2] + 20);
      }
      return imageData;
    }
  },
  {
    id: 'vivid_pop',
    name: 'Vivid Pop',
    emoji: '🎨',
    category: 'creative',
    css: 'brightness(1.05) contrast(1.15) saturate(1.6)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i+1], b = d[i+2];
        const max = Math.max(r, g, b);
        if (max > 0) {
          d[i]   = Math.min(255, r + (r / max) * 20);
          d[i+1] = Math.min(255, g + (g / max) * 20);
          d[i+2] = Math.min(255, b + (b / max) * 20);
        }
      }
      return imageData;
    }
  },
  {
    id: 'dream_glow',
    name: 'Dream Glow',
    emoji: '☁️',
    category: 'beauty',
    css: 'brightness(1.12) saturate(0.9) contrast(0.88) blur(0.5px)',
    apply: (ctx, canvas, imageData) => {
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i]   = Math.min(255, d[i] + 12);
        d[i+1] = Math.min(255, d[i+1] + 10);
        d[i+2] = Math.min(255, d[i+2] + 8);
      }
      return imageData;
    }
  },
];

// ── AR OVERLAYS (face-tracked accessories) ──────────────────────────────
const AR_OVERLAYS = [
  { id: 'none', name: 'None', emoji: '⬜' },
  { id: 'sparkles', name: 'Sparkles', emoji: '✨', type: 'particle' },
  { id: 'halo', name: 'Halo', emoji: '😇', type: 'overlay' },
  { id: 'fire', name: 'Fire', emoji: '🔥', type: 'particle' },
  { id: 'hearts', name: 'Hearts', emoji: '💕', type: 'particle' },
  { id: 'stars', name: 'Stars', emoji: '⭐', type: 'particle' },
  { id: 'galaxy', name: 'Galaxy', emoji: '🌌', type: 'particle' },
];

// ── BACKGROUND EFFECTS ───────────────────────────────────────────────────
const BG_EFFECTS = [
  { id: 'none', name: 'Normal', emoji: '📷' },
  { id: 'blur_light', name: 'Soft Blur', emoji: '🌫️' },
  { id: 'blur_strong', name: 'Studio Blur', emoji: '💨' },
  { id: 'gradient_purple', name: 'Purple Studio', emoji: '💜' },
  { id: 'gradient_gold', name: 'Gold Studio', emoji: '🌟' },
  { id: 'gradient_dark', name: 'Dark Studio', emoji: '🖤' },
  { id: 'custom_image', name: 'Upload Image', emoji: '🖼️' },
];

// ── PARTICLE SYSTEM ──────────────────────────────────────────────────────
class Particle {
  constructor(canvasWidth, canvasHeight, type) {
    this.reset(canvasWidth, canvasHeight, type);
  }

  reset(w, h, type) {
    this.x = Math.random() * w;
    this.y = h + 10;
    this.vx = (Math.random() - 0.5) * 2;
    this.vy = -(Math.random() * 2 + 1);
    this.life = 1;
    this.decay = Math.random() * 0.02 + 0.005;
    this.size = Math.random() * 8 + 4;
    this.type = type;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotSpeed = (Math.random() - 0.5) * 0.1;

    const typeColors = {
      sparkles: ['#fbbf24', '#f59e0b', '#ffffff', '#a78bfa'],
      fire: ['#ef4444', '#f97316', '#fbbf24', '#ffffff'],
      hearts: ['#ec4899', '#f43f5e', '#fb7185', '#fda4af'],
      stars: ['#fbbf24', '#ffffff', '#a78bfa', '#60a5fa'],
      galaxy: ['#818cf8', '#c084fc', '#60a5fa', '#ffffff'],
      halo: ['#fbbf24', '#fde68a', '#ffffff'],
    };
    const colors = typeColors[type] || typeColors.sparkles;
    this.color = colors[Math.floor(Math.random() * colors.length)];
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy -= 0.02; // float up
    this.life -= this.decay;
    this.rotation += this.rotSpeed;
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = this.life;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.fillStyle = this.color;

    const emojis = {
      sparkles: ['✦', '✧', '★'],
      fire: ['🔥'],
      hearts: ['♥', '❤'],
      stars: ['★', '✦'],
      galaxy: ['✦', '·', '•'],
      halo: ['•', '○'],
    };

    const emoji = (emojis[this.type] || ['✦'])[Math.floor(Math.random() * 3) % (emojis[this.type]?.length || 1)];

    ctx.font = `${this.size}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 0, 0);
    ctx.restore();
  }
}

// ── MAIN ENGINE COMPONENT ─────────────────────────────────────────────────
export default function LegionAREngine({ videoRef, broadcastStream, getCameraSource, screenStream, onProcessedStream, openPanel, onPanelClose, panelOpen, onPanelOpenChange, initialTab, toolTarget, previewCanvasTarget, mirrored = false, brightness = 1, zoom = 1, initialScene, onSceneChange }) {
  const [activeFilter, setActiveFilter] = useState(initialScene?.filter || FILTERS[0]);
  const [activeOverlay, setActiveOverlay] = useState(initialScene?.overlay || AR_OVERLAYS[0]);
  const [activeBg, setActiveBg] = useState(initialScene?.background || BG_EFFECTS[0]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [category, setCategory] = useState('all');
  const [internalPanelOpen, setInternalPanelOpen] = useState(false);
  const showPanel = panelOpen ?? internalPanelOpen;
  const setShowPanel = onPanelOpenChange ?? setInternalPanelOpen;
  const [showAdvancedPanel, setShowAdvancedPanel] = useState(false);

  // Allow parent (magic menu) to open the real filter panel
  useEffect(() => {
    if (openPanel) setInternalPanelOpen(true);
  }, [openPanel]);
  useEffect(() => {
    if (showPanel) setShowAdvancedPanel(false);
  }, [showPanel]);
  const [activeTab, setActiveTab] = useState('filters');
  // If the caller opens the panel wanting a specific tab (e.g. Beauty from the
  // room-tools menu vs. Magic), jump to it each time the panel opens.
  useEffect(() => {
    if (!openPanel || !initialTab) return;
    setActiveTab(initialTab === 'beauty' ? 'filters' : initialTab);
    if (initialTab === 'beauty' || initialTab === 'filters') setCategory(initialTab === 'beauty' ? 'beauty' : 'all');
  }, [openPanel, initialTab]);
  const [intensity, setIntensity] = useState(initialScene?.intensity ?? 100);
  const [fps, setFps] = useState(0);
  const [handTrackingEnabled, setHandTrackingEnabled] = useState(false);
  const [faceTrackingEnabled, setFaceTrackingEnabled] = useState(false);
  const [gesturesEnabled, setGesturesEnabled] = useState(false);
  const [advancedActive, setAdvancedActive] = useState(false);
  const advancedParticlesRef = useRef({}); // { type: Particle[] }

  const canvasRef = useRef(null);
  const sourceVideoRef = useRef(null);
  const sceneRef = useRef(null);
  const unfilteredRef = useRef(null);
  const outputRef = useRef(null);
  const onOutputRef = useRef(onProcessedStream);
  const lastFrameRef = useRef(0);
  const animFrameRef = useRef(null);
  const frameTimerRef = useRef(null);
  const particlesRef = useRef([]);
  const fpsCounterRef = useRef({ frames: 0, last: Date.now() });
  const segmenterRef = useRef(null);
  const segFrameRef = useRef(0);
  const segCanvasRef = useRef(null);
  const [customBg, setCustomBg] = useState(initialScene?.image || null);
  const [draftBg, setDraftBg] = useState(initialScene?.background || BG_EFFECTS[0]);
  const [backgroundStatus, setBackgroundStatus] = useState(initialScene?.background?.id !== 'none' && initialScene?.background ? 'Preparing background…' : '');
  const [broadcastError, setBroadcastError] = useState('');
  const bgRequestRef = useRef(0);
  const bgFailureRef = useRef(false);
  const bgAppliedRef = useRef(false);
  const [activeMask, setActiveMask] = useState(initialScene?.mask || FACE_MASKS[0]);
  const maskEngineRef = useRef(null);
  const maskFrameRef = useRef(0);

  const categories = useMemo(() => [
    { id: 'all', label: 'All' },
    { id: 'beauty', label: 'Beauty' },
    { id: 'grade', label: 'Grade' },
    { id: 'creative', label: 'Creative' },
  ], []);

  useEffect(() => {
    onSceneChange?.({ filter: activeFilter, overlay: activeOverlay, background: activeBg, image: customBg, mask: activeMask, intensity });
  }, [onSceneChange, activeFilter, activeOverlay, activeBg, customBg, activeMask, intensity]);

  const filteredFilters = useMemo(() =>
    category === 'all' ? FILTERS : FILTERS.filter(f => f.category === category || f.id === 'none'),
    [category]
  );

  // Which backgrounds require MediaPipe person-segmentation (real replacement).
  const bgNeedsSegmentation = (bg) =>
    bg.id.startsWith('blur') || bg.id.startsWith('gradient') || bg.id === 'custom_image';

  const bgToSegConfig = useCallback((bg) => {
    if (bg.id.startsWith('blur')) return { type: 'blur', radius: bg.id === 'blur_strong' ? 24 : 10 };
    if (bg.id === 'gradient_purple') return { type: 'gradient', from: '#1e1b4b', to: '#4c1d95' };
    if (bg.id === 'gradient_gold') return { type: 'gradient', from: '#451a03', to: '#78350f' };
    if (bg.id === 'gradient_dark') return { type: 'color', color: '#000000' };
    if (bg.id === 'custom_image') return { type: 'image', image: customBg };
    return { type: 'none' };
  }, [customBg]);

  // Lazy-init the segmenter the first time a segmentation background is chosen.
  useEffect(() => {
    if (!bgNeedsSegmentation(activeBg)) return;
    if (!segmenterRef.current) {
      const seg = new BackgroundSegmenter();
      segmenterRef.current = seg;
      seg.init().catch(() => {
        if (segmenterRef.current !== seg) return;
        bgFailureRef.current = true;
        setBackgroundStatus('Background processing could not start. Try applying it again.');
      });
    }
  }, [activeBg]);

  // Lazy-init the face-mask engine the first time a mask is chosen.
  useEffect(() => {
    if (activeMask.id === 'none') return;
    if (!maskEngineRef.current) {
      const eng = new FaceMaskEngine();
      eng.init().then(() => { maskEngineRef.current = eng; }).catch(e => console.warn('[AR] mask init failed', e?.message));
    }
  }, [activeMask]);

  // Apply filter to canvas
  const applyFilterToCanvas = useCallback((filter, ctx, canvas) => {
    if (filter.apply && filter.id !== 'none' && intensity > 0) {
      try {
        const original = intensity < 100 ? unfilteredRef.current ??= document.createElement('canvas') : null;
        if (original) {
          original.width = canvas.width;
          original.height = canvas.height;
          original.getContext('2d').drawImage(canvas, 0, 0);
        }
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const processed = filter.apply(ctx, canvas, imageData);
        if (processed) ctx.putImageData(processed, 0, 0);
        if (original) {
          ctx.save();
          ctx.globalAlpha = 1 - intensity / 100;
          ctx.drawImage(original, 0, 0);
          ctx.restore();
        }
      } catch (e) {
        // Cross-origin or security error — fall back to CSS only
      }
    }
  }, [intensity]);

  // Main processing loop
  const processFrame = useCallback((time) => {
    if (broadcastStream && document.hidden) frameTimerRef.current = setTimeout(() => processFrame(performance.now()), 33);
    else animFrameRef.current = requestAnimationFrame(processFrame);
    const video = broadcastStream ? sourceVideoRef.current : videoRef?.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || time - lastFrameRef.current < 31) return;
    lastFrameRef.current = time;
    const scene = sceneRef.current ??= document.createElement('canvas');
    const W = video.videoWidth;
    const H = video.videoHeight;
    if (!W || !H) return;
    if (scene.width !== W) scene.width = W;
    if (scene.height !== H) scene.height = H;
    if (!outputRef.current) {
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
    }
    const ctx = scene.getContext('2d', { willReadFrequently: true });

    if (screenStream) {
      ctx.drawImage(video, 0, 0, W, H);
    } else {
      const seg = segmenterRef.current;
      const wantsSeg = bgNeedsSegmentation(activeBg);
      if (wantsSeg && seg && !bgFailureRef.current) {
        segFrameRef.current = (segFrameRef.current + 1) % 3;
        if (segFrameRef.current === 0) seg.send(video).catch(() => {
          if (segmenterRef.current !== seg) return;
          bgFailureRef.current = true;
          setBackgroundStatus('Could not process the background. Try applying it again.');
        });
      }
      const composited = wantsSeg && !bgFailureRef.current && seg?.composite(ctx, scene, video, bgToSegConfig(activeBg));
      if (!composited) {
        ctx.drawImage(video, 0, 0, W, H);
      } else if (!bgAppliedRef.current) {
        bgAppliedRef.current = true;
        setBackgroundStatus(current => current === 'Preparing background…' ? 'Background applied' : current);
      }
      applyFilterToCanvas(activeFilter, ctx, scene);

      // Face-tracked masks (crown, ears, glasses, etc.)
      const maskEng = maskEngineRef.current;
      if (activeMask.id !== 'none' && maskEng) {
        // Throttle face detection to every 2nd frame for mobile perf.
        maskFrameRef.current = (maskFrameRef.current + 1) % 2;
        if (maskFrameRef.current === 0) maskEng.send(video);
        if (maskEng.ready) {
          maskEng.draw(ctx, scene, activeMask.id);
        }
      }
    }

    // Draw particles (need 2d context for particles overlay)
    if (!screenStream && activeOverlay.id !== 'none' && activeOverlay.type === 'particle') {
      const maxParticles = AdaptiveQuality.getConfig().maxParticles || 80;
      // Spawn new particles
      if (Math.random() < 0.3) {
        particlesRef.current.push(new Particle(W, H, activeOverlay.id));
        if (particlesRef.current.length > maxParticles) particlesRef.current.shift();
      }

      // Update and draw
      particlesRef.current = particlesRef.current.filter(p => p.life > 0);
      particlesRef.current.forEach(p => {
        p.update();
        p.draw(ctx);
      });
    }
    if (!screenStream && activeOverlay.id === 'halo') {
      ctx.save();
      ctx.strokeStyle = '#ffe29a';
      ctx.lineWidth = Math.max(2, W * 0.008);
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(W / 2, H * 0.18, W * 0.15, H * 0.018, -0.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // ── Advanced AR: tracking + gesture effects + effect stack ──
    if (!screenStream && (handTrackingEnabled || faceTrackingEnabled)) {
      ARBridge.processFrame(video);
    }

    // Apply stacked advanced effects
    const stackLayers = EffectStack.getLayers();
    const stackParticles = EffectStack.getActiveParticles();
    if (!screenStream && (stackLayers.length > 0 || stackParticles.length > 0)) {
      const time = performance.now();
      const handPos = ARBridge.getHandPosition();
      
      // Apply filter stack
      EffectStack.applyToCanvas(ctx, W, H, time, handPos);
      
      // Advanced particle effects
      for (const pe of stackParticles) {
        if (!advancedParticlesRef.current[pe.type]) advancedParticlesRef.current[pe.type] = [];
        advancedParticlesRef.current[pe.type] = updateParticleSystem(
          advancedParticlesRef.current[pe.type], pe.type, W, H, 80
        );
        advancedParticlesRef.current[pe.type].forEach(p => p.draw(ctx));
      }
    }

    const output = canvas.getContext('2d');
    const scale = Math.min(canvas.width / W, canvas.height / H) * (screenStream ? 1 : zoom);
    output.fillStyle = '#0c0b0a';
    output.fillRect(0, 0, canvas.width, canvas.height);
    output.save();
    output.translate(canvas.width / 2, canvas.height / 2);
    if (mirrored && !screenStream) output.scale(-1, 1);
    const drawScene = () => output.drawImage(scene, -W * scale / 2, -H * scale / 2, W * scale, H * scale);
    if (!screenStream) output.filter = `brightness(${brightness})`;
    drawScene();
    if (!screenStream && activeFilter.css && intensity > 0) {
      output.globalAlpha = intensity / 100;
      output.filter = `${activeFilter.css} brightness(${brightness})`;
      drawScene();
    }
    output.restore();

    if (broadcastStream && !outputRef.current && onOutputRef.current) {
      try {
        const captured = canvas.captureStream(30);
        outputRef.current = captured;
        Promise.resolve(onOutputRef.current(captured)).then(attached => {
          if (attached === false) throw new Error('Track not attached');
        }).catch(() => {
          if (outputRef.current === captured) setBroadcastError('Video effects could not be sent. The original broadcast is unchanged.');
          captured.getTracks().forEach(track => track.stop());
        });
      } catch {
        outputRef.current = new MediaStream();
        setBroadcastError('This browser cannot send live video effects.');
      }
    }

    fpsCounterRef.current.frames++;
    const now = Date.now();
    if (now - fpsCounterRef.current.last > 1000) {
      setFps(fpsCounterRef.current.frames);
      fpsCounterRef.current = { frames: 0, last: now };
    }

  }, [videoRef, broadcastStream, screenStream, activeFilter, activeOverlay, activeBg, activeMask, applyFilterToCanvas, bgToSegConfig, handTrackingEnabled, faceTrackingEnabled, mirrored, brightness, zoom, intensity]);

  useEffect(() => { onOutputRef.current = onProcessedStream; }, [onProcessedStream]);

  useEffect(() => {
    const video = sourceVideoRef.current;
    if (!video || !broadcastStream) return;
    video.srcObject = screenStream || getCameraSource?.() || broadcastStream;
    video.play().catch(() => {});
    return () => { video.srcObject = null; };
  }, [broadcastStream, getCameraSource, screenStream]);

  useEffect(() => () => {
    outputRef.current?.getTracks().forEach(track => track.stop());
    outputRef.current = null;
    segmenterRef.current?.dispose();
    segmenterRef.current = null;
    bgRequestRef.current++;
    EffectBudget.clear();
  }, []);

  // Track whether advanced effects are active
  useEffect(() => {
    const unsub = EffectStack.onChange((state) => {
      setAdvancedActive(state.layers.length > 0 || state.particles.length > 0 || state.gestureEffects > 0);
    });
    return unsub;
  }, []);

  // Start/stop processing loop
  const hasAnyEffect = !!broadcastStream || activeFilter.id !== 'none' || activeOverlay.id !== 'none' || activeBg.id !== 'none' || activeMask.id !== 'none' || advancedActive || handTrackingEnabled || faceTrackingEnabled;
  
  useEffect(() => {
    if (!hasAnyEffect) {
      cancelAnimationFrame(animFrameRef.current);
      setIsProcessing(false);
      return;
    }

    setIsProcessing(true);
    const restart = () => {
      cancelAnimationFrame(animFrameRef.current);
      clearTimeout(frameTimerRef.current);
      if (broadcastStream && document.hidden) frameTimerRef.current = setTimeout(() => processFrame(performance.now()), 33);
      else animFrameRef.current = requestAnimationFrame(processFrame);
    };
    restart();
    document.addEventListener('visibilitychange', restart);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      clearTimeout(frameTimerRef.current);
      document.removeEventListener('visibilitychange', restart);
    };
  }, [processFrame, hasAnyEffect, broadcastStream]);

  // Cleanup tracking on unmount
  useEffect(() => {
    return () => { ARBridge.destroy(); EffectStack.clearAll(); };
  }, []);

  const applyBackground = async () => {
    const request = ++bgRequestRef.current;
    let image = null;
    if (draftBg.id === 'custom_image') {
      if (!draftBg.file) return;
      const url = URL.createObjectURL(draftBg.file);
      try {
        image = new Image();
        image.src = url;
        await image.decode();
      } catch {
        if (request === bgRequestRef.current) setBackgroundStatus('Could not open that image. Choose a PNG, JPEG, or WebP.');
        return;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (request !== bgRequestRef.current) return;
    if (bgFailureRef.current) {
      segmenterRef.current?.dispose();
      segmenterRef.current = null;
    }
    bgFailureRef.current = false;
    bgAppliedRef.current = false;
    setCustomBg(image);
    setActiveBg({ ...draftBg });
    setBackgroundStatus(draftBg.id === 'none' ? 'Original background restored' : 'Preparing background…');
  };

  const effectCanvas = isProcessing && !broadcastError && (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 h-full w-full ${previewCanvasTarget ? 'object-cover' : 'object-contain'}`}
      style={{ zIndex: 2, pointerEvents: 'none' }}
    />
  );

  return (
    <>
      {broadcastStream && <video ref={sourceVideoRef} muted playsInline aria-hidden="true" className="pointer-events-none absolute size-px opacity-0" />}
      {broadcastError && <p role="alert" className="absolute left-3 top-1/3 z-10 rounded-lg bg-stone-900 p-2 text-sm text-amber-200">{broadcastError}</p>}
      {previewCanvasTarget ? createPortal(effectCanvas, previewCanvasTarget) : previewCanvasTarget === undefined && effectCanvas}

      {toolTarget && createPortal(<div role="group" aria-label="Video tools" className="grid gap-0.5">
        <StreamToolButton icon={Sparkles} aria-expanded={showPanel}
          onClick={() => { if (showPanel) onPanelClose?.(); setShowPanel(!showPanel); setShowAdvancedPanel(false); }}
        >
          Effects
          {isProcessing && <span aria-label="Effects active" className="ml-auto size-1.5 rounded-full bg-amber-300" />}
        </StreamToolButton>
        <StreamToolButton icon={Layers} aria-expanded={showAdvancedPanel}
          onClick={() => { setShowAdvancedPanel(v => !v); setShowPanel(false); onPanelClose?.(); }}
        >
          Studio
          {advancedActive && <span aria-label="Studio effects active" className="ml-auto size-1.5 rounded-full bg-amber-300" />}
        </StreamToolButton>
        <StreamToolButton icon={Hand} aria-pressed={handTrackingEnabled}
          onClick={async () => {
            if (!handTrackingEnabled && !faceTrackingEnabled) {
              await ARBridge.enableHands();
              await ARBridge.enableFace();
              ARBridge.enableGestures();
              setHandTrackingEnabled(true);
              setFaceTrackingEnabled(true);
              setGesturesEnabled(true);
            } else {
              ARBridge.disableGestures();
              setHandTrackingEnabled(false);
              setFaceTrackingEnabled(false);
              setGesturesEnabled(false);
            }
          }}
        >
          Tracking
        </StreamToolButton>
      </div>, toolTarget)}

      {/* Gesture HUD */}
      <GestureHUD enabled={gesturesEnabled} />

      {/* AR Panel */}
      <AnimatePresence>
        {showPanel && (
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="absolute left-0 top-0 bottom-0 z-40 w-72 max-w-full bg-black/80 backdrop-blur-xl border-r border-white/10 flex flex-col overflow-hidden"
          >
            {/* Panel header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span className="text-white font-bold text-sm">Legion AR Studio</span>
              </div>
              <div className="flex items-center gap-2">
                {isProcessing && (
                  <span className="text-amber-400 text-[10px] font-mono">{fps}fps</span>
                )}
                <button aria-label="Close video effects" onClick={() => { setShowPanel(false); onPanelClose?.(); }}
                  className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-white/50">
                  ✕
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-white/10">
              {[
                { id: 'filters', label: 'Filters', emoji: '🎨' },
                { id: 'masks', label: 'Masks', emoji: '🎭' },
                { id: 'overlays', label: 'Overlays', emoji: '✨' },
                { id: 'background', label: 'Background', emoji: '🖼️' },
              ].map(tab => (
                <button key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 py-2.5 text-xs font-semibold transition-all ${
                    activeTab === tab.id
                      ? 'text-amber-400 border-b-2 border-amber-400 bg-amber-500/5'
                      : 'text-white/30'
                  }`}>
                  {tab.emoji} {tab.label}
                </button>
              ))}
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3">

              {/* FILTERS TAB */}
              {activeTab === 'filters' && (
                <>
                  {/* Category pills */}
                  <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-1">
                    {categories.map(cat => (
                      <button key={cat.id}
                        onClick={() => setCategory(cat.id)}
                        className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                          category === cat.id
                            ? 'bg-amber-500 border-amber-500 text-black'
                            : 'border-white/10 text-white/40'
                        }`}>
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {/* Filter grid */}
                  <div className="grid grid-cols-3 gap-2">
                    {filteredFilters.map(filter => (
                      <button key={filter.id}
                        type="button"
                        aria-pressed={activeFilter.id === filter.id}
                        onClick={() => {
                          // Deactivate old, activate new in budget
                          if (activeFilter.id !== 'none') EffectBudget.deactivate(activeFilter.id);
                          if (filter.id !== 'none' && !EffectBudget.activate(filter.id)) return; // over budget
                          setActiveFilter(filter);
                        }}
                        className={`relative aspect-square rounded-xl flex flex-col items-center justify-center gap-1 border transition-all ${
                          activeFilter.id === filter.id
                            ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                            : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                        }`}>
                        <span className="text-2xl">{filter.emoji}</span>
                        <span className="text-[9px] text-white/60 text-center leading-tight px-1">{filter.name}</span>
                        {activeFilter.id === filter.id && (
                          <div className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Intensity slider */}
                  {activeFilter.id !== 'none' && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-white/40 text-xs">Intensity</span>
                        <span className="text-amber-400 text-xs font-mono">{intensity}%</span>
                      </div>
                      <input type="range" aria-label="Filter intensity" min={0} max={100} value={intensity}
                        onChange={e => setIntensity(Number(e.target.value))}
                        className="w-full accent-amber-500" />
                    </div>
                  )}
                </>
              )}

              {/* OVERLAYS TAB */}
              {activeTab === 'masks' && (
                <>
                  <p className="text-white/20 text-xs mb-1">Face-tracked masks — they follow your face live</p>
                  <div className="grid grid-cols-3 gap-2">
                    {FACE_MASKS.map(mask => (
                      <button key={mask.id}
                        onClick={() => setActiveMask(mask)}
                        className={`py-3 rounded-xl flex flex-col items-center gap-1.5 border transition-all ${
                          activeMask.id === mask.id
                            ? 'border-amber-400 bg-amber-500/20'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}>
                        <span className="text-2xl">{mask.emoji}</span>
                        <span className="text-[9px] text-white/60">{mask.name}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'overlays' && (
                <div className="grid grid-cols-3 gap-2">
                  {AR_OVERLAYS.map(overlay => (
                    <button key={overlay.id}
                      onClick={() => {
                        if (activeOverlay.id !== 'none') EffectBudget.deactivate(activeOverlay.id);
                        if (overlay.id !== 'none' && !EffectBudget.activate(overlay.id)) return;
                        setActiveOverlay(overlay);
                        if (overlay.id !== 'none') particlesRef.current = [];
                      }}
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center gap-1 border transition-all ${
                        activeOverlay.id === overlay.id
                          ? 'border-amber-400 bg-amber-500/20'
                          : 'border-white/10 bg-white/[0.03]'
                      }`}>
                      <span className="text-2xl">{overlay.emoji}</span>
                      <span className="text-[9px] text-white/60">{overlay.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* BACKGROUND TAB */}
              {activeTab === 'background' && (
                <>
                  <p className="text-white/60 text-xs">Choose a background, then apply it behind you on camera.</p>
                  <div className="grid grid-cols-2 gap-2">
                    {BG_EFFECTS.map(bg => (
                      <button key={bg.id}
                        onClick={() => {
                          setDraftBg(bg);
                        }}
                        aria-pressed={draftBg.id === bg.id}
                        className={`py-3 rounded-xl flex flex-col items-center gap-1.5 border transition-all ${
                          draftBg.id === bg.id
                            ? 'border-amber-400 bg-amber-500/20'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}>
                        <span className="text-xl">{bg.emoji}</span>
                        <span className="text-[10px] text-white/60">{bg.name}</span>
                      </button>
                    ))}
                  </div>
                  {draftBg.id === 'custom_image' && (
                    <input aria-label="Background image" type="file" accept="image/png,image/jpeg,image/webp"
                      className="block w-full text-xs text-white/70" onChange={event => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
                          setBackgroundStatus('Choose a PNG, JPEG, or WebP under 10 MB.');
                          return;
                        }
                        setDraftBg(current => ({ ...current, file }));
                        setBackgroundStatus('');
                      }} />
                  )}
                  <button type="button" onClick={applyBackground} disabled={draftBg.id === 'custom_image' && !draftBg.file}
                    className="w-full rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-stone-950 disabled:opacity-50">
                    Apply background
                  </button>
                  <p role="status" className="text-xs text-white/70">{backgroundStatus}</p>
                </>
              )}
            </div>

            {/* Reset button */}
            <div className="p-3 border-t border-white/10">
              <button
                onClick={() => {
                  setActiveFilter(FILTERS[0]);
                  setActiveOverlay(AR_OVERLAYS[0]);
                  setActiveMask(FACE_MASKS[0]);
                  setActiveBg(BG_EFFECTS[0]);
                  setDraftBg(BG_EFFECTS[0]);
                  setCustomBg(null);
                  bgRequestRef.current++;
                  setBackgroundStatus('');
                  setIntensity(100);
                  particlesRef.current = [];
                }}
                className="w-full py-2 rounded-xl bg-white/5 border border-white/10 text-white/40 text-xs hover:text-white hover:bg-white/10 transition-all"
              >
                Reset All Effects
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Advanced Effects Studio Panel */}
      <AnimatePresence>
        {showAdvancedPanel && (
          <FilterMenuPanel onClose={() => setShowAdvancedPanel(false)} />
        )}
      </AnimatePresence>
    </>
  );
}
