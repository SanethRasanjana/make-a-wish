import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Exact 720x1280 coordinate space of 10.mp4 so the Green Gift Box unwraps right in place!
const VIDEO_NAT_W = 720;
const VIDEO_NAT_H = 1280;

// Exact Green Gift Box location on right side of 10.mp4 (720x1280)
const GREEN_BOX_RECT = { x: 465, y: 710, w: 190, h: 210 };
const GREEN_LID_H_RATIO = 106 / 210;

// Game card display bounds in 720x1280 space (matching 660x972 aspect = 0.679 cleanly centered!)
const GAME_CARD_RECT = { x: 46, y: 158, w: 628, h: 925 };

// Emerald & golden Christmas sparkles bursting out of the unwrapped Green Gift Box
const GREEN_SPARKLES = [
  { sx: -76, sy: -150, size: 7, delay: 250, gold: true },
  { sx: -42, sy: -192, size: 6, delay: 290, gold: false },
  { sx: -16, sy: -218, size: 8, delay: 230, gold: true },
  { sx: 16, sy: -224, size: 6, delay: 270, gold: true },
  { sx: 46, sy: -188, size: 8, delay: 260, gold: false },
  { sx: 78, sy: -146, size: 6, delay: 310, gold: true },
  { sx: -90, sy: -104, size: 5, delay: 330, gold: false },
  { sx: 88, sy: -98, size: 5, delay: 300, gold: true },
  { sx: -28, sy: -142, size: 5, delay: 350, gold: true },
  { sx: 30, sy: -148, size: 5, delay: 340, gold: false },
  { sx: -58, sy: -172, size: 6, delay: 380, gold: true },
  { sx: 58, sy: -168, size: 6, delay: 360, gold: true },
  { sx: 0, sy: -182, size: 9, delay: 240, gold: true },
  { sx: 20, sy: -122, size: 5, delay: 390, gold: false },
];

// Fixed 4x5 board so EVERY time you play, the exact same red squares hide S, E, W, M, I, N, I!
// Spread evenly across all 5 rows & 4 columns with zero duplicate decoy letters:
//   Row 1: K, [S], D, T
//   Row 2: A, O, [E], P
//   Row 3: [W], L, B, [I]
//   Row 4: R, [M], H, C
//   Row 5: [N], G, [I], F
const FIXED_BOARD_LETTERS = [
  'K', 'S', 'D', 'T',
  'A', 'O', 'E', 'P',
  'W', 'L', 'B', 'I',
  'R', 'M', 'H', 'C',
  'N', 'G', 'I', 'F',
];

const FIXED_TILES = FIXED_BOARD_LETTERS.map((letter, id) => ({ id, letter }));

// Musical pitch table (Hz) in cozy F Major so BGM + correct chimes + win fanfare harmonize seamlessly!
const NOTE = {
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  Bb5: 932.33,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  F6: 1396.91,
  G6: 1567.98,
  A6: 1760.0,
};

// Ascending F-Major Christmas chimes for each correct letter (S -> E -> W -> M -> I -> N -> I)
const CORRECT_CHIME_NOTES = [
  NOTE.F5,
  NOTE.G5,
  NOTE.A5,
  NOTE.Bb5,
  NOTE.C6,
  NOTE.D6,
  NOTE.F6,
];

// Sweet "Happy Birthday to You" music-box loop in F Major (3/4 waltz, 20% volume during gameplay only)
// Each entry: [melodyHz | null, chordHz[] | null, beats]
const BIRTHDAY_BGM_SCORE = [
  // "Hap-py Birth-day to you"
  [NOTE.C5, null, 0.75],
  [NOTE.C5, null, 0.25],
  [NOTE.D5, [NOTE.F4, NOTE.A4, NOTE.C5], 1.0],
  [NOTE.C5, null, 1.0],
  [NOTE.F5, null, 1.0],
  [NOTE.E5, [NOTE.C4, NOTE.G4, NOTE.Bb4], 2.0],
  // "Hap-py Birth-day to you"
  [NOTE.C5, null, 0.75],
  [NOTE.C5, null, 0.25],
  [NOTE.D5, [NOTE.C4, NOTE.G4, NOTE.Bb4], 1.0],
  [NOTE.C5, null, 1.0],
  [NOTE.G5, null, 1.0],
  [NOTE.F5, [NOTE.F4, NOTE.A4, NOTE.C5], 2.0],
  // "Hap-py Birth-day dear Sew-mi-ni"
  [NOTE.C5, null, 0.75],
  [NOTE.C5, null, 0.25],
  [NOTE.C6, [NOTE.F4, NOTE.A4, NOTE.C5], 1.0],
  [NOTE.A5, null, 1.0],
  [NOTE.F5, null, 1.0],
  [NOTE.E5, [NOTE.D4, NOTE.F4, NOTE.Bb4], 1.0],
  [NOTE.D5, null, 2.0],
  // "Hap-py Birth-day to you!"
  [NOTE.Bb5, null, 0.75],
  [NOTE.Bb5, null, 0.25],
  [NOTE.A5, [NOTE.F4, NOTE.A4, NOTE.C5], 1.0],
  [NOTE.F5, null, 1.0],
  [NOTE.G5, [NOTE.C4, NOTE.G4, NOTE.Bb4], 1.0],
  [NOTE.F5, [NOTE.F4, NOTE.A4, NOTE.C5], 2.5],
  [null, null, 0.5],
];

const BGM_BEAT_SEC = 0.5; // Warm, gentle Birthday music-box tempo (~120 BPM waltz)
const BGM_VOLUME = 0.2; // Exact 20% background Birthday song volume (game play only)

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
 * Green Gift Box Unwrap + Fixed-Position 20-Tile "SEWMINI" Mini-Game Card:
 * - Same exact red square ALWAYS hides the same correct letter every single time you play.
 * - Continuous cozy Christmas music-box song at 30% volume throughout the game.
 * - Ultra-responsive, user-friendly 3D tile flip ("split") with golden burst feedback.
 * - Ascending F-Major Christmas chime sound effect on every correct letter tap.
 * - Device vibration (navigator.vibrate) + gentle tactile bump + soft thud on wrong letter tap.
 * - Smooth joyful winning fanfare for "Congratulations!" -> seamless fade into 10C.mp4!
 */
export default function GreenGiftGameCard({
  cardBaseSrc = '/images/game-card-base.png',
  tileFrontSrc = '/images/game-tile-front.png',
  greenLidSrc = '/images/10c-green-lid.png',
  greenBaseSrc = '/images/10c-green-base.png',
  targetWord = 'SEWMINI',
  audioCtxRef,
  onWinTap,
  onGameWon,
}) {
  const targetLetters = useMemo(
    () => targetWord.toUpperCase().split(''),
    [targetWord]
  );

  const wrapRef = useRef(null);
  const [layout, setLayout] = useState(null);
  const [backdropActive, setBackdropActive] = useState(false);
  const [unwrapDone, setUnwrapDone] = useState(false);
  const [readyPulse, setReadyPulse] = useState(false);

  // Game lifecycle: 'introDrain' (91% -> 0%) | 'playing' | 'wrongPause' | 'wonBoxesOut' | 'congrats' | 'exiting'
  const [stage, setStage] = useState('introDrain');
  const [displayPercent, setDisplayPercent] = useState(91);
  const [barPercent, setBarPercent] = useState(91);
  const [matchedIds, setMatchedIds] = useState([]);
  const [wrongId, setWrongId] = useState(null);
  const [recentCorrectId, setRecentCorrectId] = useState(null);

  const stageRef = useRef(stage);
  stageRef.current = stage;
  const timersRef = useRef([]);
  const onWinTapRef = useRef(onWinTap);
  onWinTapRef.current = onWinTap;
  const onGameWonRef = useRef(onGameWon);
  onGameWonRef.current = onGameWon;

  // Dedicated Web Audio buses (30% Christmas BGM + crisp SFX)
  const localAudioCtxRef = useRef(null);
  const bgmGainRef = useRef(null);
  const sfxGainRef = useRef(null);
  const noiseBufRef = useRef(null);
  const bgmTimerRef = useRef(null);
  const bgmActiveRef = useRef(true);
  const bgmStepRef = useRef(0);
  const bgmNextTimeRef = useRef(0);

  const schedule = useCallback((fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  // Ensure shared AudioContext + 30% BGM bus + SFX bus are ready (iOS Safari compatible!)
  const ensureAudioBuses = useCallback(() => {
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

      if (!bgmGainRef.current || bgmGainRef.current.context !== ctx) {
        const bgmGain = ctx.createGain();
        const now = ctx.currentTime;
        bgmGain.gain.setValueAtTime(0.0001, now);
        bgmGain.gain.linearRampToValueAtTime(BGM_VOLUME, now + 0.85);
        bgmGain.connect(ctx.destination);
        bgmGainRef.current = bgmGain;
      }

      if (!sfxGainRef.current || sfxGainRef.current.context !== ctx) {
        const sfxGain = ctx.createGain();
        sfxGain.gain.setValueAtTime(0.95, ctx.currentTime);
        sfxGain.connect(ctx.destination);
        sfxGainRef.current = sfxGain;
      }

      return { ctx, bgmDest: bgmGainRef.current, sfxDest: sfxGainRef.current };
    } catch {
      return null;
    }
  }, [audioCtxRef]);

  // Schedule one warm Birthday music-box melody + soft harp chord note
  const scheduleBgmStep = useCallback((ctx, dest, step, atTime) => {
    const [melodyHz, chordHzs, beats] = step;
    const dur = beats * BGM_BEAT_SEC;

    // 1) Twinkling celesta / music-box Birthday melody voice
    if (melodyHz) {
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(melodyHz, atTime);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, atTime);
      g1.gain.linearRampToValueAtTime(0.25, atTime + 0.012);
      g1.gain.exponentialRampToValueAtTime(0.0001, atTime + Math.max(0.46, dur * 1.45));

      osc1.connect(g1);
      g1.connect(dest);
      osc1.start(atTime);
      osc1.stop(atTime + Math.max(0.5, dur * 1.5));

      // Delicate music-box octave harmonic overtone
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(melodyHz * 2, atTime);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, atTime);
      g2.gain.linearRampToValueAtTime(0.075, atTime + 0.008);
      g2.gain.exponentialRampToValueAtTime(0.0001, atTime + Math.max(0.26, dur * 0.85));

      osc2.connect(g2);
      g2.connect(dest);
      osc2.start(atTime);
      osc2.stop(atTime + Math.max(0.3, dur * 0.9));
    }

    // 2) Warm low-passed harp/pad harmony on downbeats
    if (chordHzs && chordHzs.length) {
      const chordDur = Math.max(1.25, dur * 2.6);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1120, atTime);
      lp.connect(dest);

      chordHzs.forEach((hz, idx) => {
        const pOsc = ctx.createOscillator();
        pOsc.type = 'triangle';
        pOsc.frequency.setValueAtTime(hz, atTime);

        const pGain = ctx.createGain();
        const peak = idx === 0 ? 0.095 : 0.068;
        pGain.gain.setValueAtTime(0.0001, atTime);
        pGain.gain.linearRampToValueAtTime(peak, atTime + 0.09);
        pGain.gain.exponentialRampToValueAtTime(0.0001, atTime + chordDur);

        pOsc.connect(pGain);
        pGain.connect(lp);
        pOsc.start(atTime);
        pOsc.stop(atTime + chordDur + 0.05);
      });
    }
  }, []);

  // Fade out 30% Christmas BGM smoothly (used on win & unmount)
  const fadeOutBgm = useCallback((fadeSec = 0.42) => {
    bgmActiveRef.current = false;
    if (bgmTimerRef.current) {
      clearInterval(bgmTimerRef.current);
      bgmTimerRef.current = null;
    }
    const bgmGain = bgmGainRef.current;
    if (bgmGain) {
      try {
        const now = bgmGain.context.currentTime;
        bgmGain.gain.cancelScheduledValues(now);
        bgmGain.gain.setValueAtTime(Math.max(0.0001, bgmGain.gain.value), now);
        bgmGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // Ignore if AudioContext already closed
      }
    }
  }, []);

  // Magical ascending F-Major Christmas chime sound effect on EVERY correct letter tap!
  const playCorrectChime = useCallback(
    (stepIndex) => {
      const buses = ensureAudioBuses();
      if (!buses) return;
      const { ctx, sfxDest } = buses;
      const now = ctx.currentTime;
      const baseHz =
        CORRECT_CHIME_NOTES[
          Math.min(CORRECT_CHIME_NOTES.length - 1, Math.max(0, stepIndex))
        ];

      // Crisp warm bell fundamental + sparkling octave + crystal fifth sparkle
      const tones = [
        { hz: baseHz, delay: 0, peak: 0.24, decay: 0.55, type: 'sine' },
        { hz: baseHz * 1.5, delay: 0.045, peak: 0.11, decay: 0.44, type: 'sine' },
        { hz: baseHz * 2, delay: 0.07, peak: 0.13, decay: 0.48, type: 'triangle' },
        { hz: baseHz * 3, delay: 0.09, peak: 0.045, decay: 0.32, type: 'sine' },
      ];

      tones.forEach(({ hz, delay, peak, decay, type }) => {
        const t0 = now + delay;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(hz, t0);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

        osc.connect(g);
        g.connect(sfxDest);
        osc.start(t0);
        osc.stop(t0 + decay + 0.04);
      });
    },
    [ensureAudioBuses]
  );

  // Subtle device vibration + soft rounded wooden thud on wrong letter tap
  const playWrongFeedback = useCallback(() => {
    // Physical device vibration (Android Chrome/Edge + supported mobile browsers)
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([38, 28, 52]);
      }
    } catch {
      // Safe fallback on iOS Safari
    }

    const buses = ensureAudioBuses();
    if (!buses) return;
    const { ctx, sfxDest } = buses;
    const now = ctx.currentTime;

    // Gentle soft low marimba double-knock (clear, never harsh!)
    [
      { hz: 277.18, delay: 0, decay: 0.14 },
      { hz: 220.0, delay: 0.09, decay: 0.2 },
    ].forEach(({ hz, delay, decay }) => {
      const t0 = now + delay;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t0);
      osc.frequency.exponentialRampToValueAtTime(hz * 0.9, t0 + decay);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      osc.connect(lp);
      lp.connect(g);
      g.connect(sfxDest);
      osc.start(t0);
      osc.stop(t0 + decay + 0.04);
    });
  }, [ensureAudioBuses]);

  // Lush, joyful Christmas Winning Fanfare synced smoothly with "Congratulations!"
  const playWinFanfare = useCallback(() => {
    fadeOutBgm(0.38);

    const buses = ensureAudioBuses();
    if (!buses) return;
    const { ctx, sfxDest } = buses;
    const now = ctx.currentTime + 0.05;

    // 1) Sparkling golden harp/celesta ascending arpeggio (F Major 9)
    const arpeggio = [
      NOTE.F4,
      NOTE.A4,
      NOTE.C5,
      NOTE.F5,
      NOTE.G5,
      NOTE.A5,
      NOTE.C6,
      NOTE.F6,
    ];
    arpeggio.forEach((hz, idx) => {
      const t0 = now + idx * 0.072;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.17, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.95);

      osc.connect(g);
      g.connect(sfxDest);
      osc.start(t0);
      osc.stop(t0 + 1.0);
    });

    // 2) Radiant sustained golden bell celebration chord right at peak
    const chordStart = now + 0.56;
    const victoryChord = [
      { hz: NOTE.F4, peak: 0.14 },
      { hz: NOTE.A4, peak: 0.12 },
      { hz: NOTE.C5, peak: 0.14 },
      { hz: NOTE.E5, peak: 0.09 },
      { hz: NOTE.G5, peak: 0.1 },
      { hz: NOTE.C6, peak: 0.14 },
      { hz: NOTE.F6, peak: 0.15 },
    ];
    victoryChord.forEach(({ hz, peak }) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, chordStart);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, chordStart);
      g.gain.linearRampToValueAtTime(peak, chordStart + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, chordStart + 2.15);

      osc.connect(g);
      g.connect(sfxDest);
      osc.start(chordStart);
      osc.stop(chordStart + 2.2);
    });

    // 3) Shimmering silver Christmas sleigh-bell sparkle dust across the victory bloom
    const noiseBuf = getOrCreateNoiseBuffer(ctx, noiseBufRef);
    [0.12, 0.42, 0.62, 0.95].forEach((offset, i) => {
      const t0 = now + offset;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(5600 + i * 700, t0);
      bp.Q.setValueAtTime(2.6, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.055, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);

      src.connect(bp);
      bp.connect(g);
      g.connect(sfxDest);
      src.start(t0);
      src.stop(t0 + 0.38);
    });
  }, [ensureAudioBuses, fadeOutBgm]);

  // Start continuous 30%-volume Christmas vibe background song as soon as the Game Card opens!
  useEffect(() => {
    bgmActiveRef.current = true;
    bgmStepRef.current = 0;
    bgmNextTimeRef.current = 0;

    const pumpBgm = () => {
      if (!bgmActiveRef.current) return;
      const buses = ensureAudioBuses();
      if (!buses) return;
      const { ctx, bgmDest } = buses;
      if (ctx.state !== 'running') return;

      const lookAheadSec = 0.26;
      if (bgmNextTimeRef.current < ctx.currentTime) {
        bgmNextTimeRef.current = ctx.currentTime + 0.06;
      }

      while (bgmNextTimeRef.current < ctx.currentTime + lookAheadSec) {
        const step = BIRTHDAY_BGM_SCORE[bgmStepRef.current];
        scheduleBgmStep(ctx, bgmDest, step, bgmNextTimeRef.current);
        bgmNextTimeRef.current += step[2] * BGM_BEAT_SEC;
        bgmStepRef.current =
          (bgmStepRef.current + 1) % BIRTHDAY_BGM_SCORE.length;
      }
    };

    pumpBgm();
    bgmTimerRef.current = setInterval(pumpBgm, 110);

    return () => {
      fadeOutBgm(0.18);
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
      try {
        bgmGainRef.current?.disconnect();
        sfxGainRef.current?.disconnect();
      } catch {
        // Ignore disconnect errors on cleanup
      }
      bgmGainRef.current = null;
      sfxGainRef.current = null;
    };
  }, [ensureAudioBuses, scheduleBgmStep, fadeOutBgm]);

  // Unwrap sequence + smooth 91% -> 0% loading bar drain right as the Game Card settles!
  useEffect(() => {
    schedule(() => setBackdropActive(true), 220);
    schedule(() => setUnwrapDone(true), 1300);

    let rafId = 0;
    const drainDelay = schedule(() => {
      setBarPercent(0);
      const drainStart = performance.now();
      const drainDuration = 840;

      const stepDrain = (now) => {
        const t = Math.min(1, (now - drainStart) / drainDuration);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplayPercent(Math.round(91 * (1 - eased)));
        if (t < 1) {
          rafId = requestAnimationFrame(stepDrain);
        } else {
          setDisplayPercent(0);
          setStage('playing');
          // Subtle inviting golden wave across tiles when ready to tap!
          setReadyPulse(true);
          schedule(() => setReadyPulse(false), 950);
        }
      };
      rafId = requestAnimationFrame(stepDrain);
    }, 920);

    return () => {
      clearTimeout(drainDelay);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [schedule]);

  // Exact 720x1280 object-cover coordinate mapping for Green Gift Box origin & Game Card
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

      const maxW = rect.width * 0.92;
      const maxH = rect.height * 0.84;
      const aspect = GAME_CARD_RECT.w / GAME_CARD_RECT.h;
      let cardW = Math.min(GAME_CARD_RECT.w * scale, maxW);
      let cardH = cardW / aspect;
      if (cardH > maxH) {
        cardH = maxH;
        cardW = cardH * aspect;
      }

      setLayout({
        scale,
        cardW,
        cardH,
        greenBox: mapRect(GREEN_BOX_RECT),
        gameCard: {
          left: `${(rect.width - cardW) / 2}px`,
          top: `${(rect.height - cardH) / 2}px`,
          width: `${cardW}px`,
          height: `${cardH}px`,
        },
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

  const handleTileTap = useCallback(
    (tile, e) => {
      if (e) e.stopPropagation();
      // Keep audio context awake on every tap (especially helpful on iOS Safari)
      ensureAudioBuses();

      if (stageRef.current !== 'playing') return;
      if (matchedIds.includes(tile.id) || wrongId === tile.id) return;

      const expectedLetter = targetLetters[matchedIds.length];

      if (tile.letter === expectedLetter) {
        const stepIdx = matchedIds.length;
        const nextMatched = [...matchedIds, tile.id];
        const nextPct = Math.round(
          (nextMatched.length / targetLetters.length) * 100
        );

        playCorrectChime(stepIdx);
        setMatchedIds(nextMatched);
        setRecentCorrectId(tile.id);
        setBarPercent(nextPct);
        setDisplayPercent(nextPct);

        schedule(() => {
          setRecentCorrectId((prev) => (prev === tile.id ? null : prev));
        }, 560);

        // Full word S -> E -> W -> M -> I -> N -> I completed!
        if (nextMatched.length === targetLetters.length) {
          onWinTapRef.current?.();
          setStage('wonBoxesOut');
          // Let final 'I' & 100% bar register briefly, then hide all 20 boxes & play smooth winning fanfare!
          schedule(() => {
            setStage('congrats');
            playWinFanfare();
          }, 580);
          // Smoothly fade & scale out Game Card after the winning celebration resolves, then start 10C.mp4!
          schedule(() => {
            setStage('exiting');
          }, 3150);
          schedule(() => {
            onGameWonRef.current?.();
          }, 3690);
        }
      } else {
        // Wrong letter tapped: vibrate ONLY the wrong red box (+ gentle haptic + soft bump sound),
        // reveal its letter clearly, then flip ALL open boxes back & reset loading bar to 0%!
        playWrongFeedback();
        setWrongId(tile.id);
        setStage('wrongPause');

        schedule(() => {
          setWrongId(null);
          setMatchedIds([]);
          setBarPercent(0);
          setDisplayPercent(0);
          setStage('playing');
        }, 820);
      }
    },
    [
      matchedIds,
      wrongId,
      targetLetters,
      ensureAudioBuses,
      playCorrectChime,
      playWrongFeedback,
      playWinFanfare,
      schedule,
    ]
  );

  const s = layout?.scale ?? 0.55;
  const cardScale = (layout?.cardW ?? 340) / 340;
  const activeDots =
    stage === 'introDrain'
      ? Math.round((displayPercent / 100) * targetLetters.length)
      : matchedIds.length;
  const boxesHidden = stage === 'congrats' || stage === 'exiting';

  return (
    <div
      ref={wrapRef}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className={`absolute inset-0 z-20 overflow-hidden select-none transition-opacity duration-[540ms] ease-out ${
        stage === 'exiting' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Cozy Softly-Blurred Warm Room Backdrop behind Game Card */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transform-gpu transition-all duration-[780ms] ease-out ${
          backdropActive
            ? 'backdrop-blur-[6px] bg-black/26 opacity-100'
            : 'backdrop-blur-0 bg-black/0 opacity-0'
        }`}
      />

      {/* 1) In-Place Green Gift Box Tap + Unwrap Animation right at its exact 10.mp4 coordinates */}
      {layout && !unwrapDone && (
        <div
          style={layout.greenBox}
          className="pointer-events-none absolute z-20"
        >
          {/* Golden-emerald tap ripple */}
          <span
            aria-hidden="true"
            className="animate-red-tap-ripple absolute left-1/2 top-1/2 -ml-10 -mt-10 h-20 w-20 rounded-full border-2 border-[#FFE6A1] shadow-[0_0_24px_rgba(110,231,183,0.85)]"
          />

          {/* Radiant golden-emerald light burst pouring out of the unwrapping Green Gift Box */}
          <div
            aria-hidden="true"
            style={{
              background:
                'radial-gradient(circle, rgba(255,248,210,0.96) 0%, rgba(110,231,183,0.62) 38%, rgba(245,198,94,0) 74%)',
            }}
            className="animate-red-light-bloom absolute -inset-10 rounded-full"
          />

          {/* Magical golden & emerald sparkles rising from the open box */}
          {GREEN_SPARKLES.map((sp, idx) => (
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
              className={`animate-red-sparkle absolute rounded-full ${
                sp.gold
                  ? 'bg-[#FFF6D4] shadow-[0_0_10px_#FFD670,0_0_18px_#F5A623]'
                  : 'bg-[#D1FAE5] shadow-[0_0_10px_#6EE7B7,0_0_16px_#10B981]'
              }`}
            />
          ))}

          {/* Whole Green Gift Box wrapper with cute tap-squash bounce */}
          <div className="animate-red-box-tap relative h-full w-full">
            <img
              src={greenBaseSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                top: `${GREEN_LID_H_RATIO * 100}%`,
                height: `${(1 - GREEN_LID_H_RATIO) * 100}%`,
              }}
              className="animate-red-base-out absolute inset-x-0 w-full block"
            />
            <img
              src={greenLidSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                top: 0,
                height: `${GREEN_LID_H_RATIO * 100}%`,
              }}
              className="animate-red-lid-unwrap absolute inset-x-0 w-full block"
            />
          </div>
        </div>
      )}

      {/* 2) Interactive Christmas Game Card emerging out of the unwrapped Green Gift Box */}
      {layout && (
        <div
          style={layout.gameCard}
          className={`absolute z-30 transition-transform duration-[540ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            unwrapDone
              ? stage === 'exiting'
                ? 'scale-[0.88]'
                : 'scale-100'
              : 'animate-red-card-emerge'
          }`}
        >
          <div className="relative h-full w-full">
            {/* Exact Forest-Green & Gold Cake Game Card Artwork Base */}
            <img
              src={cardBaseSrc}
              alt="Surprise Mini Game"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full block drop-shadow-[0_18px_40px_rgba(0,0,0,0.65)]"
            />

            {/* Live Percentage Text (drains 91% -> 0%, then fills 0% -> 100% as SEWMINI is found!) */}
            <div
              style={{
                left: '73.2%',
                top: '17.6%',
                width: '13.5%',
                height: '4.1%',
              }}
              className="pointer-events-none absolute z-10 flex items-center justify-start"
            >
              <span
                style={{
                  fontSize: `${Math.max(13, Math.round(18.5 * cardScale))}px`,
                  textShadow: '0 0 10px rgba(255, 214, 92, 0.72)',
                }}
                className="font-poppins font-bold tabular-nums leading-none text-[#FFE36B]"
              >
                {displayPercent}%
              </span>
            </div>

            {/* Live Golden Diagonal-Striped Loading Bar inside the Capsule */}
            <div
              style={{
                left: '23.85%',
                top: '23.16%',
                width: '52.72%',
                height: '2.22%',
              }}
              className="pointer-events-none absolute z-10 overflow-hidden rounded-full"
            >
              <div
                style={{
                  width: `${Math.max(0, Math.min(100, barPercent))}%`,
                  transition:
                    stage === 'introDrain'
                      ? 'width 840ms cubic-bezier(0.22, 1, 0.36, 1)'
                      : 'width 400ms cubic-bezier(0.22, 1, 0.36, 1)',
                  boxShadow:
                    barPercent > 0
                      ? '0 0 12px rgba(255, 214, 90, 0.85), inset 0 1px 2px rgba(255, 255, 255, 0.65)'
                      : 'none',
                }}
                className="game-bar-stripes h-full rounded-full"
              />
            </div>

            {/* 7 Live Golden Progress Dots beneath Loading Bar (1 per letter of S-E-W-M-I-N-I) */}
            <div
              style={{
                left: '32.4%',
                top: '27.15%',
                width: '33.8%',
                height: '2.0%',
              }}
              className="pointer-events-none absolute z-10 flex items-center justify-between px-1"
            >
              {targetLetters.map((_, dotIdx) => {
                const lit = dotIdx < activeDots;
                return (
                  <span
                    key={dotIdx}
                    style={{
                      width: `${Math.max(6, Math.round(8.5 * cardScale))}px`,
                      height: `${Math.max(6, Math.round(8.5 * cardScale))}px`,
                      boxShadow: lit
                        ? '0 0 9px rgba(255, 224, 110, 0.95)'
                        : 'none',
                    }}
                    className={`rounded-full transition-all duration-300 ${
                      lit
                        ? 'scale-110 bg-gradient-to-b from-[#FFF7C2] via-[#FFD85A] to-[#D98E16]'
                        : 'scale-90 bg-[#0A4716] border border-[#F5C65E]/30'
                    }`}
                  />
                );
              })}
            </div>

            {/* 20 Interactive Red Square Boxes (4 columns x 5 rows) — Smoothly hide upon Winning! */}
            <div
              style={{
                left: '10.45%',
                top: '30.44%',
                width: '79.92%',
                height: '63.50%',
              }}
              className="absolute z-20"
            >
              <div
                style={{
                  gap: `${Math.max(4, Math.round(5.5 * cardScale))}px`,
                }}
                className={`grid h-full w-full grid-cols-4 grid-rows-5 transition-all duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  boxesHidden
                    ? 'opacity-0 scale-[0.84] pointer-events-none'
                    : 'opacity-100 scale-100'
                }`}
              >
                {FIXED_TILES.map((tile) => {
                  const isMatched = matchedIds.includes(tile.id);
                  const isWrong = wrongId === tile.id;
                  const isFlipped = isMatched || isWrong;
                  const justMatched = recentCorrectId === tile.id;
                  const rowIdx = Math.floor(tile.id / 4);
                  const colIdx = tile.id % 4;

                  return (
                    <button
                      key={tile.id}
                      type="button"
                      aria-label={`Box ${tile.id + 1}`}
                      onClick={(e) => handleTileTap(tile, e)}
                      style={
                        readyPulse
                          ? { animationDelay: `${(rowIdx + colIdx) * 45}ms` }
                          : undefined
                      }
                      className={`game-tile-perspective relative h-full w-full focus:outline-none ${
                        stage === 'playing' && !isFlipped
                          ? 'cursor-pointer active:scale-[0.92] transition-transform duration-120'
                          : 'cursor-default'
                      } ${isWrong ? 'animate-tile-wrong' : ''} ${
                        readyPulse ? 'animate-tile-ready-pulse' : ''
                      }`}
                    >
                      {/* Golden burst ring flash when a correct letter is revealed! */}
                      {justMatched && (
                        <span
                          aria-hidden="true"
                          className="animate-tile-correct-ring pointer-events-none absolute -inset-1 z-30 rounded-[18%] border-2 border-[#FFF1A8] shadow-[0_0_18px_rgba(255,222,102,0.9)]"
                        />
                      )}

                      <div
                        className={`game-tile-inner relative h-full w-full ${
                          isFlipped ? 'is-flipped' : ''
                        }`}
                      >
                        {/* Front Side: Exact Crimson Golden-Bordered Snowflake Square Box */}
                        <div className="game-tile-face absolute inset-0 overflow-hidden rounded-[14%]">
                          <img
                            src={tileFrontSrc}
                            alt=""
                            aria-hidden="true"
                            draggable={false}
                            className="h-full w-full object-fill block"
                          />
                        </div>

                        {/* Opposite Side: Revealed Single Letter */}
                        <div
                          style={{
                            borderRadius: '14%',
                            border: `${Math.max(1.8, 2.2 * cardScale).toFixed(1)}px solid ${
                              isWrong ? '#FCA5A5' : '#FCE08A'
                            }`,
                            background: isWrong
                              ? 'radial-gradient(circle at 50% 28%, #8F1B1B 0%, #590A0A 62%, #360404 100%)'
                              : 'radial-gradient(circle at 50% 25%, #FFF8E3 0%, #F7DF9E 58%, #DFA73C 100%)',
                            boxShadow: isWrong
                              ? '0 0 14px rgba(248, 113, 113, 0.72), inset 0 1px 2px rgba(255,255,255,0.4)'
                              : '0 0 16px rgba(255, 218, 112, 0.78), inset 0 1.5px 2px rgba(255,255,255,0.85)',
                          }}
                          className="game-tile-face game-tile-back absolute inset-0 flex items-center justify-center overflow-hidden"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-1 top-0.5 h-[32%] rounded-t-[10px] bg-gradient-to-b from-white/40 to-transparent"
                          />
                          <span
                            style={{
                              fontSize: `${Math.max(20, Math.round(30 * cardScale))}px`,
                              textShadow: isWrong
                                ? '0 1px 4px rgba(0, 0, 0, 0.65)'
                                : '0 1px 2px rgba(255, 255, 255, 0.6)',
                            }}
                            className={`relative z-10 font-poppins font-bold leading-none ${
                              isWrong ? 'text-[#FEE2E2]' : 'text-[#241304]'
                            }`}
                          >
                            {tile.letter}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Win State: Glowing Golden "Congratulations!" Celebration Appears Where Boxes Were */}
              {boxesHidden && (
                <div className="animate-congrats-pop pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                  {/* Radiant golden celebration halo */}
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255, 224, 118, 0.28) 0%, rgba(245, 184, 65, 0.08) 46%, rgba(1, 37, 0, 0) 74%)',
                    }}
                    className="absolute inset-4 rounded-full"
                  />

                  {/* Golden sparkle crown icon */}
                  <div
                    style={{
                      fontSize: `${Math.max(24, Math.round(34 * cardScale))}px`,
                      filter: 'drop-shadow(0 0 12px rgba(255, 224, 110, 0.9))',
                    }}
                    className="relative z-10 mb-2 leading-none text-[#FFE680]"
                  >
                    ✦
                  </div>

                  <h2
                    style={{
                      fontSize: `${Math.max(22, Math.round(30 * cardScale))}px`,
                      textShadow:
                        '0 0 18px rgba(255, 214, 96, 0.78), 0 2px 6px rgba(0, 18, 0, 0.85)',
                    }}
                    className="relative z-10 font-card-serif font-bold tracking-[0.03em] text-[#FFE891]"
                  >
                    Congratulations!
                  </h2>

                  {/* Spelled-out winning name in radiant golden pills */}
                  <div className="relative z-10 mt-4 flex items-center justify-center gap-1.5">
                    {targetLetters.map((ch, idx) => (
                      <span
                        key={idx}
                        style={{
                          width: `${Math.max(24, Math.round(30 * cardScale))}px`,
                          height: `${Math.max(28, Math.round(34 * cardScale))}px`,
                          fontSize: `${Math.max(13, Math.round(16 * cardScale))}px`,
                          boxShadow:
                            '0 0 12px rgba(255, 214, 96, 0.6), inset 0 1px 1px rgba(255,255,255,0.75)',
                        }}
                        className="flex items-center justify-center rounded-lg border border-[#FFF2BD]/85 bg-gradient-to-b from-[#FCE4A6] via-[#E6B54F] to-[#C28524] font-poppins font-bold text-[#241304]"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>

                  <p
                    style={{
                      fontSize: `${Math.max(11, Math.round(13.5 * cardScale))}px`,
                      textShadow: '0 1px 4px rgba(0, 16, 0, 0.9)',
                    }}
                    className="relative z-10 mt-4 font-poppins font-medium tracking-[0.02em] text-[#FDECC0]/90"
                  >
                    Unlocking your surprise…
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
