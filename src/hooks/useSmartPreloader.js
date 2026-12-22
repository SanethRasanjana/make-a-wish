import { useEffect, useState } from 'react';

const warmedUrls = new Set();

function getNetworkProfile() {
  try {
    const conn =
      navigator.connection ||
      navigator.mozConnection ||
      navigator.webkitConnection;
    const eff = conn?.effectiveType || '';
    const saveData = Boolean(conn?.saveData);
    const isSlow = saveData || eff === 'slow-2g' || eff === '2g' || eff === '3g';
    return {
      isSlow,
      breatherMs: isSlow ? 240 : 120,
      safetyCapMs: isSlow ? 20000 : 16000,
    };
  } catch {
    return { isSlow: false, breatherMs: 120, safetyCapMs: 16000 };
  }
}

async function drainToDiskCache(url, signal) {
  const res = await fetch(url, {
    cache: 'force-cache',
    credentials: 'same-origin',
    signal,
  });
  if (!res.ok) return false;
  // Drain stream chunk-by-chunk without keeping large binary blobs in JS heap RAM
  // -> warms Cloudflare-cached HTTP disk cache with ~0 MB RAM overhead on low-end phones!
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }
  } else {
    await res.arrayBuffer();
  }
  return true;
}

async function warmUrlToDiskCache(url, signal) {
  if (!url || warmedUrls.has(url)) return true;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) return false;
    try {
      const ok = await drainToDiskCache(url, signal);
      if (ok) {
        warmedUrls.add(url);
        return true;
      }
    } catch {
      if (signal?.aborted) return false;
    }
    // Brief pause before a single retry on flaky mobile connections
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  return false;
}

/**
 * 4-Part Hybrid Smart Sequential Preloader:
 * 1) Runs silently 1-file-at-a-time (zero GPU/FPS drop, zero RAM spike on low-end phones)
 *    during the Lock Countdown Page & Loading Page to warm Cloudflare-cached media onto disk.
 * 2) Prioritizes the Essential Opening Pack (loading video, Frame 1, storytelling audios,
 *    01.mp4 & 02.mp4) and exposes `essentialReady` for the smart LoadingScreen gate.
 * 3) Continues warming remaining story videos, mini-game artwork & gift clips sequentially
 *    with network-adaptive idle breathers and single retry for unstable mobile networks.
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
    const { breatherMs, safetyCapMs } = getNetworkProfile();

    // Hard safety cap so even an offline/stalled mobile connection never blocks LoadingScreen forever
    const safetyTimer = setTimeout(() => {
      if (!cancelled) setEssentialReady(true);
    }, safetyCapMs);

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

      // Phase 2: Quietly warm remaining story clips, mini-game assets & gift branches one-by-one
      for (const url of bgList) {
        if (cancelled) return;
        await new Promise((r) => {
          breathTimer = setTimeout(r, breatherMs);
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
