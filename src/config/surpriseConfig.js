/**
 * ============================================================
 *  SURPRISE PAGE PERSONALIZATION CONFIG
 *  Edit the text below to customize her surprise in seconds!
 *  Put your vertical 9:16 video at:  public/video/surprise.mp4
 * ============================================================
 */
export const SURPRISE_CONFIG = {
  // Her name (shown on the envelope & love letter)
  herName: 'My Love',

  // Your name / signature at the end of the love letter
  yourName: 'Yours Forever',

  // Small eyebrow above the headline
  eyebrow: 'A Little Surprise For You',

  // Envelope headline before she taps to open
  envelopeTitle: 'Made Just For You',
  envelopeSubtitle:
    'Put your volume up, relax, and tap below to open something I made for you.',

  // Pre-launch Unlock Countdown Screen (opens before loading-page.mp4)
  // Currently set to 2 minutes (120s) from page load; once it reaches 00:00:00:00,
  // it plays the icy unlock animation and moves directly into the loading page!
  // Tip: to lock to a fixed date/time later, set targetIso (e.g. '2026-12-25T00:00:00+05:30').
  unlockBgSrc: '/images/unlock-bg.jpg?v=6',
  unlockCakeSrc: '/images/unlock-cake.png?v=5',
  unlockJackSrc: '/images/unlock-jack.png?v=6',
  unlockJackEyesSrc: '/images/unlock-jack-eyes.png?v=8',
  unlockBoxFrameSrcs: [
    '/images/unlock-box-0.png?v=5',
    '/images/unlock-box-1.png?v=5',
    '/images/unlock-box-2.png?v=5',
    '/images/unlock-box-3.png?v=5',
  ],
  unlockCountdown: {
    durationSeconds: 60,
    targetIso: null,
  },

  // Untouched original videos (hardware-decoded onto 60/120Hz canvas — zero lag, zero brightness filters)
  loadingVideoSrc: '/video/loading-page.mp4',
  video1Src: '/video/01.mp4',
  video2Src: '/video/02.mp4?v=2',
  video3Src: '/video/03.mp4?v=2',
  video4Src: '/video/04.mp4?v=2',
  video5Src: '/video/05.mp4',
  video6Src: '/video/06.mp4',
  video7Src: '/video/07.mp4',
  video8Src: '/video/08.mp4',
  video9Src: '/video/09.mp4',
  video10Src: '/video/10.mp4',
  video10ASrc: '/video/10A.mp4',
  video10BSrc: '/video/10B.mp4',
  video10BPosterSrc: '/images/10b-poster.jpg',
  video10BRedLidSrc: '/images/10b-red-lid.png',
  video10BRedBaseSrc: '/images/10b-red-base.png',
  video10CSrc: '/video/10C.mp4',
  // Green Gift Box mini-game card (unwraps from Green Box on 10.mp4 -> win unlocks 10C.mp4!)
  video10CGreenLidSrc: '/images/10c-green-lid.png',
  video10CGreenBaseSrc: '/images/10c-green-base.png',
  gameCardBaseSrc: '/images/game-card-base.png',
  gameTileFrontSrc: '/images/game-tile-front.png',
  gameTargetWord: 'SEWMINI',
  // 10C.mp4 plays first 8.0s then freezes seamlessly into the live countdown + animated gift overlay
  video10CFreezeAtSec: 8.0,
  video10CRevealLeadSec: 0.35,
  video10CCountdownBgSrc: '/images/10c-countdown-bg.png',
  video10CGiftBgSrc: '/images/10c-gift-bg.png',
  video10CGiftSrc: '/images/10c-gift.png',
  video10CHatBgSrc: '/images/10c-hat-bg.png',
  video10CHatSrc: '/images/10c-hat.png',
  video10CCountdown: {
    month: 12,
    day: 28,
    hour: 19,
    minute: 0,
    utcOffset: '+05:30',
  },
  // Video own audio levels: 02 = 40%, 03 = 25%, 04 = 20%, 05..10 = 100%
  video2Volume: 0.4,
  video3Volume: 0.25,
  video4Volume: 0.2,
  video5Volume: 1.0,
  video6Volume: 1.0,
  video7Volume: 1.0,
  video8Volume: 1.0,
  video9Volume: 1.0,
  video10Volume: 1.0,
  // 10.mp4 pauses cleanly on its final frame for 8 seconds after each play before looping again
  video10LoopPauseMs: 8000,

  // Parallel storytelling background voice audios
  // 01-audio = 50% (0.5), 02-audio auto-plays 3s after 01-audio ends at 60% (0.6)
  bgAudioSrc: '/Audio/01-audio.wav',
  bgAudioVolume: 0.5,
  bgAudio2Src: '/Audio/02-audio.m4a',
  bgAudio2DelayMs: 3000,
  bgAudio2Volume: 0.6,

  // Lightweight 252-frame reverse-scrub set (28 per video — zero bandwidth contention with live videos)
  framesBasePath: '/frames',
  frameCount: 252,
  clipCount: 9,
  frameExt: 'jpg',

  // Scroll playback mode (no on-screen selector shown):
  // - 'autoPlayThenReverse': First scroll locks scrolling & auto-plays full video + sound;
  //   once ended, reverse scrolling smoothly scrubs backward/forward through all 120 frames.
  // - 'pureScrollScrub': Continuous 120-frame forward/reverse scroll scrubbing at all times.
  scrollMode: 'autoPlayThenReverse',

  // Title shown softly over the video header
  videoCaption: 'Our Little Story',

  // Loading screen text (shown with your glowing blue snowflake)
  loaderTitle: 'For You',
  loaderSteps: [
    { threshold: 0, label: 'Preparing your surprise…' },
    { threshold: 42, label: 'Adding a little starlight…' },
    { threshold: 78, label: 'Ready to open' },
  ],

  // Heartfelt letter inside the swipe-up Love Note sheet
  letterTitle: 'A Note For You',
  letterDate: 'Always & Forever',
  letterParagraphs: [
    'Every single moment with you means more to me than words can ever really capture, so I put a piece of my heart into this video just for you.',
    'Thank you for being my favorite smile, my calmest place, and the brightest part of every single day.',
    'No matter where life takes us, I hope you always know how deeply you are loved.',
  ],

  // Swipeable little memory pills inside the Love Note sheet
  littleThings: [
    { title: 'My Favorite Sound', text: 'Your laugh when you least expect it' },
    { title: 'My Favorite Place', text: 'Right next to you, anywhere in the world' },
    { title: 'My Promise', text: 'To keep choosing you, every single day' },
  ],
};
