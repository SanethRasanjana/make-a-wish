import React, { useCallback, useEffect, useRef, useState } from 'react';
import CountdownSurpriseCard from './CountdownSurpriseCard';
import GreenGiftGameCard from './GreenGiftGameCard';
import RedGiftVideoCard from './RedGiftVideoCard';
import { SURPRISE_CONFIG } from '../config/surpriseConfig';

function drawSourceCover(ctx, source, canvasWidth, canvasHeight, alpha = 1, clear = true) {
  if (!source) return false;
  const srcW = source.videoWidth || source.naturalWidth || 0;
  const srcH = source.videoHeight || source.naturalHeight || 0;
  if (!srcW || !srcH) return false;

  const scale = Math.max(canvasWidth / srcW, canvasHeight / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = (canvasWidth - drawW) / 2;
  const offsetY = (canvasHeight - drawH) / 2;

  if (clear) {
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
  ctx.restore();
  return true;
}

function resolveNearestFrame(frames, idx) {
  if (frames[idx]) return frames[idx];
  for (let offset = 1; offset < frames.length; offset++) {
    if (idx - offset >= 0 && frames[idx - offset]) return frames[idx - offset];
    if (idx + offset < frames.length && frames[idx + offset]) {
      return frames[idx + offset];
    }
  }
  return null;
}

const MERGE_OVERLAP_SEC = 0.4;
const DISSOLVE_MS = 400;

/**
 * Zero-Lag Hardware-Decoded Multi-Video Stage (01 -> 02 -> 03 -> 04 -> 05)
 * - Decodes all original MP4 clips natively via GPU hardware decoder and composites live frames
 *   onto a single opaque 60/120Hz sRGB <canvas> (zero frame drops, zero mobile highlight filters).
 * - Smooth 400ms live alpha-dissolve merges between every clip; never stops until final clip ends.
 * - Preserves independent per-video volume levels and 01-audio (50%) -> 3s -> 02-audio (60%).
 * - At the final video's end frame, unlocks silky 120Hz full reverse scrolling back to 01.mp4 start.
 */
export default function VideoSurpriseStage({
  videos = [],
  whiteGiftVideoSrc,
  redGiftVideoSrc,
  greenGiftVideoSrc,
  bgAudioSrc,
  bgAudioVolume = 0.5,
  bgAudio2Src,
  bgAudio2DelayMs = 3000,
  bgAudio2Volume = 0.6,
  framesRef,
  frameCount = 252,
  firstFrameReady,
  scrollMode = 'autoPlayThenReverse',
}) {
  const clipCount = videos.length;
  const hasLoopFinale = clipCount > 0 && Boolean(videos[clipCount - 1]?.loop);
  // Linear story clips (01..09) covered by the reverse-scrub timeline; final clip (10) loops with back-to-09 button
  const linearClipCount = hasLoopFinale ? clipCount - 1 : clipCount;

  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const canvasCtxRef = useRef(null);
  const videoRefs = useRef([]);
  const branchVideoRefs = useRef({ white: null, green: null });
  const activeBranchKeyRef = useRef(null);
  const bgAudioRef = useRef(null);
  const bgAudio2Ref = useRef(null);

  const audioCtxRef = useRef(null);
  const mediaGainNodesRef = useRef(new WeakMap());
  const bgAudio2TimerRef = useRef(null);
  const bgAudio2TriggeredRef = useRef(false);
  const loopPauseTimerRef = useRef(null);

  // Phase: 'ready' | 'autoplaying' | 'looping' | 'branchPlaying' | 'branchEnded' | 'ended' | 'scrubbing'
  const phaseRef = useRef(
    scrollMode === 'pureScrollScrub' ? 'scrubbing' : 'ready'
  );
  const [inLoopFinale, setInLoopFinale] = useState(false);
  const [branchEnded, setBranchEnded] = useState(false);
  const [greenCountdownVisible, setGreenCountdownVisible] = useState(false);
  const [greenGameActive, setGreenGameActive] = useState(false);
  const [redGiftActive, setRedGiftActive] = useState(false);
  // Rolling Look-Ahead Buffer Window: keeps ONLY [preloadMinIdx .. preloadMaxIdx] at preload="auto"
  // so low-end mobile devices never exhaust hardware video decoders while next 2 clips stay 20s+ ahead!
  const [preloadMinIdx, setPreloadMinIdx] = useState(0);
  const [preloadMaxIdx, setPreloadMaxIdx] = useState(2);
  const [whiteBoxStyle, setWhiteBoxStyle] = useState(null);
  const [redBoxStyle, setRedBoxStyle] = useState(null);
  const [greenBoxStyle, setGreenBoxStyle] = useState(null);
  const greenCountdownShownRef = useRef(false);

  // Quietly preload lightweight card/unwrap overlay images so gift transitions have zero flash
  useEffect(() => {
    const urls = [];
    if (greenGiftVideoSrc) {
      urls.push(
        SURPRISE_CONFIG.video10CCountdownBgSrc,
        SURPRISE_CONFIG.video10CGiftBgSrc,
        SURPRISE_CONFIG.video10CGiftSrc,
        SURPRISE_CONFIG.video10CHatBgSrc,
        SURPRISE_CONFIG.video10CHatSrc,
        SURPRISE_CONFIG.video10CGreenLidSrc,
        SURPRISE_CONFIG.video10CGreenBaseSrc,
        SURPRISE_CONFIG.gameCardBaseSrc,
        SURPRISE_CONFIG.gameTileFrontSrc
      );
    }
    if (redGiftVideoSrc) {
      urls.push(
        SURPRISE_CONFIG.video10BPosterSrc,
        SURPRISE_CONFIG.video10BRedLidSrc,
        SURPRISE_CONFIG.video10BRedBaseSrc
      );
    }
    urls.forEach((src) => {
      if (!src) return;
      const img = new Image();
      img.src = src;
    });
  }, [greenGiftVideoSrc, redGiftVideoSrc]);

  // 0-based active clip index during forward autoplay (0..clipCount-1)
  const activeClipIdxRef = useRef(0);
  const triggeredClipsRef = useRef(new Set());
  const pendingMergeIdxRef = useRef(-1);
  const blendStartRef = useRef(0);
  const blendDurationRef = useRef(DISSOLVE_MS);
  const blendFromIdxRef = useRef(-1);

  // Normalized 0..1 progress for 120Hz spring-interpolated reverse/forward scrub
  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const lastDrawnScrubFrameRef = useRef(-1);

  const touchStartYRef = useRef(0);
  const touchStartXRef = useRef(0);
  const touchMovedRef = useRef(false);
  const lastTouchYRef = useRef(0);
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });
  const lastTouchDoubleTapAtRef = useRef(0);
  const pendingAudioUnlockRef = useRef(false);
  const resetToReadyTimerRef = useRef(null);

  const getCanvasCtx = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    if (!canvasCtxRef.current || canvasCtxRef.current.canvas !== canvas) {
      canvasCtxRef.current = canvas.getContext('2d', { alpha: false });
    }
    return canvasCtxRef.current;
  }, []);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    // Preserve full 2x Retina sharpness on modern phones while easing GPU fill-rate on low-RAM/low-core devices
    const isLowEnd =
      (typeof navigator !== 'undefined' &&
        typeof navigator.deviceMemory === 'number' &&
        navigator.deviceMemory <= 3) ||
      (typeof navigator !== 'undefined' &&
        typeof navigator.hardwareConcurrency === 'number' &&
        navigator.hardwareConcurrency <= 4);
    const maxDpr = isLowEnd ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const rect = container.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      lastDrawnScrubFrameRef.current = -1;
    }

    // Compute exact object-cover hitboxes over the White (left) & Green (right) Gift Boxes in 10.mp4 (720x1280)
    const vw = 720;
    const vh = 1280;
    const scale = Math.max(rect.width / vw, rect.height / vh);
    const drawW = vw * scale;
    const drawH = vh * scale;
    const offX = (rect.width - drawW) / 2;
    const offY = (rect.height - drawH) / 2;

    const makeBoxStyle = (x0, x1, y0, y1) => {
      const left = Math.max(0, offX + x0 * drawW);
      const right = Math.min(rect.width, offX + x1 * drawW);
      const top = Math.max(0, offY + y0 * drawH);
      const bottom = Math.min(rect.height, offY + y1 * drawH);
      return {
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        width: `${Math.max(44, Math.round(right - left))}px`,
        height: `${Math.max(44, Math.round(bottom - top))}px`,
      };
    };

    setWhiteBoxStyle(makeBoxStyle(0.083, 0.399, 0.562, 0.759));
    setRedBoxStyle(makeBoxStyle(0.402, 0.642, 0.562, 0.759));
    setGreenBoxStyle(makeBoxStyle(0.645, 0.935, 0.562, 0.759));
  }, []);

  const renderScrubFrameIndex = useCallback(
    (frameIdx, force = false) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const clampedIdx = Math.min(frameCount - 1, Math.max(0, frameIdx));
      if (!force && clampedIdx === lastDrawnScrubFrameRef.current) return;

      const img = resolveNearestFrame(framesRef.current, clampedIdx);
      if (!img) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      drawSourceCover(ctx, img, canvas.width, canvas.height, 1, false);
      lastDrawnScrubFrameRef.current = clampedIdx;
    },
    [frameCount, framesRef]
  );

  const renderScrubAtProgress = useCallback(
    (progress, force = false) => {
      const p = Math.min(1, Math.max(0, progress));
      const idx = Math.round(p * Math.max(0, frameCount - 1));
      renderScrubFrameIndex(idx, force);
    },
    [frameCount, renderScrubFrameIndex]
  );

  useEffect(() => {
    syncCanvasSize();
    if (firstFrameReady && phaseRef.current === 'ready') {
      renderScrubFrameIndex(0, true);
    }
    const onResize = () => {
      syncCanvasSize();
      if (phaseRef.current === 'ready') {
        renderScrubFrameIndex(0, true);
      } else if (phaseRef.current === 'scrubbing' || phaseRef.current === 'ended') {
        renderScrubAtProgress(currentProgressRef.current, true);
      } else if (phaseRef.current === 'branchEnded') {
        const canvas = canvasRef.current;
        const bKey = activeBranchKeyRef.current;
        const bVid = bKey ? branchVideoRefs.current[bKey] : null;
        if (canvas && bVid) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) drawSourceCover(ctx, bVid, canvas.width, canvas.height, 1, false);
        }
      } else if (
        phaseRef.current === 'branchPlaying' &&
        (activeBranchKeyRef.current === 'greenGame' ||
          activeBranchKeyRef.current === 'red')
      ) {
        const canvas = canvasRef.current;
        const v10 = videoRefs.current[clipCount - 1];
        if (canvas && v10 && v10.readyState >= 2) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) drawSourceCover(ctx, v10, canvas.width, canvas.height, 1, false);
        }
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [firstFrameReady, clipCount, syncCanvasSize, renderScrubFrameIndex, renderScrubAtProgress]);

  // Route any media element needing volume < 100% through its own Web Audio GainNode (works on iPhone Safari!)
  const ensureMediaGain = useCallback((mediaEl, volumeLevel) => {
    if (!mediaEl) return;
    const targetVol = Math.min(1, Math.max(0, volumeLevel));

    // If volume is full 1.0 and not previously routed, leave native audio path untouched
    if (targetVol >= 0.999 && !mediaGainNodesRef.current.has(mediaEl)) {
      mediaEl.volume = 1;
      return;
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        let gainNode = mediaGainNodesRef.current.get(mediaEl);
        if (!gainNode) {
          const source = ctx.createMediaElementSource(mediaEl);
          gainNode = ctx.createGain();
          gainNode.gain.value = targetVol;
          source.connect(gainNode);
          gainNode.connect(ctx.destination);
          mediaGainNodesRef.current.set(mediaEl, gainNode);
          mediaEl.volume = 1;
        } else {
          gainNode.gain.value = targetVol;
        }
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        return;
      }
    } catch {
      // Fall back to standard HTML5 volume
    }

    mediaEl.volume = targetVol;
  }, []);

  const startBgAudio = useCallback(
    (fromStart = true) => {
      const audioEl = bgAudioRef.current;
      if (!audioEl || !bgAudioSrc) return;

      ensureMediaGain(audioEl, bgAudioVolume);
      if (fromStart) {
        audioEl.currentTime = 0;
      }
      audioEl.muted = false;
      const p = audioEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          pendingAudioUnlockRef.current = true;
        });
      }
    },
    [bgAudioSrc, bgAudioVolume, ensureMediaGain]
  );

  const startBgAudio2 = useCallback(() => {
    const audioEl = bgAudio2Ref.current;
    if (!audioEl || !bgAudio2Src) return;

    bgAudio2TriggeredRef.current = true;
    ensureMediaGain(audioEl, bgAudio2Volume);
    audioEl.currentTime = 0;
    audioEl.muted = false;
    const p = audioEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        pendingAudioUnlockRef.current = true;
      });
    }
  }, [bgAudio2Src, bgAudio2Volume, ensureMediaGain]);

  const handleBgAudio1Ended = useCallback(() => {
    if (!bgAudio2Src) return;
    if (bgAudio2TimerRef.current) {
      clearTimeout(bgAudio2TimerRef.current);
    }
    bgAudio2TimerRef.current = setTimeout(() => {
      bgAudio2TimerRef.current = null;
      startBgAudio2();
    }, bgAudio2DelayMs);
  }, [bgAudio2Src, bgAudio2DelayMs, startBgAudio2]);

  useEffect(() => {
    return () => {
      if (bgAudio2TimerRef.current) {
        clearTimeout(bgAudio2TimerRef.current);
        bgAudio2TimerRef.current = null;
      }
      if (loopPauseTimerRef.current) {
        clearTimeout(loopPauseTimerRef.current);
        loopPauseTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const activateLoopFinaleIfNeeded = useCallback(
    (idx) => {
      if (hasLoopFinale && idx === clipCount - 1) {
        phaseRef.current = 'looping';
        setInLoopFinale(true);
      }
    },
    [hasLoopFinale, clipCount]
  );

  // Smoothly merge into clip `nextIdx` using its configured overlap/dissolve/startOffset
  const startClipAtIndex = useCallback(
    (nextIdx) => {
      if (
        nextIdx < 0 ||
        nextIdx >= clipCount ||
        phaseRef.current !== 'autoplaying' ||
        triggeredClipsRef.current.has(nextIdx)
      ) {
        return;
      }

      const nextVid = videoRefs.current[nextIdx];
      if (!nextVid) return;

      const clipCfg = videos[nextIdx] || {};
      const startOffset = clipCfg.startOffset ?? 0;
      const dissolveMs = clipCfg.dissolveMs ?? DISSOLVE_MS;

      triggeredClipsRef.current.add(nextIdx);
      // Advance rolling look-ahead buffer window [nextIdx-1 .. nextIdx+2] smoothly for upcoming merges
      // while letting already-played older clips release active GPU decoder buffers (still disk-cached!)
      setPreloadMinIdx(Math.max(0, nextIdx - 1));
      setPreloadMaxIdx(Math.min(clipCount - 1, nextIdx + 2));

      const vol = clipCfg.volume ?? 1;
      ensureMediaGain(nextVid, vol);
      if (Math.abs(nextVid.currentTime - startOffset) > 0.025) {
        nextVid.currentTime = startOffset;
      }
      nextVid.muted = pendingAudioUnlockRef.current;

      if (clipCfg.waitUntilMoving) {
        // Spin up hardware decoder silently in background while previous clip finishes reaching
        // its exact matched frame; unmute & dissolve at the exact lockstep moment!
        if (clipCfg.mergeAtRemainingSec !== undefined) {
          nextVid.muted = true;
        }
        pendingMergeIdxRef.current = nextIdx;
      } else {
        blendFromIdxRef.current = activeClipIdxRef.current;
        activeClipIdxRef.current = nextIdx;
        blendDurationRef.current = dissolveMs;
        blendStartRef.current = performance.now();
        activateLoopFinaleIfNeeded(nextIdx);
      }

      nextVid.play().catch(() => {
        nextVid.muted = true;
        pendingAudioUnlockRef.current = true;
        nextVid.play().catch(() => {});
      });
    },
    [clipCount, videos, ensureMediaGain, activateLoopFinaleIfNeeded]
  );

  const primeHiddenMedia = (el, isAlreadyTriggered, parkTime = 0) => {
    if (!el) return;
    el.muted = true;
    el.currentTime = parkTime;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (!isAlreadyTriggered()) {
          el.pause();
          el.currentTime = parkTime;
          el.muted = false;
        }
      }).catch(() => {});
    }
  };

  // First scroll: lock scrolling, start 01-audio (50%) -> 3s -> 02-audio (60%),
  // and play hardware-decoded 01 -> 02 -> 03 -> 04 -> 05 continuously!
  const startLockedAutoPlay = useCallback(() => {
    if (phaseRef.current !== 'ready') return;
    const vid0 = videoRefs.current[0];
    if (!vid0) return;

    if (resetToReadyTimerRef.current) {
      clearTimeout(resetToReadyTimerRef.current);
      resetToReadyTimerRef.current = null;
    }
    if (bgAudio2TimerRef.current) {
      clearTimeout(bgAudio2TimerRef.current);
      bgAudio2TimerRef.current = null;
    }
    if (loopPauseTimerRef.current) {
      clearTimeout(loopPauseTimerRef.current);
      loopPauseTimerRef.current = null;
    }

    phaseRef.current = 'autoplaying';
    setInLoopFinale(false);
    setPreloadMinIdx(0);
    setPreloadMaxIdx(Math.min(clipCount - 1, 2));
    activeClipIdxRef.current = 0;
    pendingMergeIdxRef.current = -1;
    blendFromIdxRef.current = -1;
    blendStartRef.current = 0;
    triggeredClipsRef.current = new Set([0]);
    bgAudio2TriggeredRef.current = false;
    targetProgressRef.current = 1;
    currentProgressRef.current = 0;

    // Prime clips 2..5 (parked at exact matched startOffset) and 02-audio inside first scroll gesture
    for (let i = 1; i < clipCount; i++) {
      const el = videoRefs.current[i];
      const vol = videos[i]?.volume ?? 1;
      const startOffset = videos[i]?.startOffset ?? 0;
      ensureMediaGain(el, vol);
      primeHiddenMedia(el, () => triggeredClipsRef.current.has(i), startOffset);
    }
    if (bgAudio2Ref.current && bgAudio2Src) {
      ensureMediaGain(bgAudio2Ref.current, bgAudio2Volume);
      primeHiddenMedia(bgAudio2Ref.current, () => bgAudio2TriggeredRef.current);
    }

    ensureMediaGain(vid0, videos[0]?.volume ?? 1);
    vid0.currentTime = 0;
    vid0.muted = false;
    startBgAudio(true);

    const playPromise = vid0.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (!bgAudioRef.current || !bgAudioRef.current.paused) {
            pendingAudioUnlockRef.current = false;
          }
        })
        .catch(() => {
          pendingAudioUnlockRef.current = true;
          vid0.muted = true;
          vid0.play().catch(() => {});
        });
    }
  }, [
    clipCount,
    videos,
    bgAudio2Src,
    bgAudio2Volume,
    ensureMediaGain,
    startBgAudio,
  ]);

  // Double-tap anywhere while playing forward -> immediately pause video + audio
  // and unlock reverse-only scrolling from that exact spot!
  const pauseForReverse = useCallback(() => {
    if (phaseRef.current !== 'autoplaying') return;

    if (bgAudio2TimerRef.current) {
      clearTimeout(bgAudio2TimerRef.current);
      bgAudio2TimerRef.current = null;
    }
    if (loopPauseTimerRef.current) {
      clearTimeout(loopPauseTimerRef.current);
      loopPauseTimerRef.current = null;
    }

    const curIdx = activeClipIdxRef.current;
    const curVid = videoRefs.current[curIdx];
    const dur = (curVid && curVid.duration > 0) ? curVid.duration : 10.03;
    const localFrac = curVid ? Math.min(1, Math.max(0, curVid.currentTime / dur)) : 0;
    const exactProgress = Math.min(
      1,
      Math.max(0, (curIdx + localFrac) / Math.max(1, linearClipCount))
    );

    // Freeze exact crisp current frame onto canvas before pausing
    const canvas = canvasRef.current;
    if (canvas && curVid && curVid.readyState >= 2) {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        drawSourceCover(ctx, curVid, canvas.width, canvas.height, 1, false);
      }
    }

    for (const vid of videoRefs.current) {
      if (vid) vid.pause();
    }
    if (bgAudioRef.current) bgAudioRef.current.pause();
    if (bgAudio2Ref.current) bgAudio2Ref.current.pause();

    pendingMergeIdxRef.current = -1;
    blendFromIdxRef.current = -1;
    currentProgressRef.current = exactProgress;
    targetProgressRef.current = exactProgress;
    lastDrawnScrubFrameRef.current = -1;
    phaseRef.current = 'scrubbing';
  }, [linearClipCount]);

  // Top-left Back button on 10.mp4 -> step smoothly back to 09.mp4's end frame
  // so the user can reverse-scroll all the way back to 01.mp4 beginning (or double-tap to play again)
  const handleBackToPrevVideo = useCallback(
    (e) => {
      if (e) e.stopPropagation();
      if (!hasLoopFinale) return;

      if (resetToReadyTimerRef.current) {
        clearTimeout(resetToReadyTimerRef.current);
        resetToReadyTimerRef.current = null;
      }
      if (bgAudio2TimerRef.current) {
        clearTimeout(bgAudio2TimerRef.current);
        bgAudio2TimerRef.current = null;
      }

      for (const vid of videoRefs.current) {
        if (vid) vid.pause();
      }
      if (bgAudioRef.current) bgAudioRef.current.pause();
      if (bgAudio2Ref.current) bgAudio2Ref.current.pause();

      const lastVid = videoRefs.current[clipCount - 1];
      if (lastVid) lastVid.currentTime = 0;

      setInLoopFinale(false);
      pendingMergeIdxRef.current = -1;
      blendFromIdxRef.current = -1;
      activeClipIdxRef.current = Math.max(0, linearClipCount - 1);
      currentProgressRef.current = 1;
      targetProgressRef.current = 1;
      renderScrubFrameIndex(frameCount - 1, true);
      phaseRef.current = 'ended';
    },
    [hasLoopFinale, clipCount, linearClipCount, frameCount, renderScrubFrameIndex]
  );

  // Tap on White (10A.mp4) or Green (10C.mp4) Gift Box during 10.mp4 (playing or 8s hold) -> play smoothly on canvas!
  const handleOpenGiftBranch = useCallback(
    (branchKey, e) => {
      if (e) e.stopPropagation();
      if (phaseRef.current !== 'looping') return;
      const bVid = branchVideoRefs.current[branchKey];
      if (!bVid) return;

      if (loopPauseTimerRef.current) {
        clearTimeout(loopPauseTimerRef.current);
        loopPauseTimerRef.current = null;
      }

      const v10 = videoRefs.current[clipCount - 1];
      if (v10) v10.pause();

      // Ensure shared Web AudioContext is created & resumed inside this tap gesture
      // so iOS Safari allows smooth countdown tick & gift vibration sounds when 10C freezes at 8.0s
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
          }
          if (audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
        }
      } catch {
        // Non-fatal if AudioContext unavailable
      }

      activeBranchKeyRef.current = branchKey;
      greenCountdownShownRef.current = false;
      setInLoopFinale(false);
      setBranchEnded(false);
      setGreenCountdownVisible(false);
      setGreenGameActive(false);
      setRedGiftActive(false);
      phaseRef.current = 'branchPlaying';
      pendingMergeIdxRef.current = -1;
      blendFromIdxRef.current = -1;

      bVid.currentTime = 0;
      bVid.muted = false;
      bVid.play().catch(() => {
        bVid.muted = true;
        bVid.play().catch(() => {});
      });
    },
    [clipCount]
  );

  // Tap on Green Gift Box during 10.mp4 -> unwrap in place & launch 20-tile "SEWMINI" Game Card!
  const handleOpenGreenGame = useCallback(
    (e) => {
      if (e) e.stopPropagation();
      if (!greenGiftVideoSrc || phaseRef.current !== 'looping') return;

      if (loopPauseTimerRef.current) {
        clearTimeout(loopPauseTimerRef.current);
        loopPauseTimerRef.current = null;
      }

      const v10 = videoRefs.current[clipCount - 1];
      if (v10) {
        const canvas = canvasRef.current;
        if (canvas && v10.readyState >= 2) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            drawSourceCover(ctx, v10, canvas.width, canvas.height, 1, false);
          }
        }
        v10.pause();
      }

      // Unlock shared AudioContext & prime 10C.mp4 inside this tap gesture so iOS Safari allows
      // unmuted 10C.mp4 playback + Christmas countdown audio automatically after winning the mini-game!
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
          }
          if (audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
        }
      } catch {
        // Non-fatal if AudioContext unavailable
      }
      const greenVid = branchVideoRefs.current.green;
      if (greenVid) {
        primeHiddenMedia(
          greenVid,
          () => activeBranchKeyRef.current === 'green',
          0
        );
      }

      activeBranchKeyRef.current = 'greenGame';
      greenCountdownShownRef.current = false;
      setInLoopFinale(false);
      setBranchEnded(false);
      setGreenCountdownVisible(false);
      setRedGiftActive(false);
      setGreenGameActive(true);
      phaseRef.current = 'branchPlaying';
      pendingMergeIdxRef.current = -1;
      blendFromIdxRef.current = -1;
    },
    [greenGiftVideoSrc, clipCount]
  );

  // Refresh iOS Safari audio/video gesture unlock synchronously on the final winning tile tap
  const handleGreenGameWinTap = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
      }
    } catch {
      // Non-fatal
    }
    const greenVid = branchVideoRefs.current.green;
    if (greenVid && greenVid.paused) {
      primeHiddenMedia(
        greenVid,
        () => activeBranchKeyRef.current === 'green',
        0
      );
    }
  }, []);

  // Mini-game won & Game Card smoothly exited -> seamlessly play 10C.mp4 into its 8.0s countdown freeze card!
  const handleGreenGameWon = useCallback(() => {
    if (activeBranchKeyRef.current !== 'greenGame') return;
    setGreenGameActive(false);

    const bVid = branchVideoRefs.current.green;
    if (!bVid) return;

    activeBranchKeyRef.current = 'green';
    greenCountdownShownRef.current = false;
    setInLoopFinale(false);
    setBranchEnded(false);
    setGreenCountdownVisible(false);
    setRedGiftActive(false);
    phaseRef.current = 'branchPlaying';
    pendingMergeIdxRef.current = -1;
    blendFromIdxRef.current = -1;

    bVid.currentTime = 0;
    bVid.muted = false;
    bVid.play().catch(() => {
      bVid.muted = true;
      bVid.play().catch(() => {});
    });
  }, []);

  // Branch video (10A.mp4 or 10C.mp4) finished on card last frame -> freeze cleanly & show top-left golden Poppins Back button
  const handleBranchEnded = useCallback((branchKey) => {
    if (
      phaseRef.current !== 'branchPlaying' ||
      activeBranchKeyRef.current !== branchKey
    ) {
      return;
    }
    const bVid = branchVideoRefs.current[branchKey];
    if (bVid && !bVid.paused) {
      bVid.pause();
    }
    const canvas = canvasRef.current;
    if (canvas && bVid) {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        drawSourceCover(ctx, bVid, canvas.width, canvas.height, 1, false);
      }
    }
    if (branchKey === 'green' && !greenCountdownShownRef.current) {
      greenCountdownShownRef.current = true;
      setGreenCountdownVisible(true);
    }
    phaseRef.current = 'branchEnded';
    setBranchEnded(true);
  }, []);

  // Tap on center Red Gift Box during 10.mp4 (playing or 8s hold) -> unwrap in place & open 10B.mp4 card!
  const handleOpenRedGift = useCallback(
    (e) => {
      if (e) e.stopPropagation();
      if (!redGiftVideoSrc || phaseRef.current !== 'looping') return;

      if (loopPauseTimerRef.current) {
        clearTimeout(loopPauseTimerRef.current);
        loopPauseTimerRef.current = null;
      }

      const v10 = videoRefs.current[clipCount - 1];
      if (v10) {
        // Freeze crisp current 10.mp4 frame on canvas behind the unwrapping red box & golden card
        const canvas = canvasRef.current;
        if (canvas && v10.readyState >= 2) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            drawSourceCover(ctx, v10, canvas.width, canvas.height, 1, false);
          }
        }
        v10.pause();
      }

      activeBranchKeyRef.current = 'red';
      greenCountdownShownRef.current = false;
      setInLoopFinale(false);
      setBranchEnded(false);
      setGreenCountdownVisible(false);
      setGreenGameActive(false);
      setRedGiftActive(true);
      phaseRef.current = 'branchPlaying';
      pendingMergeIdxRef.current = -1;
      blendFromIdxRef.current = -1;
    },
    [redGiftVideoSrc, clipCount]
  );

  // 10B.mp4 finished inside its golden video card -> reveal top-left golden Poppins Back button
  const handleRedGiftEnded = useCallback(() => {
    if (activeBranchKeyRef.current !== 'red') return;
    phaseRef.current = 'branchEnded';
    setBranchEnded(true);
  }, []);

  // Tap golden Poppins Back button on 10A.mp4 / 10B.mp4 / 10C.mp4 card -> return to 10.mp4 looping system!
  const handleBackFromBranch = useCallback(
    (e) => {
      if (e) e.stopPropagation();
      const bKey = activeBranchKeyRef.current;
      const bVid = bKey ? branchVideoRefs.current[bKey] : null;
      if (bVid) {
        bVid.pause();
        bVid.currentTime = 0;
      }
      activeBranchKeyRef.current = null;
      greenCountdownShownRef.current = false;
      if (loopPauseTimerRef.current) {
        clearTimeout(loopPauseTimerRef.current);
        loopPauseTimerRef.current = null;
      }

      setBranchEnded(false);
      setGreenCountdownVisible(false);
      setGreenGameActive(false);
      setRedGiftActive(false);
      const lastIdx = clipCount - 1;
      const v10 = videoRefs.current[lastIdx];
      activeClipIdxRef.current = lastIdx;
      phaseRef.current = 'looping';
      setInLoopFinale(true);

      if (v10) {
        v10.currentTime = 0;
        v10.muted = false;
        v10.play().catch(() => {
          v10.muted = true;
          v10.play().catch(() => {});
        });
      }
    },
    [clipCount]
  );

  // Double-tap anywhere while reversed/scrubbing -> resume smooth forward playback WITH synced audio
  // right from the current reversed position all the way into 09.mp4 -> 10.mp4 loop!
  const resumeForwardFromProgress = useCallback(
    (progress) => {
      if (phaseRef.current !== 'scrubbing' && phaseRef.current !== 'ended') return;
      const p = Math.min(0.992, Math.max(0, progress));

      if (resetToReadyTimerRef.current) {
        clearTimeout(resetToReadyTimerRef.current);
        resetToReadyTimerRef.current = null;
      }
      if (bgAudio2TimerRef.current) {
        clearTimeout(bgAudio2TimerRef.current);
        bgAudio2TimerRef.current = null;
      }

      for (const vid of videoRefs.current) {
        if (vid) vid.pause();
      }
      if (bgAudioRef.current) bgAudioRef.current.pause();
      if (bgAudio2Ref.current) bgAudio2Ref.current.pause();

      // Calculate exact clip index & local timestamp within linear clips 01..09
      const scaled = p * linearClipCount;
      const startIdx = Math.min(linearClipCount - 1, Math.floor(scaled));
      const localFrac = scaled - startIdx;
      const targetVid = videoRefs.current[startIdx];
      if (!targetVid) return;

      const targetDur = targetVid.duration || 10.03;
      const localTime = Math.min(
        Math.max(0, localFrac * targetDur),
        Math.max(0, targetDur - 0.12)
      );

      let globalTimeSec = localTime;
      for (let i = 0; i < startIdx; i++) {
        globalTimeSec += videoRefs.current[i]?.duration || 10.03;
      }

      const triggered = new Set();
      for (let i = 0; i <= startIdx; i++) triggered.add(i);

      phaseRef.current = 'autoplaying';
      setInLoopFinale(false);
      setPreloadMinIdx(Math.max(0, startIdx - 1));
      setPreloadMaxIdx(Math.min(clipCount - 1, startIdx + 2));
      activeClipIdxRef.current = startIdx;
      pendingMergeIdxRef.current = -1;
      blendFromIdxRef.current = -1;
      blendStartRef.current = 0;
      triggeredClipsRef.current = triggered;
      bgAudio2TriggeredRef.current = false;
      pendingAudioUnlockRef.current = false;

      // Prime all remaining upcoming videos (including 10.mp4 loop finale) inside this double-tap gesture
      for (let i = startIdx + 1; i < clipCount; i++) {
        const el = videoRefs.current[i];
        const vol = videos[i]?.volume ?? 1;
        const startOffset = videos[i]?.startOffset ?? 0;
        ensureMediaGain(el, vol);
        primeHiddenMedia(el, () => triggeredClipsRef.current.has(i), startOffset);
      }

      const a1 = bgAudioRef.current;
      const a2 = bgAudio2Ref.current;
      const a1Dur = (a1 && Number.isFinite(a1.duration) && a1.duration > 0) ? a1.duration : 12.88;
      const delaySec = bgAudio2DelayMs / 1000;
      const a2StartGlobal = a1Dur + delaySec;
      const a2Dur = (a2 && Number.isFinite(a2.duration) && a2.duration > 0) ? a2.duration : 21.28;

      if (a1 && bgAudioSrc && globalTimeSec < a1Dur - 0.08) {
        ensureMediaGain(a1, bgAudioVolume);
        a1.currentTime = globalTimeSec;
        a1.muted = false;
        a1.play().catch(() => {});
        if (a2 && bgAudio2Src) {
          ensureMediaGain(a2, bgAudio2Volume);
          primeHiddenMedia(a2, () => bgAudio2TriggeredRef.current);
        }
      } else if (a2 && bgAudio2Src && globalTimeSec < a2StartGlobal) {
        ensureMediaGain(a2, bgAudio2Volume);
        primeHiddenMedia(a2, () => bgAudio2TriggeredRef.current);
        const remainingWaitMs = Math.max(50, (a2StartGlobal - globalTimeSec) * 1000);
        bgAudio2TimerRef.current = setTimeout(() => {
          bgAudio2TimerRef.current = null;
          startBgAudio2();
        }, remainingWaitMs);
      } else if (a2 && bgAudio2Src && globalTimeSec < a2StartGlobal + a2Dur - 0.08) {
        bgAudio2TriggeredRef.current = true;
        ensureMediaGain(a2, bgAudio2Volume);
        a2.currentTime = globalTimeSec - a2StartGlobal;
        a2.muted = false;
        a2.play().catch(() => {});
      }

      const vol = videos[startIdx]?.volume ?? 1;
      ensureMediaGain(targetVid, vol);
      targetVid.currentTime = localTime;
      targetVid.muted = false;
      targetVid.play().catch(() => {
        targetVid.muted = true;
        pendingAudioUnlockRef.current = true;
        targetVid.play().catch(() => {});
      });
    },
    [
      clipCount,
      linearClipCount,
      videos,
      bgAudioSrc,
      bgAudioVolume,
      bgAudio2Src,
      bgAudio2DelayMs,
      bgAudio2Volume,
      ensureMediaGain,
      startBgAudio2,
    ]
  );

  const handleClipEnded = useCallback(
    (idx) => {
      if (phaseRef.current !== 'autoplaying' && phaseRef.current !== 'looping') {
        return;
      }

      // Intermediate clip ended -> commit pending dissolve immediately or advance to next clip
      if (idx < clipCount - 1) {
        if (phaseRef.current !== 'autoplaying') return;
        if (pendingMergeIdxRef.current === idx + 1) {
          const clipCfg = videos[idx + 1] || {};
          const pendVid = videoRefs.current[idx + 1];
          if (pendVid && !pendingAudioUnlockRef.current) {
            pendVid.muted = false;
          }
          blendFromIdxRef.current = idx;
          activeClipIdxRef.current = idx + 1;
          blendDurationRef.current = clipCfg.dissolveMs ?? DISSOLVE_MS;
          blendStartRef.current = performance.now();
          pendingMergeIdxRef.current = -1;
          activateLoopFinaleIfNeeded(idx + 1);
        } else if (!triggeredClipsRef.current.has(idx + 1)) {
          startClipAtIndex(idx + 1);
        }
        return;
      }

      // If final clip is a looping finale (10.mp4):
      // Stay cleanly on its final frame for `loopPauseMs` (8 seconds), then accurately replay from 0:00!
      if (hasLoopFinale) {
        const lastVid = videoRefs.current[idx];
        const canvas = canvasRef.current;
        if (canvas && lastVid) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            drawSourceCover(ctx, lastVid, canvas.width, canvas.height, 1, false);
          }
        }
        const pauseMs = videos[idx]?.loopPauseMs ?? 0;
        if (loopPauseTimerRef.current) {
          clearTimeout(loopPauseTimerRef.current);
          loopPauseTimerRef.current = null;
        }
        if (pauseMs > 0) {
          loopPauseTimerRef.current = setTimeout(() => {
            loopPauseTimerRef.current = null;
            if (phaseRef.current !== 'looping' || !lastVid) return;
            lastVid.currentTime = 0;
            lastVid.muted = pendingAudioUnlockRef.current;
            lastVid.play().catch(() => {
              lastVid.muted = true;
              lastVid.play().catch(() => {});
            });
          }, pauseMs);
        } else if (lastVid) {
          lastVid.currentTime = 0;
          lastVid.play().catch(() => {});
        }
        return;
      }

      // Non-looping final clip ended -> freeze cleanly on final frame & unlock full reverse scroll
      if (!triggeredClipsRef.current.has(idx)) return;
      const canvas = canvasRef.current;
      const lastVid = videoRefs.current[idx];
      if (canvas && lastVid) {
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          drawSourceCover(ctx, lastVid, canvas.width, canvas.height, 1, false);
        }
      }
      currentProgressRef.current = 1;
      targetProgressRef.current = 1;
      lastDrawnScrubFrameRef.current = frameCount - 1;
      phaseRef.current = 'ended';
      pendingAudioUnlockRef.current = false;
    },
    [clipCount, hasLoopFinale, videos, frameCount, startClipAtIndex, activateLoopFinaleIfNeeded]
  );

  // Master 60/120Hz Render Loop:
  // - Forward play: frame-accurate merge trigger + live hardware GPU video blit onto sRGB canvas
  // - Reverse/forward scrub: silky 120Hz spring-damped scrubbing across all 200 reverse frames
  useEffect(() => {
    let rafId;

    const tick = () => {
      const canvas = canvasRef.current;

      if (phaseRef.current === 'branchPlaying' && canvas) {
        const bKey = activeBranchKeyRef.current;
        const bVid = bKey ? branchVideoRefs.current[bKey] : null;
        const ctx = getCanvasCtx();
        if (ctx && bVid && bVid.readyState >= 2) {
          drawSourceCover(ctx, bVid, canvas.width, canvas.height, 1, false);
        }
        // For 10C.mp4 (green gift box): begin silky 350ms countdown crossfade right before 8.0s,
        // then freeze 10C.mp4 cleanly at exactly 8.0s with zero shift or lag!
        if (bKey === 'green' && bVid) {
          const freezeAt = SURPRISE_CONFIG.video10CFreezeAtSec ?? 8.0;
          const lead = SURPRISE_CONFIG.video10CRevealLeadSec ?? 0.35;
          if (
            !greenCountdownShownRef.current &&
            bVid.currentTime >= Math.max(0, freezeAt - lead)
          ) {
            greenCountdownShownRef.current = true;
            setGreenCountdownVisible(true);
          }
          if (bVid.currentTime >= freezeAt) {
            handleBranchEnded('green');
          }
        }
      } else if (
        (phaseRef.current === 'autoplaying' || phaseRef.current === 'looping') &&
        canvas
      ) {
        const curIdx = activeClipIdxRef.current;
        const curVid = videoRefs.current[curIdx];

        const nextOverlap =
          curIdx < clipCount - 1
            ? (videos[curIdx + 1]?.overlapSec ?? MERGE_OVERLAP_SEC)
            : MERGE_OVERLAP_SEC;

        if (
          phaseRef.current === 'autoplaying' &&
          curIdx < clipCount - 1 &&
          curVid &&
          curVid.duration > 0 &&
          !triggeredClipsRef.current.has(curIdx + 1) &&
          curVid.duration - curVid.currentTime <= nextOverlap
        ) {
          startClipAtIndex(curIdx + 1);
        }

        // If next clip is warming up in background (waitUntilMoving), switch & dissolve
        // once it is actively moving AND (if configured) the outgoing clip reaches its exact matched frame!
        if (pendingMergeIdxRef.current >= 0) {
          const pendIdx = pendingMergeIdxRef.current;
          const pendVid = videoRefs.current[pendIdx];
          const pendCfg = videos[pendIdx] || {};
          const threshold = pendCfg.movingThresholdSec ?? 0.03;
          const sourceReady =
            pendCfg.mergeAtRemainingSec === undefined ||
            !curVid ||
            !curVid.duration ||
            curVid.duration - curVid.currentTime <= pendCfg.mergeAtRemainingSec;
          if (
            sourceReady &&
            pendVid &&
            pendVid.readyState >= 2 &&
            !pendVid.paused &&
            pendVid.currentTime >= threshold
          ) {
            if (!pendingAudioUnlockRef.current) {
              pendVid.muted = false;
            }
            blendFromIdxRef.current = activeClipIdxRef.current;
            activeClipIdxRef.current = pendIdx;
            blendDurationRef.current = pendCfg.dissolveMs ?? DISSOLVE_MS;
            blendStartRef.current = performance.now();
            pendingMergeIdxRef.current = -1;
            activateLoopFinaleIfNeeded(pendIdx);
          }
        }

        const ctx = getCanvasCtx();
        const drawIdx = activeClipIdxRef.current;
        const drawVid = videoRefs.current[drawIdx];
        const fromIdx = blendFromIdxRef.current;
        const fromVid = fromIdx >= 0 ? videoRefs.current[fromIdx] : null;
        const dissolveMs = blendDurationRef.current;

        if (ctx && drawVid && drawVid.readyState >= 2) {
          const elapsed = performance.now() - blendStartRef.current;
          if (fromVid && fromVid.readyState >= 2 && elapsed < dissolveMs) {
            const t = Math.min(1, Math.max(0, elapsed / dissolveMs));
            // Smoothstep easing for buttery perceptual flow shift
            const alpha = t * t * (3 - 2 * t);
            drawSourceCover(ctx, fromVid, canvas.width, canvas.height, 1, false);
            drawSourceCover(ctx, drawVid, canvas.width, canvas.height, alpha, false);
          } else {
            if (fromIdx >= 0) {
              blendFromIdxRef.current = -1;
            }
            drawSourceCover(ctx, drawVid, canvas.width, canvas.height, 1, false);
          }
        }
      } else if (phaseRef.current === 'scrubbing') {
        const diff = targetProgressRef.current - currentProgressRef.current;
        if (Math.abs(diff) > 0.0002) {
          currentProgressRef.current += diff * 0.16;
          renderScrubAtProgress(currentProgressRef.current);
        } else if (currentProgressRef.current !== targetProgressRef.current) {
          currentProgressRef.current = targetProgressRef.current;
          renderScrubAtProgress(currentProgressRef.current);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [clipCount, videos, getCanvasCtx, startClipAtIndex, activateLoopFinaleIfNeeded, renderScrubAtProgress, handleBranchEnded]);

  // Rewound all the way back to 01.mp4 Frame 1 -> reset cleanly to ready state
  const maybeScheduleReadyReset = useCallback(() => {
    if (scrollMode !== 'autoPlayThenReverse') return;
    if (resetToReadyTimerRef.current) {
      clearTimeout(resetToReadyTimerRef.current);
      resetToReadyTimerRef.current = null;
    }
    if (phaseRef.current === 'scrubbing' && targetProgressRef.current <= 0.004) {
      resetToReadyTimerRef.current = setTimeout(() => {
        if (
          phaseRef.current === 'scrubbing' &&
          targetProgressRef.current <= 0.004
        ) {
          currentProgressRef.current = 0;
          targetProgressRef.current = 0;
          for (const vid of videoRefs.current) {
            if (vid) {
              vid.pause();
              vid.currentTime = 0;
            }
          }
          renderScrubFrameIndex(0, true);
          phaseRef.current = 'ready';
        }
      }, 360);
    }
  }, [scrollMode, renderScrubFrameIndex]);

  const unlockPendingAudio = useCallback(() => {
    if (!pendingAudioUnlockRef.current || phaseRef.current !== 'autoplaying') {
      return;
    }
    const activeVid = videoRefs.current[activeClipIdxRef.current];
    if (activeVid) {
      activeVid.muted = false;
      activeVid.play().catch(() => {});
    }
    if (
      bgAudioRef.current &&
      bgAudioRef.current.paused &&
      !bgAudioRef.current.ended
    ) {
      bgAudioRef.current.currentTime =
        (activeClipIdxRef.current === 0 ? videoRefs.current[0]?.currentTime : 10) ||
        0;
      startBgAudio(false);
    }
    pendingAudioUnlockRef.current = false;
  }, [startBgAudio]);

  // Non-passive wheel & touch handlers
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const SCROLL_DISTANCE_PX = 4200; // Balanced full-story reverse scrub across all 9 videos

    const enterScrubbingIfEnded = (delta) => {
      if (phaseRef.current === 'ended' && delta < 0) {
        if (bgAudio2TimerRef.current) {
          clearTimeout(bgAudio2TimerRef.current);
          bgAudio2TimerRef.current = null;
        }
        if (bgAudioRef.current) bgAudioRef.current.pause();
        if (bgAudio2Ref.current) bgAudio2Ref.current.pause();
        currentProgressRef.current = 1;
        targetProgressRef.current = 1;
        phaseRef.current = 'scrubbing';
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const deltaY = e.deltaY;
      if (Math.abs(deltaY) < 0.5) return;

      if (
        phaseRef.current === 'autoplaying' ||
        phaseRef.current === 'looping' ||
        phaseRef.current === 'branchPlaying' ||
        phaseRef.current === 'branchEnded'
      ) {
        return;
      }

      if (phaseRef.current === 'ready') {
        if (deltaY > 0) startLockedAutoPlay();
        return;
      }

      enterScrubbingIfEnded(deltaY);
      if (phaseRef.current !== 'scrubbing') return;

      // Only reverse scrolling is allowed while paused/reversed (block forward scrolling)
      if (deltaY > 0) return;

      const next = Math.min(
        1,
        Math.max(0, targetProgressRef.current + deltaY / SCROLL_DISTANCE_PX)
      );
      targetProgressRef.current = next;
      maybeScheduleReadyReset();
    };

    const onTouchStart = (e) => {
      if (e.target?.closest?.('button')) return;
      if (e.touches.length !== 1) return;
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      touchStartXRef.current = x;
      touchStartYRef.current = y;
      touchMovedRef.current = false;
      lastTouchYRef.current = y;
      unlockPendingAudio();
    };

    const onTouchMove = (e) => {
      if (e.target?.closest?.('button')) return;
      if (e.touches.length !== 1) return;
      e.preventDefault();

      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      if (
        Math.abs(x - touchStartXRef.current) > 14 ||
        Math.abs(y - touchStartYRef.current) > 14
      ) {
        touchMovedRef.current = true;
      }

      const stepDelta = lastTouchYRef.current - y;
      const totalSwipeUp = touchStartYRef.current - y;
      lastTouchYRef.current = y;

      if (
        phaseRef.current === 'autoplaying' ||
        phaseRef.current === 'looping' ||
        phaseRef.current === 'branchPlaying' ||
        phaseRef.current === 'branchEnded'
      ) {
        return;
      }

      if (phaseRef.current === 'ready') {
        if (totalSwipeUp >= 14) startLockedAutoPlay();
        return;
      }

      enterScrubbingIfEnded(stepDelta);
      if (phaseRef.current !== 'scrubbing') return;

      // Only reverse swiping (thumb down, stepDelta < 0) is allowed; block forward scrolling
      if (stepDelta > 0) return;

      const next = Math.min(
        1,
        Math.max(0, targetProgressRef.current + stepDelta / 2420)
      );
      targetProgressRef.current = next;
      if (resetToReadyTimerRef.current) {
        clearTimeout(resetToReadyTimerRef.current);
        resetToReadyTimerRef.current = null;
      }
    };

    const onTouchEnd = (e) => {
      if (e.target?.closest?.('button')) return;
      // Detect crisp double-tap anywhere:
      // - While playing forward -> pause immediately & enable reverse-only scrolling
      // - While paused/reversed (or at Frame 1) -> continue forward playback with synced audio
      if (!touchMovedRef.current) {
        const touch = e.changedTouches?.[0];
        const x = touch ? touch.clientX : touchStartXRef.current;
        const y = touch ? touch.clientY : touchStartYRef.current;
        const now = performance.now();
        const prev = lastTapRef.current;
        const withinTime = now - prev.time <= 340;
        const withinDist = Math.hypot(x - prev.x, y - prev.y) <= 52;

        if (withinTime && withinDist) {
          lastTapRef.current = { time: 0, x: 0, y: 0 };
          lastTouchDoubleTapAtRef.current = now;
          if (phaseRef.current === 'autoplaying') {
            pauseForReverse();
            return;
          }
          if (phaseRef.current === 'ready') {
            startLockedAutoPlay();
            return;
          }
          if (phaseRef.current === 'scrubbing' || phaseRef.current === 'ended') {
            resumeForwardFromProgress(currentProgressRef.current);
            return;
          }
        } else {
          lastTapRef.current = { time: now, x, y };
        }
      }

      if (phaseRef.current === 'autoplaying') {
        const activeVid = videoRefs.current[activeClipIdxRef.current];
        if (activeVid && (pendingAudioUnlockRef.current || activeVid.paused)) {
          activeVid.muted = false;
          activeVid
            .play()
            .then(() => {
              pendingAudioUnlockRef.current = false;
            })
            .catch(() => {});
        }
        if (
          bgAudioRef.current &&
          bgAudioRef.current.paused &&
          !bgAudioRef.current.ended
        ) {
          startBgAudio(false);
        }
      }
      maybeScheduleReadyReset();
    };

    const onClick = () => {
      unlockPendingAudio();
    };

    const onDblClick = (e) => {
      if (e.target?.closest?.('button')) return;
      // Desktop double-click support (skip synthetic dblclick right after touch double-tap)
      if (performance.now() - lastTouchDoubleTapAtRef.current < 500) return;
      if (phaseRef.current === 'autoplaying') {
        pauseForReverse();
      } else if (phaseRef.current === 'ready') {
        startLockedAutoPlay();
      } else if (phaseRef.current === 'scrubbing' || phaseRef.current === 'ended') {
        resumeForwardFromProgress(currentProgressRef.current);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('click', onClick);
    el.addEventListener('dblclick', onDblClick);

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('click', onClick);
      el.removeEventListener('dblclick', onDblClick);
      if (resetToReadyTimerRef.current) {
        clearTimeout(resetToReadyTimerRef.current);
      }
    };
  }, [
    startLockedAutoPlay,
    pauseForReverse,
    resumeForwardFromProgress,
    startBgAudio,
    unlockPendingAudio,
    maybeScheduleReadyReset,
  ]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-black select-none touch-none"
    >
      {/* Hardware-Decoded Original Videos with Rolling Look-Ahead Window (low RAM on low-end phones, zero merge lag) */}
      {videos.map((v, idx) => (
        <video
          key={v.src}
          ref={(el) => {
            videoRefs.current[idx] = el;
          }}
          src={v.src}
          loop={Boolean(v.loop && !v.loopPauseMs)}
          playsInline
          webkit-playsinline="true"
          preload={idx >= preloadMinIdx && idx <= preloadMaxIdx ? 'auto' : 'metadata'}
          onEnded={() => handleClipEnded(idx)}
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
        />
      ))}

      {/* Hidden 10A.mp4 (White Gift Box Video) — preloads once 10.mp4 finale begins (zero early RAM waste) */}
      {whiteGiftVideoSrc && (
        <video
          ref={(el) => {
            branchVideoRefs.current.white = el;
          }}
          src={whiteGiftVideoSrc}
          playsInline
          webkit-playsinline="true"
          preload={inLoopFinale || preloadMaxIdx >= clipCount - 1 ? 'auto' : 'none'}
          onEnded={() => handleBranchEnded('white')}
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
        />
      )}

      {/* Hidden 10C.mp4 (Green Gift Box Video) — preloads once 10.mp4 finale begins (zero early RAM waste) */}
      {greenGiftVideoSrc && (
        <video
          ref={(el) => {
            branchVideoRefs.current.green = el;
          }}
          src={greenGiftVideoSrc}
          playsInline
          webkit-playsinline="true"
          preload={inLoopFinale || preloadMaxIdx >= clipCount - 1 ? 'auto' : 'none'}
          onEnded={() => handleBranchEnded('green')}
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
        />
      )}

      {/* Single Opaque 60/120Hz Original-Color sRGB Canvas */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-10 h-full w-full block bg-black"
      />

      {/* Interactive White Gift Box Tap Zone — Active at all times while 10.mp4 is displayed */}
      {inLoopFinale && whiteGiftVideoSrc && whiteBoxStyle && (
        <button
          type="button"
          aria-label="Open white gift box"
          onClick={(e) => handleOpenGiftBranch('white', e)}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          style={whiteBoxStyle}
          className="absolute z-20 rounded-2xl bg-transparent cursor-pointer focus:outline-none active:bg-[#FFF5D6]/10 transition-colors"
        />
      )}

      {/* Interactive Red Gift Box Tap Zone (Center) — Active at all times while 10.mp4 is displayed */}
      {inLoopFinale && redGiftVideoSrc && redBoxStyle && (
        <button
          type="button"
          aria-label="Open red gift box"
          onClick={handleOpenRedGift}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          style={redBoxStyle}
          className="absolute z-20 rounded-2xl bg-transparent cursor-pointer focus:outline-none active:bg-[#FFF5D6]/10 transition-colors"
        />
      )}

      {/* Interactive Green Gift Box Tap Zone — Active at all times while 10.mp4 is displayed */}
      {inLoopFinale && greenGiftVideoSrc && greenBoxStyle && (
        <button
          type="button"
          aria-label="Open green gift box"
          onClick={handleOpenGreenGame}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          style={greenBoxStyle}
          className="absolute z-20 rounded-2xl bg-transparent cursor-pointer focus:outline-none active:bg-[#FFF5D6]/10 transition-colors"
        />
      )}

      {/* Top-Left Back-to-09 Button — Appears ONLY when 10.mp4 starts & loops, matching 10A.mp4's golden Back button design */}
      {inLoopFinale && (
        <div className="pointer-events-none absolute top-0 left-0 z-30 pt-safe pl-4">
          <button
            type="button"
            aria-label="Back to previous video"
            onClick={handleBackToPrevVideo}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="pointer-events-auto animate-fade-in ios-press relative overflow-hidden mt-5 min-h-[36px] min-w-[84px] px-4 rounded-[11px] bg-gradient-to-b from-[#FCE4A6] via-[#E6B54F] to-[#C28524] border border-[#FFF4CE]/85 shadow-[0_10px_28px_rgba(0,0,0,0.52),0_0_22px_rgba(245,198,94,0.42),inset_0_1px_1px_rgba(255,255,255,0.75)] flex items-center justify-center"
          >
            <span
              aria-hidden="true"
              className="gold-btn-sheen pointer-events-none absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/45 to-transparent"
            />
            <span className="relative z-10 font-poppins text-[18px] font-semibold tracking-[0.03em] text-[#2B1706] leading-none">
              Back
            </span>
          </button>
        </div>
      )}

      {/* 10C.mp4 Seamless 8.0s Freeze Overlay: Alive Countdown Light Frames + 8s Hat Loop + 5s Gift Loop + Synced Sounds */}
      {greenCountdownVisible && (
        <CountdownSurpriseCard
          countdownBgSrc={SURPRISE_CONFIG.video10CCountdownBgSrc}
          giftBgSrc={SURPRISE_CONFIG.video10CGiftBgSrc}
          giftSrc={SURPRISE_CONFIG.video10CGiftSrc}
          hatBgSrc={SURPRISE_CONFIG.video10CHatBgSrc}
          hatSrc={SURPRISE_CONFIG.video10CHatSrc}
          countdownConfig={SURPRISE_CONFIG.video10CCountdown}
          audioCtxRef={audioCtxRef}
          soundActive={branchEnded}
        />
      )}

      {/* 10C Green Gift Box Unwrap + 20-Tile "SEWMINI" Memory Mini-Game -> Win launches 10C.mp4 */}
      {greenGameActive && greenGiftVideoSrc && (
        <GreenGiftGameCard
          cardBaseSrc={SURPRISE_CONFIG.gameCardBaseSrc}
          tileFrontSrc={SURPRISE_CONFIG.gameTileFrontSrc}
          greenLidSrc={SURPRISE_CONFIG.video10CGreenLidSrc}
          greenBaseSrc={SURPRISE_CONFIG.video10CGreenBaseSrc}
          targetWord={SURPRISE_CONFIG.gameTargetWord}
          audioCtxRef={audioCtxRef}
          onWinTap={handleGreenGameWinTap}
          onGameWon={handleGreenGameWon}
        />
      )}

      {/* 10B.mp4 Red Gift Box Unwrap + Golden Video Card (same size as 10A/10C cards, 1-tap play) */}
      {redGiftActive && redGiftVideoSrc && (
        <RedGiftVideoCard
          videoSrc={redGiftVideoSrc}
          posterSrc={SURPRISE_CONFIG.video10BPosterSrc}
          redLidSrc={SURPRISE_CONFIG.video10BRedLidSrc}
          redBaseSrc={SURPRISE_CONFIG.video10BRedBaseSrc}
          onVideoEnded={handleRedGiftEnded}
        />
      )}

      {/* Top-Left Golden Rounded Rectangle "Back" Button (Poppins) — Appears ONLY on 10A.mp4 / 10B.mp4 / 10C.mp4 final card frame */}
      {branchEnded && (
        <div className="pointer-events-none absolute top-0 left-0 z-30 pt-safe pl-4">
          <button
            type="button"
            onClick={handleBackFromBranch}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="pointer-events-auto animate-fade-in ios-press relative overflow-hidden mt-5 min-h-[36px] min-w-[84px] px-4 rounded-[11px] bg-gradient-to-b from-[#FCE4A6] via-[#E6B54F] to-[#C28524] border border-[#FFF4CE]/85 shadow-[0_10px_28px_rgba(0,0,0,0.52),0_0_22px_rgba(245,198,94,0.42),inset_0_1px_1px_rgba(255,255,255,0.75)] flex items-center justify-center"
          >
            {/* Subtle warm golden Christmas shimmer sweep */}
            <span
              aria-hidden="true"
              className="gold-btn-sheen pointer-events-none absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/45 to-transparent"
            />
            <span className="relative z-10 font-poppins text-[18px] font-semibold tracking-[0.03em] text-[#2B1706] leading-none">
              Back
            </span>
          </button>
        </div>
      )}

      {/* Parallel Storytelling Background Voice Audio 1 (50% volume, triggers 02-audio 3s after end) */}
      {bgAudioSrc && (
        <audio
          ref={bgAudioRef}
          src={bgAudioSrc}
          preload="auto"
          playsInline
          onEnded={handleBgAudio1Ended}
          className="hidden"
        />
      )}

      {/* Parallel Storytelling Background Voice Audio 2 (auto-plays 3s after 01-audio ends at 60% volume) */}
      {bgAudio2Src && (
        <audio
          ref={bgAudio2Ref}
          src={bgAudio2Src}
          preload="auto"
          playsInline
          className="hidden"
        />
      )}
    </div>
  );
}
