import React, { useEffect, useRef, useState } from 'react';

// Exact native dimensions of public/images/unlock-bg.jpg (941 x 1670)
const BG_NAT_W = 941;
const BG_NAT_H = 1670;

// Exact countdown strip & focal coordinates in 941x1670 image space
const CAKE_RECT = { x: 290, y: 400, w: 360, h: 280 };
const BOXES_RECT = { x: 18, y: 668, w: 905, h: 262 };
const JACK_RECT = { x: 350, y: 1300, w: 240, h: 275 };
const FLAKE_CENTER = { x: 470.5, y: 540 };
const JACK_CENTER = { x: 470.5, y: 1460 };

const DEFAULT_BOX_FRAMES = [
  '/images/unlock-box-0.png?v=5',
  '/images/unlock-box-1.png?v=5',
  '/images/unlock-box-2.png?v=5',
  '/images/unlock-box-3.png?v=5',
];

function pad2(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function resolveTargetMs(config) {
  if (config?.targetIso) {
    const parsed = Date.parse(config.targetIso);
    if (Number.isFinite(parsed)) return parsed;
  }
  const durationSec = Math.max(1, Number(config?.durationSeconds ?? 120));
  return Date.now() + durationSec * 1000;
}

function computeLeft(targetMs) {
  const diffMs = Math.max(0, targetMs - Date.now());
  const totalSec = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, totalSec, diffMs };
}

/**
 * Advanced Frosted-Ice Live Wallpaper Countdown & Cinematic Unlock Portal
 * - Enchanted frosted-ice countdown tiles (DAYS | HRS | MINS | SECONDS): etched corner frost
 *   crystals, dual counter-orbiting electric-ice light beams, diagonal crystal sheen sweeps,
 *   gentle staggered levitation, and Playfair Display ice-metallic serif numerals.
 * - Live-wallpaper 120Hz canvas: serene layered snowfall punctuated by periodic smooth diagonal
 *   snow-wind gusts + gossamer glowing frost-wind ribbons gliding across the winter night.
 * - Final 5 seconds (5 -> 4 -> 3 -> 2 -> 1): Peak Climax Mode — snow accelerates into a glowing
 *   vortex toward the central snowflake, electric shockwave rings pulse on every tick, and boxes
 *   surge with intensifying frost light.
 * - Unlock at 00:00:00:00: Boxes flash & shatter into 42 flying ice-crystal shards on canvas,
 *   dual frost shockwaves & radiant portal bloom fly directly into loading-page.mp4.
 */
export default function UnlockCountdownScreen({
  bgSrc = '/images/unlock-bg.jpg?v=6',
  cakeSrc = '/images/unlock-cake.png?v=5',
  jackSrc = '/images/unlock-jack.png?v=6',
  jackEyesSrc = '/images/unlock-jack-eyes.png?v=8',
  boxFrameSrcs = DEFAULT_BOX_FRAMES,
  countdownConfig,
  onUnlockStart,
  onUnlockComplete,
}) {
  const wrapRef = useRef(null);
  const snowCanvasRef = useRef(null);
  const targetMsRef = useRef(null);
  if (targetMsRef.current === null) {
    targetMsRef.current = resolveTargetMs(countdownConfig);
  }

  const [layout, setLayout] = useState(null);
  const [timeLeft, setTimeLeft] = useState(() =>
    computeLeft(targetMsRef.current)
  );
  const [unlocking, setUnlocking] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  const layoutRef = useRef(null);
  const peakLevelRef = useRef(0);
  const unlockingRef = useRef(false);
  const unlockBurstTriggeredRef = useRef(false);
  const unlockedTriggeredRef = useRef(false);
  const onUnlockStartRef = useRef(onUnlockStart);
  const onUnlockCompleteRef = useRef(onUnlockComplete);
  onUnlockStartRef.current = onUnlockStart;
  onUnlockCompleteRef.current = onUnlockComplete;

  // Preload glowing eyes overlay cleanly in RAM so last-5s magical eye glow has zero stutter
  useEffect(() => {
    if (!jackEyesSrc) return;
    const img = new Image();
    img.src = jackEyesSrc;
  }, [jackEyesSrc]);

  // Map 941x1670 object-cover geometry cleanly to iPhone 15 Pro / any mobile viewport
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const updateLayout = () => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const scale = Math.max(rect.width / BG_NAT_W, rect.height / BG_NAT_H);
      const drawW = BG_NAT_W * scale;
      const drawH = BG_NAT_H * scale;
      const offX = (rect.width - drawW) / 2;
      const offY = (rect.height - drawH) / 2;

      const nextLayout = {
        scale,
        width: rect.width,
        height: rect.height,
        flakeX: offX + FLAKE_CENTER.x * scale,
        flakeY: offY + FLAKE_CENTER.y * scale,
        boxesCenterX: offX + (BOXES_RECT.x + BOXES_RECT.w / 2) * scale,
        boxesCenterY: offY + (BOXES_RECT.y + BOXES_RECT.h / 2) * scale,
        boxes: {
          left: `${offX + BOXES_RECT.x * scale}px`,
          top: `${offY + BOXES_RECT.y * scale}px`,
          width: `${BOXES_RECT.w * scale}px`,
          height: `${BOXES_RECT.h * scale}px`,
        },
        cake: {
          left: `${offX + CAKE_RECT.x * scale}px`,
          top: `${offY + CAKE_RECT.y * scale}px`,
          width: `${CAKE_RECT.w * scale}px`,
          height: `${CAKE_RECT.h * scale}px`,
        },
        jackBody: {
          left: `${offX + JACK_RECT.x * scale}px`,
          top: `${offY + JACK_RECT.y * scale}px`,
          width: `${JACK_RECT.w * scale}px`,
          height: `${JACK_RECT.h * scale}px`,
        },
        flake: {
          left: `${offX + FLAKE_CENTER.x * scale}px`,
          top: `${offY + FLAKE_CENTER.y * scale}px`,
        },
        jack: {
          left: `${offX + JACK_CENTER.x * scale}px`,
          top: `${offY + JACK_CENTER.y * scale}px`,
        },
      };
      layoutRef.current = nextLayout;
      setLayout(nextLayout);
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

  // 120Hz Live-Wallpaper Canvas:
  // - Multi-depth snowfall & glowing electric-blue frost motes
  // - Smooth periodic snow-wind gusts every ~9.5s with flowing gossamer frost-wind ribbons & snow streaks
  // - Last-5s intensifying vortex swirling inward toward the central snowflake
  // - Unlock crystal-shard explosion (44 glowing ice shards bursting out when 00:00:00:00 hits!)
  useEffect(() => {
    const canvas = snowCanvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Pre-bake 2 tiny offscreen radial-glow sprites ONCE so 120Hz snow rendering uses zero-cost drawImage()
    // (eliminates expensive per-particle ctx.shadowBlur software blurs that cause mobile frame drops!)
    const makeSprite = (size, innerColor, midColor, outerColor) => {
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      if (octx) {
        const c = size / 2;
        const g = octx.createRadialGradient(c, c, 0, c, c, c);
        g.addColorStop(0, innerColor);
        g.addColorStop(0.35, midColor);
        g.addColorStop(1, outerColor);
        octx.fillStyle = g;
        octx.fillRect(0, 0, size, size);
      }
      return off;
    };
    const snowSprite = makeSprite(
      24,
      'rgba(236, 248, 255, 1)',
      'rgba(216, 240, 255, 0.72)',
      'rgba(216, 240, 255, 0)'
    );
    const sparkSprite = makeSprite(
      32,
      'rgba(245, 253, 255, 1)',
      'rgba(96, 206, 255, 0.78)',
      'rgba(56, 189, 248, 0)'
    );

    // 56 smooth layered snowflakes + glowing cyan frost sparks
    const particles = Array.from({ length: 56 }, (_, i) => {
      const isSpark = i % 3 === 0;
      const depth = 0.5 + Math.random() * 0.9;
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        r: (isSpark ? 1.1 + Math.random() * 1.8 : 0.9 + Math.random() * 1.9) * depth,
        vy: (isSpark ? 11 + Math.random() * 15 : 15 + Math.random() * 22) * depth,
        vx: (Math.random() - 0.5) * 8,
        depth,
        swayAmp: 6 + Math.random() * 12,
        swayFreq: 0.45 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        alpha: isSpark ? 0.55 + Math.random() * 0.45 : 0.28 + Math.random() * 0.46,
        twinkleSpeed: 1.4 + Math.random() * 2.2,
        isSpark,
      };
    });

    // Burst shards populated at the exact instant countdown hits 00:00:00:00
    let shards = [];

    const spawnUnlockShards = () => {
      const lay = layoutRef.current;
      const cx = lay?.boxesCenterX ?? w * 0.5;
      const cy = lay?.boxesCenterY ?? h * 0.48;
      const fx = lay?.flakeX ?? w * 0.5;
      const fy = lay?.flakeY ?? h * 0.32;
      shards = Array.from({ length: 46 }, (_, i) => {
        const fromFlake = i < 16;
        const ox = fromFlake ? fx : cx + (Math.random() - 0.5) * (w * 0.78);
        const oy = fromFlake ? fy : cy + (Math.random() - 0.5) * 58;
        const angle = Math.random() * Math.PI * 2;
        const speed = fromFlake
          ? 120 + Math.random() * 260
          : 75 + Math.random() * 210;
        return {
          x: ox,
          y: oy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 45,
          size: 2.2 + Math.random() * 4.8,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          life: 1.0,
          decay: 0.65 + Math.random() * 0.55,
          isDiamond: i % 2 === 0,
        };
      });
    };

    const startPerf = performance.now();
    let lastTime = startPerf;

    const draw = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = (now - startPerf) / 1000;
      const peak = peakLevelRef.current; // 0 normally, 0.2..1.0 during last 5 seconds
      const isUnlocking = unlockingRef.current;

      if (isUnlocking && !unlockBurstTriggeredRef.current) {
        unlockBurstTriggeredRef.current = true;
        spawnUnlockShards();
      }

      ctx.clearRect(0, 0, w, h);

      const lay = layoutRef.current;
      const fx = lay?.flakeX ?? w * 0.5;
      const fy = lay?.flakeY ?? h * 0.32;

      // 1) Calm Layered Snowflakes & Electric Frost Motes (swirling into vortex during final 5s peak!)
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (peak > 0 && !isUnlocking) {
          // Dramatic swirling frost vortex orbiting & pulling subtly toward central snowflake during last 5s
          const dx = fx - p.x;
          const dy = fy - p.y;
          const dist = Math.max(24, Math.hypot(dx, dy));
          const swirl = (75 + peak * 190) * p.depth;
          const pull = (22 + peak * 85) * p.depth;
          p.x += ((-dy / dist) * swirl + (dx / dist) * pull) * dt;
          p.y += ((dx / dist) * swirl + (dy / dist) * pull) * dt;
        } else {
          const curVx =
            p.vx + Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp;
          p.x += curVx * dt;
          p.y += p.vy * dt;
        }

        if (p.y > h + 14) {
          p.y = -12;
          p.x = Math.random() * w;
        } else if (p.y < -20) {
          p.y = h + 10;
        }
        if (p.x > w + 16) {
          p.x = -12;
          p.y = Math.random() * h;
        } else if (p.x < -16) {
          p.x = w + 12;
        }

        const twinkle =
          0.58 + 0.42 * Math.sin(elapsed * p.twinkleSpeed + p.phase);
        const a = Math.min(1, p.alpha * twinkle * (1 + peak * 0.45));

        ctx.globalAlpha = a;
        if (p.isSpark) {
          const sz = p.r * 5.2;
          ctx.drawImage(sparkSprite, p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
        } else {
          const sz = p.r * 3.1;
          ctx.drawImage(snowSprite, p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
        }
      }
      ctx.globalAlpha = 1;

      // 3) Flying Ice Crystal Shards bursting smoothly during 00:00:00:00 unlock transition!
      if (shards.length > 0) {
        for (let i = 0; i < shards.length; i++) {
          const sh = shards[i];
          sh.life -= sh.decay * dt;
          if (sh.life <= 0) continue;
          sh.x += sh.vx * dt;
          sh.y += sh.vy * dt;
          sh.vx *= 0.965;
          sh.vy *= 0.965;
          sh.rot += sh.vrot * dt;

          ctx.save();
          ctx.translate(sh.x, sh.y);
          ctx.rotate(sh.rot);
          ctx.globalAlpha = Math.max(0, Math.min(1, sh.life));
          ctx.fillStyle = sh.isDiamond ? '#FFFFFF' : '#9BE8FF';

          ctx.beginPath();
          if (sh.isDiamond) {
            ctx.moveTo(0, -sh.size * 1.4);
            ctx.lineTo(sh.size * 0.55, 0);
            ctx.lineTo(0, sh.size * 1.4);
            ctx.lineTo(-sh.size * 0.55, 0);
          } else {
            ctx.arc(0, 0, sh.size * 0.55, 0, Math.PI * 2);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      rafId = requestAnimationFrame(draw);
    };

    window.addEventListener('resize', resize);
    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Drift-free real-time countdown loop -> Peak Climax (5..1s) -> Advanced Portal Unlock at 00:00:00:00
  useEffect(() => {
    const tick = () => {
      const next = computeLeft(targetMsRef.current);
      setTimeLeft((prev) => (prev.totalSec === next.totalSec ? prev : next));

      // Update live peak climax intensity (0 normally; 0.2 -> 1.0 during last 5 seconds!)
      if (next.totalSec > 0 && next.totalSec <= 5) {
        peakLevelRef.current = (6 - next.totalSec) / 5;
      } else if (next.diffMs <= 0) {
        peakLevelRef.current = 1;
      } else {
        peakLevelRef.current = 0;
      }

      if (next.diffMs <= 0 && !unlockedTriggeredRef.current) {
        unlockedTriggeredRef.current = true;
        unlockingRef.current = true;
        setUnlocking(true);

        // At peak of the icy portal bloom (620ms), start loading-page.mp4 directly underneath & fly through!
        setTimeout(() => {
          onUnlockStartRef.current?.();
          setFadingOut(true);
        }, 620);

        setTimeout(() => {
          onUnlockCompleteRef.current?.();
        }, 1620);
      }
    };

    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, []);

  const s = layout?.scale ?? 0.45;
  const numFontPx = Math.max(24, Math.round(92 * s));
  const labelFontPx = Math.max(9, Math.round(25 * s));
  const secLabelFontPx = Math.max(8, Math.round(21 * s));
  const tileRadiusPx = Math.max(12, Math.round(30 * s));
  const tileHeightPx = Math.round(BOXES_RECT.h * s);
  const gapPx = Math.max(0, Math.round(2 * s));
  const isPeak = timeLeft.totalSec > 0 && timeLeft.totalSec <= 5;
  const peakProgress = isPeak ? (6 - timeLeft.totalSec) / 5 : 0;

  // Converge/scatter horizontal offsets for each of the 4 boxes during unlock shatter
  const tileConfigs = [
    {
      key: 'days',
      value: pad2(timeLeft.days),
      label: 'DAYS',
      isSec: false,
      convergeX: 28,
      scatterX: -62,
    },
    {
      key: 'hrs',
      value: pad2(timeLeft.hours),
      label: 'HRS',
      isSec: false,
      convergeX: 10,
      scatterX: -24,
    },
    {
      key: 'mins',
      value: pad2(timeLeft.minutes),
      label: 'MINS',
      isSec: false,
      convergeX: -10,
      scatterX: 24,
    },
    {
      key: 'secs',
      value: pad2(timeLeft.seconds),
      label: 'SECONDS',
      isSec: true,
      convergeX: -28,
      scatterX: 62,
    },
  ];

  return (
    <div
      ref={wrapRef}
      className={`absolute inset-0 z-[60] overflow-hidden bg-[#000B16] select-none transition-all duration-[980ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        fadingOut
          ? 'opacity-0 scale-[1.16] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
    >
      {/* Layer 1: Crisp GPU-Promoted Midnight Winter Backdrop (stationary for zero frame drops) */}
      <img
        src={bgSrc}
        alt="Winter countdown"
        draggable={false}
        style={{
          filter: isPeak
            ? `brightness(${(1 + peakProgress * 0.14).toFixed(2)}) saturate(${(1 + peakProgress * 0.2).toFixed(2)})`
            : undefined,
        }}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover block transition-[filter] duration-500"
      />

      {/* Layer 2: Peak-only charging glow behind cake during final 5 seconds (zero hazy blue fog normally!) */}
      {isPeak && layout && (
        <div
          aria-hidden="true"
          style={{
            left: layout.flake.left,
            top: layout.flake.top,
            width: `${Math.round((260 + peakProgress * 190) * s)}px`,
            height: `${Math.round((260 + peakProgress * 190) * s)}px`,
            marginLeft: `${-Math.round((130 + peakProgress * 95) * s)}px`,
            marginTop: `${-Math.round((130 + peakProgress * 95) * s)}px`,
            background:
              'radial-gradient(circle, rgba(220, 248, 255, 0.72) 0%, rgba(56, 189, 248, 0.34) 38%, rgba(0, 11, 22, 0) 74%)',
          }}
          className="animate-unlock-flake-glow pointer-events-none absolute rounded-full mix-blend-screen transition-all duration-300"
        />
      )}

      {/* Layer 3: Stationary HD Frosted Birthday Cake Emblem (stays fixed in place + 3 living candle flames + wing sparkles) */}
      {layout && (
        <div
          style={layout.cake}
          className={`pointer-events-none absolute z-[12] transition-all duration-500 ${
            unlocking
              ? 'scale-[1.24] opacity-0'
              : 'scale-100 opacity-100'
          }`}
        >
          <div className="relative h-full w-full">
            {/* Crisp 2x Retina-HD Frosted Birthday Cake + Ice Wings */}
            <img
              src={cakeSrc}
              alt="Frosted birthday cake"
              draggable={false}
              style={{
                filter: isPeak
                  ? `brightness(${(1.1 + peakProgress * 0.24).toFixed(2)}) contrast(1.06)`
                  : 'contrast(1.05)',
              }}
              className="relative z-10 h-full w-full object-contain block transition-[filter] duration-300"
            />

            {/* 3 Living Flickering Icy-White Candle Flames dancing smoothly on the cake candles */}
            {[
              { left: '43.4%', top: '22.8%', dur: '0.86s', delay: '0s', h: 17 },
              { left: '49.8%', top: '18.2%', dur: '1.04s', delay: '0.22s', h: 20 },
              { left: '56.1%', top: '22.6%', dur: '0.92s', delay: '0.45s', h: 17 },
            ].map((fl, i) => (
              <span
                key={i}
                aria-hidden="true"
                style={{
                  left: fl.left,
                  top: fl.top,
                  width: `${Math.max(4, Math.round(9 * s))}px`,
                  height: `${Math.max(7, Math.round(fl.h * s))}px`,
                  marginLeft: `${-Math.max(2, Math.round(4.5 * s))}px`,
                  animationDuration: fl.dur,
                  animationDelay: fl.delay,
                  background:
                    'radial-gradient(ellipse at 50% 62%, #FFFFFF 0%, #D8F5FF 42%, rgba(56, 189, 248, 0.72) 72%, rgba(56, 189, 248, 0) 100%)',
                  boxShadow: '0 0 8px rgba(186, 242, 255, 0.95)',
                }}
                className="animate-candle-flame absolute z-20 rounded-full mix-blend-screen"
              />
            ))}

            {/* 4 Delicate Twinkling Ice Starlight Sparkles around the Frosted Wings */}
            {[
              { left: '25%', top: '34%', delay: '0s', dur: '1.9s' },
              { left: '75%', top: '32%', delay: '0.6s', dur: '2.2s' },
              { left: '34%', top: '68%', delay: '1.1s', dur: '2.0s' },
              { left: '66%', top: '66%', delay: '0.35s', dur: '2.4s' },
            ].map((sp, i) => (
              <span
                key={i}
                aria-hidden="true"
                style={{
                  left: sp.left,
                  top: sp.top,
                  width: `${Math.max(2.5, Math.round(5.5 * s))}px`,
                  height: `${Math.max(2.5, Math.round(5.5 * s))}px`,
                  animationDelay: sp.delay,
                  animationDuration: sp.dur,
                  boxShadow: '0 0 7px #E0F6FF, 0 0 12px #38BDF8',
                }}
                className="animate-cake-sparkle absolute z-20 rounded-full bg-[#F0FAFF]"
              />
            ))}
          </div>
        </div>
      )}

      {/* Layer 4: Final 5-Second Peak Heartbeat Shockwave Ring (pulses on every tick: 5, 4, 3, 2, 1!) */}
      {isPeak && layout && (
        <div
          key={`peak-ring-${timeLeft.totalSec}`}
          aria-hidden="true"
          style={{
            left: layout.flake.left,
            top: layout.flake.top,
            width: `${Math.round(210 * s)}px`,
            height: `${Math.round(210 * s)}px`,
            marginLeft: `${-Math.round(105 * s)}px`,
            marginTop: `${-Math.round(105 * s)}px`,
            borderColor: 'rgba(186, 242, 255, 0.92)',
            boxShadow:
              '0 0 22px rgba(56, 189, 248, 0.9), inset 0 0 18px rgba(186, 242, 255, 0.75)',
          }}
          className="animate-peak-shockwave pointer-events-none absolute z-[15] rounded-full border-2"
        />
      )}

      {/* Layer 5: Snow Levitation Glow + Meditating Jack Frost (floats up with magical light-blue eyes in last 5s!) */}
      {layout && (
        <>
          {/* Calm snow aura -> intensifies into magical levitation ring beneath Jack as he rises! */}
          <div
            aria-hidden="true"
            style={{
              left: layout.jack.left,
              top: layout.jack.top,
              width: `${Math.round((isPeak || unlocking ? 520 : 460) * s)}px`,
              height: `${Math.round((isPeak || unlocking ? 300 : 280) * s)}px`,
              marginLeft: `${-Math.round((isPeak || unlocking ? 260 : 230) * s)}px`,
              marginTop: `${-Math.round((isPeak || unlocking ? 150 : 140) * s)}px`,
              background:
                isPeak || unlocking
                  ? 'radial-gradient(ellipse at center, rgba(125, 224, 255, 0.58) 0%, rgba(34, 184, 255, 0.24) 45%, rgba(0, 11, 22, 0) 74%)'
                  : 'radial-gradient(ellipse at center, rgba(56, 189, 248, 0.34) 0%, rgba(14, 116, 214, 0.12) 48%, rgba(0, 11, 22, 0) 74%)',
            }}
            className="animate-unlock-jack-aura pointer-events-none absolute rounded-full mix-blend-screen transition-all duration-500"
          />

          {/* Jack Frost stays peacefully seated in meditation; during last 5s ONLY his magical light-blue eyes glow smoothly */}
          <div
            style={layout.jackBody}
            className="pointer-events-none absolute z-[13]"
          >
            <img
              src={jackSrc}
              alt="Meditating Jack Frost"
              draggable={false}
              className="relative z-10 h-full w-full block"
            />
            <img
              src={jackEyesSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
              className={`pointer-events-none absolute inset-0 z-20 h-full w-full block transition-opacity duration-[1200ms] ease-out ${
                isPeak || unlocking
                  ? 'opacity-100 animate-jack-eyes'
                  : 'opacity-0'
              }`}
            />
          </div>
        </>
      )}

      {/* Layer 6: 120Hz Live Snowfall, Smooth Periodic Snow-Wind Gusts, Peak Vortex & Unlock Shards */}
      <canvas
        ref={snowCanvasRef}
        className="pointer-events-none absolute inset-0 z-10 h-full w-full block"
      />

      {/* Layer 7: 4 Authentic Uploaded Frosted-Ice Crystal Countdown Boxes (DAYS | HRS | MINS | SECONDS) */}
      {layout && (
        <div
          style={layout.boxes}
          className="absolute z-20 flex items-center justify-center"
        >
          <div
            style={{ gap: `${gapPx}px` }}
            className="grid w-full grid-cols-4 items-center"
          >
            {tileConfigs.map((tile, idx) => (
              <div
                key={tile.key}
                style={{
                  animationDelay: unlocking ? `${idx * 45}ms` : undefined,
                  '--converge-x': `${tile.convergeX}px`,
                  '--scatter-x': `${tile.scatterX}px`,
                }}
                className={unlocking ? 'animate-unlock-box-out' : undefined}
              >
                <div
                  key={isPeak ? `peak-${tile.key}-${timeLeft.totalSec}` : tile.key}
                  style={{
                    height: `${tileHeightPx}px`,
                    filter: isPeak
                      ? `brightness(${(1.12 + peakProgress * 0.24).toFixed(2)})`
                      : undefined,
                  }}
                  className={`${
                    isPeak ? 'animate-peak-heartbeat' : ''
                  } relative flex flex-col items-center justify-center transition-[filter] duration-300`}
                >
                  {/* Exact 2x HD Frosted-Ice Box Frame (100% transparent center — zero dark rectangle, zero light-blue haze!) */}
                  <img
                    src={boxFrameSrcs[idx] || DEFAULT_BOX_FRAMES[idx]}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-fill block mix-blend-screen"
                  />

                  {/* Regal Ice-Metallic Playfair Display Serif Numerals matching uploaded style */}
                  <span
                    key={tile.isSec ? tile.value : undefined}
                    style={{
                      fontSize: `${numFontPx}px`,
                      lineHeight: 0.96,
                    }}
                    className={`ice-serif-num relative z-10 font-bold tracking-[0.01em] ${
                      tile.isSec ? 'animate-sec-tick' : ''
                    }`}
                  >
                    {tile.value}
                  </span>

                  {/* Crisp Frost-Blue Serif Unit Label matching theme (DAYS / HRS / MINS / SECONDS) */}
                  <span
                    style={{
                      fontSize: `${tile.isSec ? secLabelFontPx : labelFontPx}px`,
                      marginTop: `${Math.max(4, Math.round(12 * s))}px`,
                      textShadow:
                        '0 0 10px rgba(56, 189, 248, 0.92), 0 1px 3px rgba(0, 8, 22, 0.96)',
                    }}
                    className="font-card-serif relative z-10 font-semibold uppercase tracking-[0.05em] text-[#CCF0FF] leading-none"
                  >
                    {tile.label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Layer 8: Advanced Cinematic Unlock Finale — Dual Expanding Frost Shockwaves + Portal Bloom */}
      {unlocking && layout && (
        <>
          {/* Primary Electric-Ice Shockwave Ring */}
          <div
            aria-hidden="true"
            style={{
              left: layout.flake.left,
              top: layout.flake.top,
              width: `${Math.round(220 * s)}px`,
              height: `${Math.round(220 * s)}px`,
              marginLeft: `${-Math.round(110 * s)}px`,
              marginTop: `${-Math.round(110 * s)}px`,
              borderColor: 'rgba(230, 250, 255, 0.96)',
              boxShadow:
                '0 0 34px rgba(56, 189, 248, 0.98), inset 0 0 24px rgba(186, 240, 255, 0.85)',
            }}
            className="animate-unlock-ring pointer-events-none absolute z-30 rounded-full border-[3px]"
          />

          {/* Secondary Staggered Cyan Shockwave Ring */}
          <div
            aria-hidden="true"
            style={{
              left: layout.flake.left,
              top: layout.flake.top,
              width: `${Math.round(220 * s)}px`,
              height: `${Math.round(220 * s)}px`,
              marginLeft: `${-Math.round(110 * s)}px`,
              marginTop: `${-Math.round(110 * s)}px`,
              animationDelay: '180ms',
              borderColor: 'rgba(125, 211, 252, 0.88)',
              boxShadow: '0 0 28px rgba(14, 165, 233, 0.92)',
            }}
            className="animate-unlock-ring pointer-events-none absolute z-30 rounded-full border-2"
          />

          {/* Radiant Ice-Blue Portal Bloom opening directly into loading-page.mp4 */}
          <div
            aria-hidden="true"
            style={{
              left: layout.flake.left,
              top: layout.flake.top,
              width: `${Math.round(420 * s)}px`,
              height: `${Math.round(420 * s)}px`,
              marginLeft: `${-Math.round(210 * s)}px`,
              marginTop: `${-Math.round(210 * s)}px`,
              background:
                'radial-gradient(circle, rgba(255, 255, 255, 1) 0%, rgba(186, 240, 255, 0.86) 28%, rgba(56, 189, 248, 0.36) 58%, rgba(0, 0, 0, 0) 78%)',
            }}
            className="animate-unlock-burst pointer-events-none absolute z-30 rounded-full mix-blend-screen"
          />
        </>
      )}
    </div>
  );
}
