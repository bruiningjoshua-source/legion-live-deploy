import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { motion } from 'framer-motion';
import { ScreenShare, X, Radio, Monitor, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function ScreenShareSetupModal({ onClose, gameTitle }) {
  const [screenStream, setScreenStream] = useState(null);
  const [error, setError] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const videoRef = useRef(null);
  const capture = useRef(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      capture.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = screenStream;
  }, [screenStream]);

  const startScreenShare = async () => {
    setError(null);
    setRequesting(true);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      capture.current = stream;
      setScreenStream(stream);
      // Listen for user stopping share via browser UI
      stream.getVideoTracks()[0].onended = () => {
        if (capture.current !== stream || !mounted.current) return;
        capture.current = null;
        stream.getTracks().forEach(track => track.stop());
        setScreenStream(null);
        toast.info('Screen share ended');
      };
    } catch (e) {
      if (mounted.current) setError('Screen share was cancelled or not supported on this device.');
    } finally {
      if (mounted.current) setRequesting(false);
    }
  };

  const handleClose = () => {
    mounted.current = false;
    capture.current?.getTracks().forEach(track => track.stop());
    onClose();
  };

  const goLiveUrl = gameTitle
    ? createPageUrl('GoLive') + `?gameTitle=${encodeURIComponent(gameTitle)}&screenShare=true`
    : createPageUrl('GoLive') + '?screenShare=true';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={handleClose}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-[#111114] border border-white/10 rounded-2xl w-full max-w-lg overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <ScreenShare className="w-5 h-5 text-green-400" />
            <h2 className="text-white font-bold text-base">Screen Share Setup</h2>
          </div>
          <button type="button" onClick={handleClose} aria-label="Close screen share setup" className="text-white/40 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preview */}
        <div className="p-4">
          {error ? (
            <div className="flex flex-col items-center justify-center py-12 gap-4">
              <AlertCircle className="w-12 h-12 text-red-400/50" />
              <p className="text-white/50 text-sm text-center">{error}</p>
              <button
                onClick={startScreenShare}
                className="bg-green-500/20 border border-green-500/30 text-green-400 font-semibold text-sm px-4 py-2 rounded-xl"
              >
                Try Again
              </button>
            </div>
          ) : screenStream ? (
            <>
              <div className="relative rounded-xl overflow-hidden bg-black border border-white/[0.08] mb-4">
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full aspect-video object-contain"
                />
                <div className="absolute top-2 left-2 flex items-center gap-1 bg-green-500/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                  <Monitor className="w-3 h-3" /> PRIVATE PREVIEW
                </div>
              </div>

              {gameTitle && (
                <p className="text-white/40 text-xs text-center mb-3">
                  Game: <span className="text-amber-400 font-semibold">{gameTitle}</span>
                </p>
              )}

            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <button type="button" onClick={startScreenShare} disabled={requesting}
                className="rounded-xl border border-green-500/30 bg-green-500/20 px-4 py-2 text-sm font-semibold text-green-300 disabled:opacity-50">
                {requesting ? 'Waiting for screen selection…' : 'Preview screen share'}
              </button>
            </div>
          )}
          <p className="mb-3 text-center text-xs text-white/60">
            The preview is private and stops when you leave. To share on a compatible desktop browser, go live and choose Tools → Share screen. You can also set up OBS in the studio.
          </p>
          <Link to={goLiveUrl} className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-3 text-sm font-bold text-white">
            <Radio className="size-4" /> Open stream studio
          </Link>
        </div>
      </motion.div>
    </motion.div>
  );
}
