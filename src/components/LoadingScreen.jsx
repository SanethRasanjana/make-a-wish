import React, { useCallback, useEffect, useRef, useState } from 'react';

function drawVideoCover(ctx, video, canvasW, canvasH) {
  if (!video || video.readyState < 2) return false;
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (!vw || !vh) return false;

  const scale = Math.max(canvasW / vw, canvasH / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const offX = (canvasW - drawW) / 2;
  const offY = (canvasH - drawH) / 2;

  ctx.drawImage(video, offX, offY, drawW, drawH);
  return true;
}

/**
 * High-FPS Hardware-Decoded Video Loading Screen (loading-page.mp4)
 * - Uses requestVideoFrameCallback (with deduplicated rAF fallback) + cached opaque sRGB
 *   canvas context so every decoded GPU frame paints once with ZERO redundant blits.
 * - Pre-buffers silently while hidden (prewarm=true) so unlock -> loading starts at 0ms.
 * - Executes a silky 1350ms 120Hz pure-GPU Frost Portal Iris Bloom transition directly
 *   into the 01.mp4 crescent-moon landing page (zero blur filters, zero decoder spikes).
 */
export default function LoadingScreen({
  videoSrc = '/video/loading-page.mp4',
  isVisible,
  prewarm = false,
  readyToFinish = true,
  onExiting,
  onComplete,
}) {
  const [exiting, setExiting] = useState(false);
  const [mounted, setMounted] = useState(isVisible || prewarm);
  const [videoDone, setVideoDone] = useState(false);

  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const videoRef = useRef(null);
  const lastBlitTimeRef = useRef(-1);
  const triggeredExitRef = useRef(false);
  const videoDoneRef = useRef(false);
  const readyToFinishRef = useRef(readyToFinish);
  const onExitingRef = useRef(onExiting);
  const onCompleteRef = useRef(onComplete);
  readyToFinishRef.current = readyToFinish;
  onExitingRef.current = onExiting;
  onCompleteRef.current = onComplete;

  const markVideoDone = useCallback(() => {
    if (videoDoneRef.current) return;
    videoDoneRef.current = true;
    setVideoDone(true);
  }, []);

  // On slow networks where essential opening pack isn't ready yet when loading-page.mp4 ends,
  // loop loading-page.mp4 seamlessly instead of freezing or entering an unbuffered 01.mp4!
  const handleVideoEnded = useCallback(() => {
    if (!readyToFinishRef.current && videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {});
      return;
    }
    markVideoDone();
  }, [markVideoDone]);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      ctxRef.current = canvas.getContext('2d', { alpha: false });
      lastBlitTimeRef.current = -1;
    } else if (!ctxRef.current) {
      ctxRef.current = canvas.getContext('2d', { alpha: false });
    }
  }, []);

  useEffect(() => {
    if (isVisible || prewarm) {
      setMounted(true);
    }
  }, [isVisible, prewarm]);

  // Start playback smoothly the exact instant isVisible becomes true
  useEffect(() => {
    if (!isVisible) return;

    triggeredExitRef.current = false;
    videoDoneRef.current = false;
    lastBlitTimeRef.current = -1;
    setMounted(true);
    setExiting(false);
    setVideoDone(false);

    const startPlayback = () => {
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = 0;
      vid.muted = true;
      vid.play().catch(() => {});
    };
    startPlayback();
    const rafStart = requestAnimationFrame(startPlayback);

    const stallCheck = setTimeout(() => {
      const v = videoRef.current;
      if (!v || v.paused || v.currentTime < 0.05) {
        markVideoDone();
      }
    }, 3000);

    const maxTimer = setTimeout(() => {
      markVideoDone();
    }, 24000);

    return () => {
      cancelAnimationFrame(rafStart);
      clearTimeout(stallCheck);
      clearTimeout(maxTimer);
    };
  }, [isVisible, markVideoDone]);

  // Zero-dropped-frame blit loop using requestVideoFrameCallback + deduplicated rAF fallback
  useEffect(() => {
    if (!mounted || !isVisible) return;
    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);

    const vid = videoRef.current;
    let rafId = 0;
    let vfcId = 0;
    let cancelled = false;

    const blitIfFresh = (force = false) => {
      const canvas = canvasRef.current;
      const v = videoRef.current;
      if (!canvas || !v || v.readyState < 2) return;

      const curT = v.currentTime;
      if (force || curT !== lastBlitTimeRef.current) {
        const ctx = ctxRef.current || canvas.getContext('2d', { alpha: false });
        if (ctx) {
          ctxRef.current = ctx;
          if (drawVideoCover(ctx, v, canvas.width, canvas.height)) {
            lastBlitTimeRef.current = curT;
          }
        }
      }

      // Start the silky 1400ms moonlight cross-dissolve 1.35s before loading-page.mp4 ends
      // ONLY once essential opening assets are ready (otherwise seamlessly loop until cached!)
      if (
        !videoDoneRef.current &&
        readyToFinishRef.current &&
        Number.isFinite(v.duration) &&
        v.duration > 1.8 &&
        v.duration - curT <= 1.35
      ) {
        markVideoDone();
      }
    };

    const hasVfc = vid && typeof vid.requestVideoFrameCallback === 'function';
    if (hasVfc) {
      const onFrame = () => {
        if (cancelled) return;
        blitIfFresh(true);
        vfcId = vid.requestVideoFrameCallback(onFrame);
      };
      blitIfFresh(true);
      vfcId = vid.requestVideoFrameCallback(onFrame);
    } else {
      const tick = () => {
        if (cancelled) return;
        blitIfFresh(false);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (hasVfc && vfcId && typeof vid.cancelVideoFrameCallback === 'function') {
        vid.cancelVideoFrameCallback(vfcId);
      }
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncCanvasSize);
    };
  }, [mounted, isVisible, syncCanvasSize, markVideoDone]);

  // Trigger silky 1350ms pure-GPU Frost Portal Iris Bloom directly into 01.mp4 Frame 1
  useEffect(() => {
    if (!isVisible || !videoDone || !readyToFinish || triggeredExitRef.current) {
      return;
    }

    triggeredExitRef.current = true;
    setExiting(true);
    onExitingRef.current?.();

    const finishTimer = setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setMounted(false);
      onCompleteRef.current?.();
    }, 1450);

    return () => clearTimeout(finishTimer);
  }, [isVisible, videoDone, readyToFinish]);

  if (!mounted) return null;

  return (
    <div
      ref={containerRef}
      role="status"
      aria-live="polite"
      aria-label="Loading"
      className={`absolute inset-0 z-50 select-none overflow-hidden ${
        !isVisible ? 'opacity-0 pointer-events-none' : ''
      } ${exiting ? 'pointer-events-none' : ''}`}
    >
      {/* Loading Video Layer — warps smoothly outward as portal opens (pure GPU transform + opacity) */}
      <div
        className={`absolute inset-0 bg-[#000000] ${
          exiting ? 'animate-loading-warp-exit' : 'opacity-100'
        }`}
      >
        <video
          ref={videoRef}
          src={videoSrc}
          muted
          playsInline
          webkit-playsinline="true"
          preload="auto"
          onEnded={handleVideoEnded}
          onError={markVideoDone}
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 z-10 h-full w-full block bg-black"
        />
      </div>

      {/* Whisper-Soft Moonlight Mist Veil bridging the blue snowflake glow into the crescent moon */}
      {exiting && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden"
        >
          <div
            style={{
              background:
                'radial-gradient(circle, rgba(165, 224, 255, 0.55) 0%, rgba(56, 189, 248, 0.22) 42%, rgba(0, 0, 0, 0) 74%)',
            }}
            className="animate-moonlight-mist absolute h-[320px] w-[320px] rounded-full mix-blend-screen"
          />
        </div>
      )}
    </div>
  );
}
