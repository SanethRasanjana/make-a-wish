import React, { useMemo, useState } from 'react';
import UnlockCountdownScreen from './components/UnlockCountdownScreen';
import LoadingScreen from './components/LoadingScreen';
import VideoSurpriseStage from './components/VideoSurpriseStage';
import { useFrameSequence } from './hooks/useFrameSequence';
import { useSmartPreloader } from './hooks/useSmartPreloader';
import { SURPRISE_CONFIG } from './config/surpriseConfig';

const VIDEOS = [
  { src: SURPRISE_CONFIG.video1Src, volume: 1.0 },
  { src: SURPRISE_CONFIG.video2Src, volume: SURPRISE_CONFIG.video2Volume },
  { src: SURPRISE_CONFIG.video3Src, volume: SURPRISE_CONFIG.video3Volume },
  { src: SURPRISE_CONFIG.video4Src, volume: SURPRISE_CONFIG.video4Volume },
  {
    src: SURPRISE_CONFIG.video5Src,
    volume: SURPRISE_CONFIG.video5Volume,
    // Pre-start 05.mp4 early so hardware decoder spins up with zero freeze,
    // then dissolve smoothly ONLY once 05.mp4 is actively moving on its matched frame!
    overlapSec: 0.28,
    dissolveMs: 160,
    startOffset: 0,
    waitUntilMoving: true,
    movingThresholdSec: 0.035,
  },
  {
    src: SURPRISE_CONFIG.video6Src,
    volume: SURPRISE_CONFIG.video6Volume,
    // Pre-start 06.mp4 silently at 0.24s left so hardware decoder spins up with zero lag,
    // then dissolve right when 05.mp4 hits its exact matched pose (0.125s left <-> 06 ~0.08-0.12s, MAE 6.39)
    overlapSec: 0.24,
    mergeAtRemainingSec: 0.125,
    dissolveMs: 110,
    startOffset: 0,
    waitUntilMoving: true,
    movingThresholdSec: 0.04,
  },
  {
    src: SURPRISE_CONFIG.video7Src,
    volume: SURPRISE_CONFIG.video7Volume,
    // Zero-lag lockstep merge matched with 06.mp4 end (06 0.08-0.12s left <-> 07 0.00-0.08s, MAE 4.25)
    overlapSec: 0.22,
    mergeAtRemainingSec: 0.115,
    dissolveMs: 110,
    startOffset: 0,
    waitUntilMoving: true,
    movingThresholdSec: 0.035,
  },
  {
    src: SURPRISE_CONFIG.video8Src,
    volume: SURPRISE_CONFIG.video8Volume,
    // Zero-lag lockstep merge matched with 07.mp4 end (07 0.04-0.08s left <-> 08 0.04-0.12s, MAE 5.35)
    overlapSec: 0.22,
    mergeAtRemainingSec: 0.095,
    dissolveMs: 110,
    startOffset: 0,
    waitUntilMoving: true,
    movingThresholdSec: 0.04,
  },
  {
    src: SURPRISE_CONFIG.video9Src,
    volume: SURPRISE_CONFIG.video9Volume,
    // Peak hug frame match across full 08.mp4 timeline: 08 t=9.75-9.79s (0.24-0.28s left) <-> 09 t=0.00-0.04s
    overlapSec: 0.32,
    mergeAtRemainingSec: 0.27,
    dissolveMs: 240,
    startOffset: 0,
    waitUntilMoving: true,
    movingThresholdSec: 0.02,
  },
  {
    src: SURPRISE_CONFIG.video10Src,
    volume: SURPRISE_CONFIG.video10Volume,
    // Looping finale merged seamlessly from 09.mp4 end (09 0.04-0.125s left <-> 10 0.00-0.04s, MAE 8.00)
    overlapSec: 0.24,
    mergeAtRemainingSec: 0.125,
    dissolveMs: 140,
    startOffset: 0,
    waitUntilMoving: true,
    movingThresholdSec: 0.03,
    loop: true,
    loopPauseMs: SURPRISE_CONFIG.video10LoopPauseMs,
  },
];

export default function App() {
  const hasUnlockCountdown = Boolean(SURPRISE_CONFIG.unlockCountdown);
  const [unlockVisible, setUnlockVisible] = useState(hasUnlockCountdown);
  const [loaderVisible, setLoaderVisible] = useState(!hasUnlockCountdown);
  // Mount the 12-video stage ONLY AFTER the loading -> landing transition completes
  // so ZERO video decoders spawn during the 120Hz portal transition (100% zero frame drops!)
  const [stageMounted, setStageMounted] = useState(!hasUnlockCountdown);
  const [landingRevealing, setLandingRevealing] = useState(false);
  const [posterReady, setPosterReady] = useState(false);

  const firstFrameUrl = `${SURPRISE_CONFIG.framesBasePath}/frame_001.${SURPRISE_CONFIG.frameExt}`;

  // Hybrid Smart Sequential Preloader: silently warms disk cache 1-file-at-a-time during Lock & Loading pages
  // (zero GPU/FPS drop, zero RAM spike on low-end phones, zero mid-story buffering on slow networks!)
  const essentialUrls = useMemo(
    () => [
      SURPRISE_CONFIG.loadingVideoSrc,
      firstFrameUrl,
      SURPRISE_CONFIG.bgAudioSrc,
      SURPRISE_CONFIG.bgAudio2Src,
      SURPRISE_CONFIG.video1Src,
      SURPRISE_CONFIG.video2Src,
    ],
    [firstFrameUrl]
  );

  const backgroundUrls = useMemo(
    () => [
      SURPRISE_CONFIG.video3Src,
      SURPRISE_CONFIG.video4Src,
      SURPRISE_CONFIG.video5Src,
      SURPRISE_CONFIG.video6Src,
      SURPRISE_CONFIG.video7Src,
      SURPRISE_CONFIG.video8Src,
      SURPRISE_CONFIG.video9Src,
      SURPRISE_CONFIG.video10Src,
      SURPRISE_CONFIG.video10CGreenLidSrc,
      SURPRISE_CONFIG.video10CGreenBaseSrc,
      SURPRISE_CONFIG.gameCardBaseSrc,
      SURPRISE_CONFIG.gameTileFrontSrc,
      SURPRISE_CONFIG.video10BRedLidSrc,
      SURPRISE_CONFIG.video10BRedBaseSrc,
      SURPRISE_CONFIG.video10BPosterSrc,
      SURPRISE_CONFIG.video10ASrc,
      SURPRISE_CONFIG.video10CSrc,
      SURPRISE_CONFIG.video10BSrc,
    ],
    []
  );

  const { essentialReady } = useSmartPreloader({
    essentialUrls,
    backgroundUrls,
    enabled: true,
  });

  const { framesRef, firstFrameReady } = useFrameSequence({
    basePath: SURPRISE_CONFIG.framesBasePath,
    frameCount: stageMounted ? SURPRISE_CONFIG.frameCount : 0,
    ext: SURPRISE_CONFIG.frameExt,
  });

  return (
    <div className="h-[100dvh] w-full bg-black flex items-center justify-center overflow-hidden">
      {/* Pure Mobile Resolution Viewport (100% edge-to-edge on iPhone 15 Pro, centered 393x852 on desktop) */}
      <div className="relative h-full w-full sm:max-w-[393px] sm:max-h-[852px] sm:rounded-[32px] sm:border sm:border-white/[0.08] overflow-hidden bg-black text-[#F8F6F9]">
        {/* Lightweight Pre-Decoded Frame 1 Moon Backdrop — drives the 120Hz zero-drop portal reveal! */}
        {(loaderVisible || landingRevealing || stageMounted) && (
          <div
            className={`absolute inset-0 z-0 overflow-hidden bg-black ${
              landingRevealing ? 'animate-landing-emerge' : 'opacity-100'
            }`}
          >
            <img
              src={firstFrameUrl}
              alt=""
              aria-hidden="true"
              decoding="async"
              onLoad={() => setPosterReady(true)}
              className="h-full w-full object-cover block"
            />
          </div>
        )}

        {/* Full Story Stage: Mounts seamlessly right after the 1350ms portal transition finishes (0px shift, zero flash!) */}
        {stageMounted && (
          <div
            className={`absolute inset-0 z-10 pointer-events-auto ${
              firstFrameReady ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <VideoSurpriseStage
              videos={VIDEOS}
              whiteGiftVideoSrc={SURPRISE_CONFIG.video10ASrc}
              redGiftVideoSrc={SURPRISE_CONFIG.video10BSrc}
              greenGiftVideoSrc={SURPRISE_CONFIG.video10CSrc}
              bgAudioSrc={SURPRISE_CONFIG.bgAudioSrc}
              bgAudioVolume={SURPRISE_CONFIG.bgAudioVolume}
              bgAudio2Src={SURPRISE_CONFIG.bgAudio2Src}
              bgAudio2DelayMs={SURPRISE_CONFIG.bgAudio2DelayMs}
              bgAudio2Volume={SURPRISE_CONFIG.bgAudio2Volume}
              framesRef={framesRef}
              frameCount={SURPRISE_CONFIG.frameCount}
              firstFrameReady={firstFrameReady}
              scrollMode={SURPRISE_CONFIG.scrollMode}
            />
          </div>
        )}

        {/* Opening Splash: Pre-buffered loading-page.mp4 -> waits gently only if slow network needs essential pack */}
        <LoadingScreen
          videoSrc={SURPRISE_CONFIG.loadingVideoSrc}
          isVisible={loaderVisible}
          prewarm={unlockVisible}
          readyToFinish={posterReady && essentialReady}
          onExiting={() => setLandingRevealing(true)}
          onComplete={() => {
            setStageMounted(true);
            setLoaderVisible(false);
          }}
        />

        {/* Pre-Launch Live-Wallpaper Unlock Countdown (2 min -> icy unlock bloom -> loading-page.mp4) */}
        {unlockVisible && (
          <UnlockCountdownScreen
            bgSrc={SURPRISE_CONFIG.unlockBgSrc}
            cakeSrc={SURPRISE_CONFIG.unlockCakeSrc}
            jackSrc={SURPRISE_CONFIG.unlockJackSrc}
            jackEyesSrc={SURPRISE_CONFIG.unlockJackEyesSrc}
            boxFrameSrcs={SURPRISE_CONFIG.unlockBoxFrameSrcs}
            countdownConfig={SURPRISE_CONFIG.unlockCountdown}
            onUnlockStart={() => setLoaderVisible(true)}
            onUnlockComplete={() => setUnlockVisible(false)}
          />
        )}
      </div>
    </div>
  );
}
