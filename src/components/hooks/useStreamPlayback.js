import { useCallback, useEffect, useState } from 'react';

export default function useStreamPlayback(element, stream, mutedPreview = false) {
  const [needsGesture, setNeedsGesture] = useState(false);

  useEffect(() => {
    setNeedsGesture(false);
    if (!element || !stream) return;
    let active = true;
    element.muted = mutedPreview;
    element.srcObject = stream;
    element.play().catch(() => {
      if (!active) return;
      setNeedsGesture(true);
      if (!mutedPreview && stream.getVideoTracks().length) {
        element.muted = true;
        element.play().catch(() => {});
      }
    });
    return () => {
      active = false;
      element.srcObject = null;
    };
  }, [element, stream, mutedPreview]);

  const resume = useCallback(async () => {
    if (!element || !stream || element.srcObject !== stream) return false;
    element.muted = mutedPreview;
    try {
      await element.play();
      if (element.srcObject === stream) setNeedsGesture(false);
      return true;
    } catch {
      if (element.srcObject === stream) {
        setNeedsGesture(true);
        if (!mutedPreview && stream.getVideoTracks().length) {
          element.muted = true;
          element.play().catch(() => {});
        }
      }
      return false;
    }
  }, [element, stream, mutedPreview]);

  return { needsGesture, resume };
}
