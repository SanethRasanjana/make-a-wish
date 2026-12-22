import { useEffect, useState } from 'react';

const warmedUrls = new Set();

async function warmUrlToDiskCache(url, signal) {
  if (!url || warmedUrls.has(url)) return true;
  try {
    const res = await fetch(url, {
      cache: 'force-cache',
      credentials: 'same-origin',
      signal,
    });
    if (!res.ok) return false;
    // Drain stream without retaining large binary blobs in JS heap RAM -> warms HTTP disk cache cleanly!
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      while (true) {
        const { done } = await reader.read();
        if (done) break;
      }
    } else {
      await res.arrayBuffer();
    }
    warmedUrls.add(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hybrid Smart Sequential Preloader:
 * 1) Runs silently 1-file-at-a-time (zero GPU/FPS drop, zero RAM spike on low-end devices)
 *    during the Lock Countdown Page & Loading Page to warm Cloudflare-cached media onto disk.
 * 2) Prioritizes the lightweight Essential Opening Pack (~7.5 MB: loading video, Frame 1,
 *    storytelling audios, 01.mp4 & 02.mp4) and exposes `essentialReady` for the LoadingScreen gate.
 * 3) Continues warming remaining story & gift videos gently in sequence with small idle breathers
 *    so slow/unstable networks never stutter mid-story.
 */
export function useSmartPreloader({
  essentialUrls = [],
  backgroundUrls = [],
  enabled = true,
}) {
  const [essentialReady, setEssentialReady] = useState(false);

  const essentialKey = essentialUrls.filter(Boolean).join('|');
  const backgroundKey = backgroundUrls.filter(Boolean).join('|');

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    let cancelled = false;
    let breathTimer = null;

    // Hard safety cap so even an offline/stalled mobile connection never blocks LoadingScreen forever
    const safetyTimer = setTimeout(() => {
      if (!cancelled) setEssentialReady(true);
    }, 18000);

    const run = async () => {
      const essentials = essentialKey ? essentialKey.split('|') : [];
      const bgList = backgroundKey ? backgroundKey.split('|') : [];

      // Phase 1: Warm essential opening pack sequentially (1 file at a time)
      for (const url of essentials) {
        if (cancelled) return;
        await warmUrlToDiskCache(url, controller.signal);
      }
      if (!cancelled) {
        clearTimeout(safetyTimer);
        setEssentialReady(true);
      }

      // Phase 2: Quietly warm remaining story & gift videos (03..10, 10A, 10C) one by one with idle breathers
      for (const url of bgList) {
        if (cancelled) return;
        await new Promise((r) => {
          breathTimer = setTimeout(r, 140);
        });
        if (cancelled) return;
        await warmUrlToDiskCache(url, controller.signal);
      }
    };

    run();

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
      if (breathTimer) clearTimeout(breathTimer);
      controller.abort();
    };
  }, [enabled, essentialKey, backgroundKey]);

  return { essentialReady };
}
