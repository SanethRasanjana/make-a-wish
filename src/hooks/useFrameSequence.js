import { useEffect, useRef, useState } from 'react';

function getFrameUrl(basePath, indexOneBased, ext) {
  const padded = String(indexOneBased).padStart(3, '0');
  return `${basePath}/frame_${padded}.${ext}`;
}

function getAdaptiveFrameSettings() {
  try {
    const conn =
      navigator.connection ||
      navigator.mozConnection ||
      navigator.webkitConnection;
    const eff = conn?.effectiveType || '';
    const saveData = Boolean(conn?.saveData);
    const slowNet = saveData || eff === 'slow-2g' || eff === '2g' || eff === '3g';
    const lowMem =
      typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
    if (slowNet || lowMem) {
      return { concurrency: 1, breatherMs: 45, initialDelayMs: 3200 };
    }
  } catch {
    // Fallback to balanced defaults
  }
  return { concurrency: 2, breatherMs: 14, initialDelayMs: 2200 };
}

/**
 * Zero-Rerender Reverse-Scrub Frame Preloader:
 * 1) Loads Frame 1 immediately so the landing frame paints with zero flash.
 * 2) Never calls setState per frame (eliminates 252 unnecessary React re-renders during playback!).
 * 3) Gives live MP4 streams clean initial bandwidth priority, then adapts concurrency & breathers
 *    to the user's network speed & device RAM so low-end phones stay silky smooth.
 */
export function useFrameSequence({
  basePath,
  frameCount = 252,
  ext = 'jpg',
}) {
  const framesRef = useRef(new Array(Math.max(0, frameCount)).fill(null));
  const loadedCountRef = useRef(0);
  const [firstFrameReady, setFirstFrameReady] = useState(false);

  useEffect(() => {
    if (!frameCount || frameCount <= 0) {
      framesRef.current = [];
      loadedCountRef.current = 0;
      setFirstFrameReady(false);
      return;
    }

    let cancelled = false;
    let delayTimer = null;
    framesRef.current = new Array(frameCount).fill(null);
    loadedCountRef.current = 0;
    setFirstFrameReady(false);

    const { concurrency, breatherMs, initialDelayMs } =
      getAdaptiveFrameSettings();

    const loadOne = (idxZero) =>
      new Promise((resolve) => {
        if (idxZero < 0 || idxZero >= frameCount || cancelled) {
          resolve();
          return;
        }
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (!cancelled) {
            framesRef.current[idxZero] = img;
            loadedCountRef.current += 1;
            if (idxZero === 0) setFirstFrameReady(true);
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = getFrameUrl(basePath, idxZero + 1, ext);
      });

    const run = async () => {
      // Load Frame 1 immediately for instant landing paint
      await loadOne(0);
      if (cancelled || frameCount <= 1) return;

      // Give MP4 streams clean initial bandwidth priority, then preload reverse frames gently
      await new Promise((r) => {
        delayTimer = setTimeout(r, initialDelayMs);
      });
      if (cancelled) return;

      // Load reverse frames from end back to start so reverse-scrubbing from the finale is instant
      const queue = [];
      for (let i = frameCount - 1; i >= 1; i--) {
        queue.push(i);
      }

      const workers = Array.from({ length: concurrency }, async () => {
        while (queue.length > 0 && !cancelled) {
          const next = queue.shift();
          if (next !== undefined) {
            await loadOne(next);
            if (breatherMs > 0 && !cancelled) {
              await new Promise((r) => setTimeout(r, breatherMs));
            }
          }
        }
      });

      await Promise.all(workers);
    };

    run();

    return () => {
      cancelled = true;
      if (delayTimer) clearTimeout(delayTimer);
    };
  }, [basePath, frameCount, ext]);

  return {
    framesRef,
    firstFrameReady,
  };
}
