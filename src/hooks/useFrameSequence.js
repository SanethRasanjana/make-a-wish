import { useEffect, useRef, useState } from 'react';

function getFrameUrl(basePath, indexOneBased, ext) {
  const padded = String(indexOneBased).padStart(3, '0');
  return `${basePath}/frame_${padded}.${ext}`;
}

/**
 * Lightweight reverse-scrub frame preloader:
 * 1) Loads Frame 1 immediately so the landing frame paints with zero flash
 * 2) Waits briefly so the 4 hardware MP4 videos get 100% network priority first
 * 3) Quietly loads the 160 reverse-scrub frames in reverse order (end -> start) with low concurrency
 */
export function useFrameSequence({
  basePath,
  frameCount = 160,
  ext = 'jpg',
}) {
  const framesRef = useRef(new Array(frameCount).fill(null));
  const [firstFrameReady, setFirstFrameReady] = useState(false);
  const [loadedCount, setLoadedCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let delayTimer = null;
    framesRef.current = new Array(frameCount).fill(null);
    setFirstFrameReady(false);
    setLoadedCount(0);

    const loadOne = (idxZero) =>
      new Promise((resolve) => {
        if (idxZero < 0 || idxZero >= frameCount) {
          resolve();
          return;
        }
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (!cancelled) {
            framesRef.current[idxZero] = img;
            if (idxZero === 0) setFirstFrameReady(true);
            setLoadedCount((c) => c + 1);
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = getFrameUrl(basePath, idxZero + 1, ext);
      });

    const run = async () => {
      // Load Frame 1 immediately for instant landing paint
      await loadOne(0);

      // Give MP4 streams clean initial bandwidth priority, then preload reverse frames gently
      await new Promise((r) => {
        delayTimer = setTimeout(r, 2200);
      });
      if (cancelled) return;

      // Load reverse frames from end (04.mp4 end) back to start (01.mp4 start)
      const queue = [];
      for (let i = frameCount - 1; i >= 1; i--) {
        queue.push(i);
      }

      const workers = Array.from({ length: 3 }, async () => {
        while (queue.length > 0 && !cancelled) {
          const next = queue.shift();
          if (next !== undefined) {
            await loadOne(next);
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
    loadedCount,
    allReady: loadedCount >= frameCount,
  };
}
