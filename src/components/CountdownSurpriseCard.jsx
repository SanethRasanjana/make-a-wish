import React, { useCallback, useEffect, useRef, useState } from 'react';

// Exact native resolution of 10C.mp4 so every overlay locks 0.0px-aligned over the frozen 8.0s canvas frame!
const VIDEO_NAT_W = 720;
const VIDEO_NAT_H = 1280;

// Exact regions inside 10C.mp4 at t = 8.0s (720x1280)
const HAT_RECT = { x: 460, y: 350, w: 104, h: 94 };
const COUNTDOWN_BG_RECT = { x: 104, y: 786, w: 528, h: 158 };
const COUNTDOWN_TILES_RECT = { x: 108, y: 806, w: 520, h: 128 };
const GIFT_RECT = { x: 258, y: 934, w: 216, h: 188 };

function pad2(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function computeRemaining(config) {
  const nowMs = Date.now();
  const year = new Date(nowMs).getFullYear();
  const month = pad2(config?.month ?? 12);
  const day = pad2(config?.day ?? 28);
  const hour = pad2(config?.hour ?? 19);
  const minute = pad2(config?.minute ?? 0);
  const offset = config?.utcOffset ?? '+05:30';

  const targetIso = `${year}-${month}-${day}T${hour}:${minute}:00${offset}`;
  const targetMs = Date.parse(targetIso);
  const diffMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - nowMs) : 0;

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  return { days, hours, minutes, seconds, totalSec };
}

function getOrCreateNoiseBuffer(ctx, cacheRef) {
  if (cacheRef.current && cacheRef.current.sampleRate === ctx.sampleRate) {
    return cacheRef.current;
  }
  const len = Math.floor(ctx.sampleRate * 0.25);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cacheRef.current = buf;
  return buf;
}

/**
 * Seamless 720x1280 Interactive Overlay on top of 10C.mp4's frozen 8.0s frame:
 * - Zero image swap, zero background jump, zero color shift, zero lag.
 * - Alive glowing light-frame countdown tiles (DAYS | HRS | MINS | SECS) with orbiting golden light,
 *   warm fiery inner rim glow, twinkling circuit sparks, and classic bold serif numerals matching the card.
 * - Soft parallel heirloom clock tick-tock sound synced to every countdown second once open.
 * - Top-right Santa Christmas hat slow corner vibrate loop (1.2s vibrate -> 8.0s rest -> repeat).
 * - Bottom gift box slow vibrate + gentle hop loop (1.4s vibrate/hop -> 5.0s rest -> repeat) with a
 *   delicate, smooth vibration/rustle + sparkle-hop sound locked to every single vibration.
 */
export default function CountdownSurpriseCard({
  countdownBgSrc = '/images/10c-countdown-bg.png',
  giftBgSrc = '/images/10c-gift-bg.png',
  giftSrc = '/images/10c-gift.png',
  hatBgSrc = '/images/10c-hat-bg.png',
  hatSrc = '/images/10c-hat.png',
  countdownConfig,
  audioCtxRef,
  soundActive = true,
}) {
  const wrapRef = useRef(null);
  const [layout, setLayout] = useState(null);
  const [visible, setVisible] = useState(false);
  const [timeLeft, setTimeLeft] = useState(() =>
    computeRemaining(countdownConfig)
  );

  // Dedicated master bus for clean fade-in & zero-click instant silence when Back is tapped
  const localAudioCtxRef = useRef(null);
  const masterGainRef = useRef(null);
  const noiseBufRef = useRef(null);
  const soundActiveRef = useRef(soundActive);
  const prevTickSecRef = useRef(null);

  soundActiveRef.current = soundActive;

  const ensureAudioBus = useCallback(() => {
    try {
      let ctx = audioCtxRef?.current || localAudioCtxRef.current;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
        if (audioCtxRef) {
          audioCtxRef.current = ctx;
        } else {
          localAudioCtxRef.current = ctx;
        }
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (!masterGainRef.current || masterGainRef.current.context !== ctx) {
        const gain = ctx.createGain();
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(1.0, now + 0.25);
        gain.connect(ctx.destination);
        masterGainRef.current = gain;
      }
      return { ctx, dest: masterGainRef.current };
    } catch {
      return null;
    }
  }, [audioCtxRef]);

  // Magical Christmas countdown sound on each second (soft sleigh-bell tick + warm celesta holiday chime)
  const playCountdownTick = useCallback(
    (secondVal) => {
      if (!soundActiveRef.current) return;
      const bus = ensureAudioBus();
      if (!bus) return;
      const { ctx, dest } = bus;
      if (ctx.state !== 'running') return;

      const now = ctx.currentTime;
      const step = Math.abs(secondVal) % 4;
      const isTick = secondVal % 2 === 0;
      const noiseBuf = getOrCreateNoiseBuffer(ctx, noiseBufRef);

      // 1) Delicate silver Christmas sleigh-bell tick marking every exact second
      const bellPartials = isTick
        ? [2637.0, 3520.0, 4698.6]
        : [2349.3, 3136.0, 4186.0];
      bellPartials.forEach((freq, idx) => {
        const bOsc = ctx.createOscillator();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(freq, now);

        const bGain = ctx.createGain();
        const peak = (isTick ? 0.011 : 0.0085) * (idx === 0 ? 1 : 0.65);
        bGain.gain.setValueAtTime(0.0001, now);
        bGain.gain.linearRampToValueAtTime(peak, now + 0.004);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + (isTick ? 0.14 : 0.11));

        bOsc.connect(bGain);
        bGain.connect(dest);
        bOsc.start(now);
        bOsc.stop(now + 0.16);
      });

      // Tiny crisp frosty sleigh shimmer transient (gives unmistakable rhythmic countdown feel)
      const shimmer = ctx.createBufferSource();
      shimmer.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isTick ? 5800 : 4800, now);
      bp.Q.setValueAtTime(3.0, now);

      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.0001, now);
      sGain.gain.linearRampToValueAtTime(isTick ? 0.018 : 0.013, now + 0.004);
      sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      shimmer.connect(bp);
      bp.connect(sGain);
      sGain.connect(dest);
      shimmer.start(now);
      shimmer.stop(now + 0.055);

      // 2) Warm Christmas celesta / music-box pulse (cozy holiday chime cadence: G5 -> D5 -> B5 -> D5)
      const notes = [783.99, 587.33, 987.77, 587.33];
      const chimeFreq = notes[step];
      const chime = ctx.createOscillator();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(chimeFreq, now);

      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.0001, now);
      cGain.gain.linearRampToValueAtTime(isTick ? 0.026 : 0.019, now + 0.008);
      cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      chime.connect(cGain);
      cGain.connect(dest);
      chime.start(now);
      chime.stop(now + 0.26);

      // Soft sparkle overtone on every 4th beat for magical North Pole holiday feel
      if (step === 0) {
        const spark = ctx.createOscillator();
        spark.type = 'sine';
        spark.frequency.setValueAtTime(1567.98, now + 0.012);

        const spGain = ctx.createGain();
        spGain.gain.setValueAtTime(0.0001, now + 0.012);
        spGain.gain.linearRampToValueAtTime(0.012, now + 0.02);
        spGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

        spark.connect(spGain);
        spGain.connect(dest);
        spark.start(now + 0.012);
        spark.stop(now + 0.3);
      }
    },
    [ensureAudioBus]
  );

  // Clean silence on unmount (Back button tapped)
  useEffect(() => {
    return () => {
      if (masterGainRef.current) {
        try {
          const ctx = masterGainRef.current.context;
          const now = ctx.currentTime;
          masterGainRef.current.gain.cancelScheduledValues(now);
          masterGainRef.current.gain.setValueAtTime(
            Math.max(0.0001, masterGainRef.current.gain.value),
            now
          );
          masterGainRef.current.gain.exponentialRampToValueAtTime(
            0.0001,
            now + 0.04
          );
          const nodeToDisconnect = masterGainRef.current;
          setTimeout(() => {
            try {
              nodeToDisconnect.disconnect();
            } catch {
              // ignore
            }
          }, 60);
        } catch {
          // ignore
        }
        masterGainRef.current = null;
      }
      if (localAudioCtxRef.current) {
        localAudioCtxRef.current.close().catch(() => {});
        localAudioCtxRef.current = null;
      }
    };
  }, []);

  // Trigger silky GPU-composited 360ms dissolve on next animation frame
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Compute exact object-cover transform matching drawSourceCover() for 720x1280 video canvas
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
        hat: mapRect(HAT_RECT),
        countdownBg: mapRect(COUNTDOWN_BG_RECT),
        countdownTiles: mapRect(COUNTDOWN_TILES_RECT),
        gift: mapRect(GIFT_RECT),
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

  // Drift-free real-time countdown running until Back is tapped (unmount)
  useEffect(() => {
    setTimeLeft(computeRemaining(countdownConfig));
    const timer = setInterval(() => {
      const next = computeRemaining(countdownConfig);
      setTimeLeft((prev) =>
        prev.totalSec === next.totalSec ? prev : next
      );
    }, 200);
    return () => clearInterval(timer);
  }, [countdownConfig]);

  // Fire parallel soft countdown tick-tock on every second change once the card interface is open
  useEffect(() => {
    if (!soundActive) {
      prevTickSecRef.current = timeLeft.totalSec;
      return;
    }
    if (prevTickSecRef.current === null) {
      prevTickSecRef.current = timeLeft.totalSec;
      playCountdownTick(timeLeft.seconds);
      return;
    }
    if (prevTickSecRef.current !== timeLeft.totalSec) {
      prevTickSecRef.current = timeLeft.totalSec;
      playCountdownTick(timeLeft.seconds);
    }
  }, [soundActive, timeLeft.totalSec, timeLeft.seconds, playCountdownTick]);

  const s = layout?.scale ?? 1;
  // Crisp Playfair Display serif typography matching uploaded reference proportions
  const numFontPx = Math.max(20, Math.round(48 * s));
  const labelFontPx = Math.max(9, Math.round(15 * s));
  const tileRadiusPx = Math.max(9, Math.round(19 * s));
  const tileHeightPx = Math.round(114 * s);
  const gapPx = Math.max(5, Math.round(11 * s));

  const tiles = [
    { key: 'days', value: pad2(timeLeft.days), label: 'DAYS', isSec: false },
    { key: 'hrs', value: pad2(timeLeft.hours), label: 'HRS', isSec: false },
    { key: 'mins', value: pad2(timeLeft.minutes), label: 'MINS', isSec: false },
    { key: 'secs', value: pad2(timeLeft.seconds), label: 'SECS', isSec: true },
  ];

  return (
    <div
      ref={wrapRef}
      style={{
        opacity: visible ? 1 : 0,
        transition: 'opacity 360ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none"
    >
      {/* 1) Top Heading Christmas Santa Hat — Slow corner vibrate every 8 seconds */}
      {layout && (
        <div style={layout.hat} className="absolute">
          <img
            src={hatBgSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 h-full w-full block"
          />
          <img
            src={hatSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ animationDelay: '1.1s' }}
            className="animate-hat-vibrate-8s relative z-10 h-full w-full block"
          />
        </div>
      )}

      {/* 2) Feathered cream paper patch invisibly covering the 3 static boxes on 10C.mp4's frozen frame */}
      {layout && (
        <img
          src={countdownBgSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={layout.countdownBg}
          className="absolute block"
        />
      )}

      {/* 3) Live 4-Box Accurate Countdown Row with Alive Luminous Light Frames (DAYS | HRS | MINS | SECS) */}
      {layout && (
        <div
          style={layout.countdownTiles}
          className="absolute flex items-center justify-center"
        >
          {/* Decorative glowing golden circuit traces & pulsing light nodes matching SLTC card design */}
          <svg
            aria-hidden="true"
            viewBox="0 0 520 128"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <linearGradient id="goldCircuitGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#E4A83B" stopOpacity="0.55" />
                <stop offset="12%" stopColor="#F8CF6D" stopOpacity="0.98" />
                <stop offset="50%" stopColor="#FFF0B8" stopOpacity="1" />
                <stop offset="88%" stopColor="#F8CF6D" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#E4A83B" stopOpacity="0.55" />
              </linearGradient>
              <filter id="nodeGlow" x="-80%" y="-80%" width="260%" height="260%">
                <feGaussianBlur stdDeviation="2.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Circuit lines extending cleanly to left & right + connecting behind the 4 boxes */}
            <path d="M 14 48 L 28 48 L 36 40 L 484 40 L 492 48 L 506 48" fill="none" stroke="url(#goldCircuitGrad)" strokeWidth="1.4" />
            <line x1="5" y1="64" x2="515" y2="64" stroke="url(#goldCircuitGrad)" strokeWidth="1.8" />
            <path d="M 14 80 L 28 80 L 36 88 L 484 88 L 492 80 L 506 80" fill="none" stroke="url(#goldCircuitGrad)" strokeWidth="1.4" />

            {/* Left glowing circuit nodes */}
            <circle cx="13" cy="48" r="2.7" fill="#FFF7DC" stroke="#E8AA3C" strokeWidth="1.5" filter="url(#nodeGlow)" className="animate-circuit-spark" />
            <circle cx="5" cy="64" r="3.1" fill="#FFFBE6" stroke="#E8AA3C" strokeWidth="1.6" filter="url(#nodeGlow)" className="animate-circuit-spark" style={{ animationDelay: '0.4s' }} />
            <circle cx="13" cy="80" r="2.7" fill="#FFF7DC" stroke="#E8AA3C" strokeWidth="1.5" filter="url(#nodeGlow)" className="animate-circuit-spark" style={{ animationDelay: '0.9s' }} />

            {/* Right glowing circuit nodes */}
            <circle cx="507" cy="48" r="2.7" fill="#FFF7DC" stroke="#E8AA3C" strokeWidth="1.5" filter="url(#nodeGlow)" className="animate-circuit-spark" style={{ animationDelay: '0.6s' }} />
            <circle cx="515" cy="64" r="3.1" fill="#FFFBE6" stroke="#E8AA3C" strokeWidth="1.6" filter="url(#nodeGlow)" className="animate-circuit-spark" style={{ animationDelay: '1.1s' }} />
            <circle cx="507" cy="80" r="2.7" fill="#FFF7DC" stroke="#E8AA3C" strokeWidth="1.5" filter="url(#nodeGlow)" className="animate-circuit-spark" style={{ animationDelay: '0.2s' }} />
          </svg>

          {/* 4 Evenly Aligned Luminous Crimson & Gold Countdown Tiles */}
          <div
            style={{
              gap: `${gapPx}px`,
              paddingLeft: `${Math.round(18 * s)}px`,
              paddingRight: `${Math.round(18 * s)}px`,
            }}
            className="relative z-10 grid w-full grid-cols-4 items-center"
          >
            {tiles.map((tile, idx) => (
              <div
                key={tile.key}
                style={{
                  borderRadius: `${tileRadiusPx}px`,
                  height: `${tileHeightPx}px`,
                  background:
                    'radial-gradient(circle at 50% 24%, #9E1907 0%, #680902 52%, #380200 100%)',
                  border: `${Math.max(1.8, 2.6 * s).toFixed(1)}px solid #FFE8AA`,
                  animationDelay: `${idx * 0.35}s`,
                }}
                className="animate-frame-glow-breathe relative flex flex-col items-center justify-center overflow-hidden"
              >
                {/* Alive Orbiting Golden-White Light Glint racing smoothly around the rounded frame */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <rect
                    x="1.5"
                    y="1.5"
                    width="97"
                    height="97"
                    rx="16"
                    ry="16"
                    fill="none"
                    stroke="#FFFDF0"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    pathLength="100"
                    strokeDasharray="20 80"
                    style={{
                      animationDelay: `${idx * -0.75}s`,
                      filter: 'drop-shadow(0 0 4px rgba(255, 240, 170, 0.95))',
                    }}
                    className="animate-frame-light-orbit opacity-90"
                  />
                </svg>

                {/* Soft Fiery Warm Inner Edge Lighting matching uploaded reference */}
                <span
                  aria-hidden="true"
                  style={{
                    borderRadius: `${Math.max(6, tileRadiusPx - 2)}px`,
                    boxShadow:
                      'inset 0 0 12px rgba(255, 168, 50, 0.55), inset 0 1px 4px rgba(255, 246, 204, 0.72)',
                  }}
                  className="pointer-events-none absolute inset-0"
                />

                {/* Glossy top-edge glass sheen */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1.5 top-0.5 h-[32%] rounded-t-[11px] bg-gradient-to-b from-white/28 via-white/8 to-transparent"
                />

                {/* Bold Playfair Display Serif Numerals matching uploaded image style */}
                <span
                  key={tile.isSec ? tile.value : undefined}
                  style={{
                    fontSize: `${numFontPx}px`,
                    lineHeight: 0.98,
                    textShadow:
                      '0 0 10px rgba(255, 214, 120, 0.36), 0 2px 5px rgba(26, 2, 0, 0.72)',
                  }}
                  className={`font-card-serif relative z-10 font-bold tracking-[0.01em] text-[#FCE39E] ${
                    tile.isSec ? 'animate-sec-tick' : ''
                  }`}
                >
                  {tile.value}
                </span>

                {/* Crisp Uppercase Serif Unit Label matching uploaded image style */}
                <span
                  style={{
                    fontSize: `${labelFontPx}px`,
                    marginTop: `${Math.max(3, Math.round(5.5 * s))}px`,
                    textShadow:
                      '0 0 6px rgba(255, 206, 110, 0.28), 0 1px 3px rgba(26, 2, 0, 0.68)',
                  }}
                  className="font-card-serif relative z-10 font-semibold uppercase tracking-[0.11em] text-[#F7D793] leading-none"
                >
                  {tile.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4) Animated Bottom Gift Box — Vibrates & gently hops, then rests 5 seconds in a loop, synced with sound */}
      {layout && (
        <div style={layout.gift} className="absolute">
          {/* Feathered warm glow + snow patch cleanly hiding the static gift underneath */}
          <img
            src={giftBgSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 h-full w-full block"
          />

          {/* Dynamic soft snow contact shadow reacting to each 5-second-loop vibration/hop */}
          <div
            aria-hidden="true"
            style={{
              bottom: `${Math.round(12 * s)}px`,
              left: '16%',
              right: '16%',
              height: `${Math.max(8, Math.round(18 * s))}px`,
              animationDelay: '0.6s',
              background:
                'radial-gradient(ellipse at center, rgba(130, 72, 34, 0.36) 0%, rgba(130, 72, 34, 0) 72%)',
            }}
            className="animate-gift-shadow absolute rounded-full blur-[2px]"
          />

          {/* Extracted 720x1280 Red Circuit Gift Box with 5s-rest Vibration Loop */}
          <img
            src={giftSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ animationDelay: '0.6s' }}
            className="animate-gift-hop-vibrate relative z-10 h-full w-full block drop-shadow-[0_4px_10px_rgba(180,96,24,0.22)]"
          />
        </div>
      )}
    </div>
  );
}
