import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';

// Exact native 720x1280 coordinate space of 10.mp4 so the Red Gift Box unwrap starts at its exact pixel
// and the Video Card opens to the exact size & position of the Birthday Card (10A) / Surprise Card (10C)!
const VIDEO_NAT_W = 720;
const VIDEO_NAT_H = 1280;

// Exact Red Gift Box location in 10.mp4 (720x1280)
const RED_BOX_RECT = { x: 275, y: 710, w: 190, h: 210 };
const RED_LID_H_RATIO = 106 / 210;

// Exact Golden Card Frame bounds matching 10A_end.jpg & 10C_exact8.png (720x1280)
const CARD_FRAME_RECT = { x: 76, y: 192, w: 576, h: 974 };

// Golden magical sparkles bursting out of the unwrapped Red Gift Box
const SPARKLES = [
  { sx: -78, sy: -155, size: 7, delay: 260 },
  { sx: -46, sy: -195, size: 5, delay: 300 },
  { sx: -18, sy: -215, size: 8, delay: 240 },
  { sx: 14, sy: -225, size: 6, delay: 280 },
  { sx: 48, sy: -190, size: 8, delay: 260 },
  { sx: 82, sy: -150, size: 6, delay: 320 },
  { sx: -95, sy: -105, size: 5, delay: 340 },
  { sx: 98, sy: -100, size: 5, delay: 310 },
  { sx: -32, sy: -145, size: 4, delay: 360 },
  { sx: 34, sy: -150, size: 4, delay: 350 },
  { sx: -62, sy: -175, size: 6, delay: 390 },
  { sx: 64, sy: -170, size: 6, delay: 370 },
  { sx: 0, sy: -185, size: 9, delay: 250 },
  { sx: 22, sy: -125, size: 5, delay: 400 },
];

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
 * Red Gift Box Unwrap Animation + Golden Video Card for 10B.mp4:
 * 1) Plays a tactile tap pulse + smooth unwrap right over the Red Gift Box on 10.mp4
 *    (lid + golden bow lift open with radiant golden sparkles).
 * 2) Smoothly lifts out a golden-bordered rounded Video Card matching the exact size & placement
 *    of 10A's Birthday Card & 10C's Ready-to-Surprise Card.
 * 3) One tap plays 10B.mp4 smoothly at 60fps inside the card (original colors via sRGB canvas + full sound).
 * 4) When 10B.mp4 ends, triggers onVideoEnded() so the top-left golden Back button appears to return to 10.mp4!
 */
export default function RedGiftVideoCard({
  videoSrc = '/video/10B.mp4',
  posterSrc = '/images/10b-poster.jpg',
  redLidSrc = '/images/10b-red-lid.png',
  redBaseSrc = '/images/10b-red-base.png',
  onVideoEnded,
}) {
  const wrapRef = useRef(null);
  const cardCanvasRef = useRef(null);
  const videoRef = useRef(null);

  const [layout, setLayout] = useState(null);
  const [backdropActive, setBackdropActive] = useState(false);
  const [unwrapDone, setUnwrapDone] = useState(false);
  // 'ready' | 'playing' | 'ended'
  const [playState, setPlayState] = useState('ready');
  const [isBuffering, setIsBuffering] = useState(false);
  const playStateRef = useRef('ready');
  const onVideoEndedRef = useRef(onVideoEnded);
  onVideoEndedRef.current = onVideoEnded;

  // Fade warm cozy room bokeh smoothly as the red box unwraps (matching 10A & 10C background blur)
  useEffect(() => {
    const t1 = setTimeout(() => setBackdropActive(true), 240);
    const t2 = setTimeout(() => setUnwrapDone(true), 1350);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  // Sync exact 720x1280 object-cover geometry for both the Red Gift Box origin & Golden Card Frame
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const updateLayout = () => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const scale = Math.max(
        rect.width / VIDEO_NAT_W,
        rect.height / VIDEO_NAT_H
      );
      const drawW = VIDEO_NAT_W * scale;
      const drawH = VIDEO_NAT_H * scale;
      const offX = (rect.width - drawW) / 2;
      const offY = (rect.height - drawH) / 2;

      const mapRect = (r) => ({
        left: `${offX + r.x * scale}px`,
        top: `${offY + r.y * scale}px`,
        width: `${r.w * scale}px`,
        height: `${r.h * scale}px`,
      });

      setLayout({
        scale,
        redBox: mapRect(RED_BOX_RECT),
        cardFrame: mapRect(CARD_FRAME_RECT),
        cardW: CARD_FRAME_RECT.w * scale,
        cardH: CARD_FRAME_RECT.h * scale,
      });
    };

    updateLayout();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateLayout)
        : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', updateLayout);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateLayout);
    };
  }, []);

  // Sync inner card canvas resolution when layout updates
  useEffect(() => {
    const canvas = cardCanvasRef.current;
    if (!canvas || !layout) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(layout.cardW * dpr));
    const targetH = Math.max(1, Math.round(layout.cardH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  }, [layout]);

  // 60/120Hz sRGB canvas blit loop for 10B.mp4 (100% original colors, zero mobile brightness filter)
  useEffect(() => {
    let rafId;
    const tick = () => {
      if (playStateRef.current === 'playing') {
        const canvas = cardCanvasRef.current;
        const vid = videoRef.current;
        if (canvas && vid && vid.readyState >= 2) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            drawVideoCover(ctx, vid, canvas.width, canvas.height);
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Stop & clean up 10B.mp4 when Back is tapped (unmount)
  useEffect(() => {
    return () => {
      const vid = videoRef.current;
      if (vid) {
        vid.pause();
        vid.currentTime = 0;
      }
    };
  }, []);

  const handleTapToPlay = useCallback((e) => {
    if (e) e.stopPropagation();
    if (playStateRef.current !== 'ready') return;
    const vid = videoRef.current;
    if (!vid) return;

    playStateRef.current = 'playing';
    setPlayState('playing');
    vid.currentTime = 0;
    vid.muted = false;
    vid.play().catch(() => {
      vid.muted = true;
      vid.play().catch(() => {});
    });
  }, []);

  const handleVideoEnded = useCallback(() => {
    if (playStateRef.current !== 'playing') return;
    const canvas = cardCanvasRef.current;
    const vid = videoRef.current;
    if (canvas && vid) {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        drawVideoCover(ctx, vid, canvas.width, canvas.height);
      }
    }
    playStateRef.current = 'ended';
    setPlayState('ended');
    setIsBuffering(false);
    onVideoEndedRef.current?.();
  }, []);

  const s = layout?.scale ?? 1;
  const cardRadiusPx = Math.max(14, Math.round(28 * s));
  const borderWidthPx = Math.max(2.5, Math.round(4 * s));

  return (
    <div
      ref={wrapRef}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="absolute inset-0 z-20 overflow-hidden select-none"
    >
      {/* Cozy Softly-Blurred Warm Room Backdrop (matching 10A & 10C card scenes) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-all duration-[820ms] ease-out ${
          backdropActive
            ? 'backdrop-blur-[6px] bg-black/22 opacity-100'
            : 'backdrop-blur-0 bg-black/0 opacity-0'
        }`}
      />

      {/* 1) In-Place Red Gift Box Tap + Unwrap Animation right at its exact 10.mp4 coordinates */}
      {layout && !unwrapDone && (
        <div
          style={layout.redBox}
          className="pointer-events-none absolute z-20"
        >
          {/* Golden tap ripple expanding right when she taps the red box */}
          <span
            aria-hidden="true"
            className="animate-red-tap-ripple absolute left-1/2 top-1/2 -ml-10 -mt-10 h-20 w-20 rounded-full border-2 border-[#FFE6A1] shadow-[0_0_24px_rgba(255,218,120,0.9)]"
          />

          {/* Radiant golden light burst pouring from inside the unwrapping box */}
          <div
            aria-hidden="true"
            style={{
              background:
                'radial-gradient(circle, rgba(255,244,200,0.98) 0%, rgba(255,204,96,0.68) 38%, rgba(255,174,56,0) 74%)',
            }}
            className="animate-red-light-bloom absolute -inset-10 rounded-full"
          />

          {/* Magical golden Christmas starlight sparkles floating up from the open box */}
          {SPARKLES.map((sp, idx) => (
            <span
              key={idx}
              aria-hidden="true"
              style={{
                left: '50%',
                top: '45%',
                width: `${sp.size}px`,
                height: `${sp.size}px`,
                '--sx': `${Math.round(sp.sx * s)}px`,
                '--sy': `${Math.round(sp.sy * s)}px`,
                animationDelay: `${sp.delay}ms`,
              }}
              className="animate-red-sparkle absolute rounded-full bg-[#FFF6D4] shadow-[0_0_10px_#FFD670,0_0_18px_#F5A623]"
            />
          ))}

          {/* Whole Red Gift Box wrapper with initial cute tap-squash bounce */}
          <div className="animate-red-box-tap relative h-full w-full">
            {/* Red Box Base + Golden Snowflake */}
            <img
              src={redBaseSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                top: `${RED_LID_H_RATIO * 100}%`,
                height: `${(1 - RED_LID_H_RATIO) * 100}%`,
              }}
              className="animate-red-base-out absolute inset-x-0 w-full block"
            />

            {/* Red Box Lid + Golden Bow smoothly lifting & tilting open */}
            <img
              src={redLidSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                top: 0,
                height: `${RED_LID_H_RATIO * 100}%`,
              }}
              className="animate-red-lid-unwrap absolute inset-x-0 w-full block"
            />
          </div>
        </div>
      )}

      {/* 2) Golden-Bordered Video Card emerging out of the Red Gift Box to exact Birthday/Surprise Card size */}
      {layout && (
        <div
          style={{
            ...layout.cardFrame,
            borderRadius: `${cardRadiusPx}px`,
            border: `${borderWidthPx}px solid #F7C968`,
            boxShadow:
              '0 18px 46px rgba(0, 0, 0, 0.56), 0 0 28px rgba(248, 202, 102, 0.42), inset 0 0 12px rgba(255, 244, 206, 0.35)',
          }}
          className="animate-red-card-emerge absolute z-30 overflow-hidden bg-black"
        >
          {/* Hidden Hardware-Decoded 10B.mp4 (60fps, original colors) */}
          <video
            ref={videoRef}
            src={videoSrc}
            playsInline
            webkit-playsinline="true"
            preload="auto"
            onWaiting={() => {
              if (playStateRef.current === 'playing') setIsBuffering(true);
            }}
            onPlaying={() => setIsBuffering(false)}
            onCanPlay={() => setIsBuffering(false)}
            onEnded={handleVideoEnded}
            className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
          />

          {/* Subtle golden ring spinner shown ONLY if slow cellular network briefly buffers 10B.mp4 */}
          {playState === 'playing' && isBuffering && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/25"
            >
              <span className="h-10 w-10 animate-spin rounded-full border-2 border-[#FCE4A6]/30 border-t-[#FCE4A6]" />
            </div>
          )}

          {/* Opaque 60fps Original-Color sRGB Canvas inside the Golden Card */}
          <canvas
            ref={cardCanvasRef}
            className={`pointer-events-none absolute inset-0 z-10 h-full w-full block bg-black transition-opacity duration-300 ${
              playState === 'ready' ? 'opacity-0' : 'opacity-100'
            }`}
          />

          {/* Crisp Lakeside "Happy Birthday" Poster + One-Tap Play Overlay before play starts */}
          <button
            type="button"
            aria-label="Play surprise video"
            onClick={handleTapToPlay}
            className={`absolute inset-0 z-20 flex items-center justify-center focus:outline-none transition-opacity duration-300 ${
              playState === 'ready'
                ? 'opacity-100 pointer-events-auto cursor-pointer'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <img
              src={posterSrc}
              alt="Surprise video preview"
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover block"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-black/15"
            />

            {/* Warm Golden-Glass Play Button in Center */}
            <div className="animate-play-breathe ios-press relative z-10 flex h-[74px] w-[74px] items-center justify-center rounded-full border-2 border-[#FFF3CA]/90 bg-gradient-to-b from-[#FCE4A6]/95 via-[#E6B54F]/92 to-[#C28524]/95">
              <Play
                className="ml-1 h-8 w-8 fill-[#2B1706] text-[#2B1706]"
                strokeWidth={2}
              />
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
