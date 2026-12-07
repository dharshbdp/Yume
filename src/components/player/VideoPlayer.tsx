import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  AlertCircle, 
  ExternalLink, 
  Play, 
  Pause, 
  SkipForward, 
  Volume2, 
  Volume1, 
  VolumeX, 
  Maximize, 
  Minimize, 
  Tv, 
  Gauge,
  Captions,
  CaptionsOff
} from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { useStorage } from '../../context/StorageContext';
import { useAuth } from '../../context/AuthContext';
import { recordTelemetryEvent, recordBehaviouralEvent } from '../../engine/telemetry';
import {
  loadCaptionsPreference,
  saveCaptionsPreference,
  applyIframeCaptions,
} from '../../utils/playerCaptions';

interface VideoPlayerProps {
  videoId: string;
  onEnded?: () => void;
  isTheaterMode?: boolean;
  onToggleTheater?: () => void;
  onNextVideo?: () => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
  isActive?: boolean;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

function formatTime(sec: number): string {
  if (isNaN(sec) || sec < 0) return '0:00';
  const totalSec = Math.floor(sec);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const sStr = s < 10 ? `0${s}` : `${s}`;
  if (h > 0) {
    const mStr = m < 10 ? `0${m}` : `${m}`;
    return `${h}:${mStr}:${sStr}`;
  }
  return `${m}:${sStr}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ 
  videoId, 
  onEnded, 
  isTheaterMode = false, 
  onToggleTheater, 
  onNextVideo,
  onFullscreenChange,
  isActive = true,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const playerInstanceRef = useRef<any>(null);

  const { 
    currentVideo,
    isPlaying,
    setIsPlaying, 
    playerRef, 
    resumePosition, 
    currentTime,
    setCurrentTime, 
    duration,
    setDuration,
  } = usePlayer();

  const { savePlaybackPosition } = useStorage();
  const { user } = useAuth();
  const accountId = user?.id || 'guest';

  const [isReady, setIsReady] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Custom Controls State
  const [volume, setVolume] = useState<number>(100);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() => loadCaptionsPreference());
  const [showControls, setShowControls] = useState<boolean>(true);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState<boolean>(false);
  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [scrubPosPct, setScrubPosPct] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPosPct, setHoverPosPct] = useState<number | null>(null);
  const [centerSplash, setCenterSplash] = useState<'play' | 'pause' | null>(null);

  const dwellSecondsRef = useRef(0);
  const hasStartedRef = useRef(false);
  const hasCompletedRef = useRef(false);
  const isPlayingRef = useRef(false);
  const wasPausedRef = useRef(false);
  const lastCurrentTimeRef = useRef(0);
  const lastProgressPctRef = useRef(0);
  const isSeekingRef = useRef(false);
  const isInitialAutoplayRef = useRef(true);
  const captionsEnabledRef = useRef(captionsEnabled);
  const isScrubbingRef = useRef(isScrubbing);
  const showSpeedMenuRef = useRef(showSpeedMenu);
  const showControlsRef = useRef(showControls);
  const isFullscreenRef = useRef(isFullscreen);
  const lastPointerTypeRef = useRef<string>('mouse');
  const controlsVisibleOnPointerDownRef = useRef<boolean>(true);
  const [isTouchInput, setIsTouchInput] = useState<boolean>(false);
  const controlsTimeoutRef = useRef<any>(null);

  const lockLandscapeOrientation = useCallback(() => {
    const isMobile =
      window.innerWidth <= 1024 ||
      window.matchMedia?.('(pointer: coarse)').matches;
    if (!isMobile) return;
    try {
      const lockFn = (window.screen?.orientation as any)?.lock;
      if (typeof lockFn === 'function') {
        lockFn.call(window.screen.orientation, 'landscape')?.catch?.(() => {});
      }
    } catch {
      // Ignore orientation lock failures on unsupported browsers (e.g. iOS Safari)
    }
  }, []);

  useEffect(() => {
    captionsEnabledRef.current = captionsEnabled;
  }, [captionsEnabled]);

  useEffect(() => {
    isScrubbingRef.current = isScrubbing;
  }, [isScrubbing]);

  useEffect(() => {
    showSpeedMenuRef.current = showSpeedMenu;
  }, [showSpeedMenu]);

  useEffect(() => {
    showControlsRef.current = showControls;
  }, [showControls]);

  useEffect(() => {
    isFullscreenRef.current = isFullscreen;
    onFullscreenChange?.(isFullscreen);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('overflow-hidden', isFullscreen);
    }
    if (!isFullscreen) {
      try {
        (window.screen?.orientation as any)?.unlock?.();
      } catch {
        // ignore orientation unlock failures on unsupported browsers
      }
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.body.classList.remove('overflow-hidden');
      }
    };
  }, [isFullscreen, onFullscreenChange]);

  // Sync native browser fullscreen state (standard + WebKit prefix)
  useEffect(() => {
    const getFullscreenElement = () =>
      document.fullscreenElement || (document as any).webkitFullscreenElement || null;

    const handleFullscreenChange = () => {
      const activeEl = getFullscreenElement();
      const matched = Boolean(activeEl && activeEl === wrapperRef.current);
      setIsNativeFullscreen(matched);
      if (matched) {
        setIsPseudoFullscreen(false);
        lockLandscapeOrientation();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [lockLandscapeOrientation]);

  // Controls auto-hide timer
  const handleUserActivity = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlayingRef.current) {
      controlsTimeoutRef.current = setTimeout(() => {
        if (!isScrubbingRef.current && !showSpeedMenuRef.current) {
          setShowControls(false);
        }
      }, 2500);
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (isPlayingRef.current && !isScrubbingRef.current && !showSpeedMenuRef.current) {
      setShowControls(false);
    }
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    }
  }, [isPlaying]);

  // Player initialization & life cycle
  useEffect(() => {
    let isMounted = true;
    let timeInterval: any = null;
    const captionTimers: ReturnType<typeof setTimeout>[] = [];

    const enforceCaptionsPreference = (player: any) => {
      if (!isMounted || !player) return;
      applyIframeCaptions(player, captionsEnabledRef.current);
    };

    const scheduleCaptionsGuard = (player: any) => {
      if (captionsEnabledRef.current) {
        enforceCaptionsPreference(player);
        return;
      }
      enforceCaptionsPreference(player);
      // YouTube may apply cached account caption prefs shortly after playback starts
      captionTimers.push(setTimeout(() => enforceCaptionsPreference(player), 400));
      captionTimers.push(setTimeout(() => enforceCaptionsPreference(player), 1200));
    };

    setPlaybackError(null);
    setIsReady(false);
    dwellSecondsRef.current = 0;
    hasStartedRef.current = false;
    hasCompletedRef.current = false;
    isPlayingRef.current = false;
    wasPausedRef.current = false;
    lastCurrentTimeRef.current = 0;
    lastProgressPctRef.current = 0;
    isSeekingRef.current = false;

    const startTimeTracker = (player: any) => {
      if (timeInterval) clearInterval(timeInterval);
      timeInterval = setInterval(() => {
        if (!isMounted || !player) return;
        try {
          if (typeof player.getCurrentTime === 'function') {
            const current = player.getCurrentTime();
            const dur = player.getDuration ? player.getDuration() : 0;
            if (typeof current === 'number') {
              if (lastCurrentTimeRef.current > 0 && Math.abs(current - lastCurrentTimeRef.current) > 3) {
                isSeekingRef.current = true;
                setTimeout(() => { isSeekingRef.current = false; }, 800);
              }
              lastCurrentTimeRef.current = current;

              setCurrentTime(current);
              if (dur > 0) setDuration(dur);
              
              if (isPlayingRef.current && (typeof document === 'undefined' || !document.hidden)) {
                dwellSecondsRef.current += 1;
              }

              if (dur > 0 && !hasCompletedRef.current) {
                const completionRate = current / dur;
                const pct = Math.round(completionRate * 100);
                lastProgressPctRef.current = pct;

                if (completionRate >= 0.85) {
                  hasCompletedRef.current = true;
                  recordTelemetryEvent(accountId, {
                    eventType: 'watch_complete',
                    videoId,
                    channelId: currentVideo?.channelId,
                    channelTitle: currentVideo?.channelTitle,
                    surface: 'long_form',
                    dwellSeconds: dwellSecondsRef.current,
                    durationSeconds: dur,
                    progressSeconds: current,
                    completionRate,
                  });
                  recordBehaviouralEvent(accountId, {
                    eventType: 'VIDEO_COMPLETED',
                    videoId,
                    channelId: currentVideo?.channelId,
                    channelTitle: currentVideo?.channelTitle,
                    duration: dur,
                    watchedDuration: dwellSecondsRef.current,
                    playbackPercentage: Math.round(completionRate * 100),
                    contentType: 'REGULAR',
                    sourceShelf: 'player_active',
                  });
                }
              }

              if (dur > 0 && current > 2) {
                const pct = Math.round((current / dur) * 100);
                lastProgressPctRef.current = pct;
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_PROGRESS',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  duration: dur,
                  watchedDuration: dwellSecondsRef.current,
                  playbackPercentage: pct,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                });
              }

              if (current > 3) {
                savePlaybackPosition(videoId, current);
              }
            }
          }
        } catch {
          // ignore tracker errors
        }
      }, 500);
    };

    const initOrLoadPlayer = () => {
      if (!containerRef.current) return;

      if (
        playerInstanceRef.current && 
        typeof playerInstanceRef.current.loadVideoById === 'function'
      ) {
        try {
          playerInstanceRef.current.loadVideoById({
            videoId,
            startSeconds: resumePosition > 5 ? resumePosition : 0,
          });
          setIsReady(true);
          scheduleCaptionsGuard(playerInstanceRef.current);
          return;
        } catch (e) {
          console.warn('Could not reuse player, re-initializing', e);
        }
      }

      if (!window.YT || !window.YT.Player) return;

      const playerDivId = `yume-yt-player-${videoId}`;
      containerRef.current.innerHTML = `<div id="${playerDivId}" class="w-full h-full pointer-events-none"></div>`;

      playerInstanceRef.current = new window.YT.Player(playerDivId, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          start: resumePosition > 5 ? Math.floor(resumePosition) : 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          controls: 0, // Clean stream without YouTube iframe cut-off
          cc_load_policy: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            if (!isMounted) return;
            setIsReady(true);
            playerRef.current = event.target;
            try {
              if (resumePosition > 5 && typeof event.target.seekTo === 'function') {
                event.target.seekTo(resumePosition, true);
              }
              scheduleCaptionsGuard(event.target);
              event.target.playVideo();
              startTimeTracker(event.target);
            } catch (e) {
              console.warn('Autoplay error', e);
            }
          },
          onApiChange: (event: any) => {
            enforceCaptionsPreference(event.target);
          },
          onStateChange: (event: any) => {
            if (!isMounted) return;
            if (event.data === 1) {
              isPlayingRef.current = true;
              setIsPlaying(true);
              enforceCaptionsPreference(event.target);
              startTimeTracker(event.target);

              if (!hasStartedRef.current) {
                hasStartedRef.current = true;
                const isAutoplay = isInitialAutoplayRef.current;
                isInitialAutoplayRef.current = false;
                recordTelemetryEvent(accountId, {
                  eventType: 'watch_start',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  surface: 'long_form',
                });
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_PLAY',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                  metadata: { isAutoplay },
                });
              } else if (wasPausedRef.current) {
                wasPausedRef.current = false;
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_RESUME',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                });
              }
            } else if (event.data === 2) {
              isPlayingRef.current = false;
              setIsPlaying(false);
              wasPausedRef.current = true;
              recordBehaviouralEvent(accountId, {
                eventType: 'VIDEO_PAUSE',
                videoId,
                channelId: currentVideo?.channelId,
                channelTitle: currentVideo?.channelTitle,
                contentType: 'REGULAR',
                sourceShelf: 'player_active',
              });
              if (timeInterval) {
                clearInterval(timeInterval);
                timeInterval = null;
              }
              if (typeof event.target.getCurrentTime === 'function') {
                const current = event.target.getCurrentTime();
                savePlaybackPosition(videoId, current);
              }
            } else if (event.data === 0) {
              isPlayingRef.current = false;
              setIsPlaying(false);
              if (timeInterval) {
                clearInterval(timeInterval);
                timeInterval = null;
              }
              if (!hasCompletedRef.current) {
                hasCompletedRef.current = true;
                recordTelemetryEvent(accountId, {
                  eventType: 'watch_complete',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  surface: 'long_form',
                  dwellSeconds: dwellSecondsRef.current,
                  completionRate: 1.0,
                });
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_COMPLETED',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  duration: duration || 0,
                  watchedDuration: dwellSecondsRef.current,
                  playbackPercentage: 100,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                });
              }
              savePlaybackPosition(videoId, 0);
              if (onEnded) onEnded();
            }
          },
          onError: (event: any) => {
            if (!isMounted) return;
            console.warn('YouTube Player error code:', event.data);
            if (event.data === 101 || event.data === 150) {
              setPlaybackError('The owner of this video restricts playback on third-party sites.');
            } else if (event.data === 100) {
              setPlaybackError('This video is unavailable or has been removed.');
            } else {
              setPlaybackError('Playback error occurred on this stream.');
            }
          },
        },
      });
    };

    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);

      window.onYouTubeIframeAPIReady = () => {
        initOrLoadPlayer();
      };
    } else {
      initOrLoadPlayer();
    }

    return () => {
      isMounted = false;
      if (timeInterval) clearInterval(timeInterval);
      captionTimers.forEach(clearTimeout);

      if (
        hasStartedRef.current &&
        !hasCompletedRef.current &&
        !wasPausedRef.current &&
        lastProgressPctRef.current <= 15 &&
        dwellSecondsRef.current > 0 &&
        dwellSecondsRef.current <= 15
      ) {
        recordTelemetryEvent(accountId, {
          eventType: 'skip',
          videoId,
          channelId: currentVideo?.channelId,
          channelTitle: currentVideo?.channelTitle,
          surface: 'long_form',
          dwellSeconds: dwellSecondsRef.current,
        });
        recordBehaviouralEvent(accountId, {
          eventType: 'VIDEO_ABANDONED',
          videoId,
          channelId: currentVideo?.channelId,
          channelTitle: currentVideo?.channelTitle,
          watchedDuration: dwellSecondsRef.current,
          playbackPercentage: lastProgressPctRef.current,
          contentType: 'REGULAR',
          sourceShelf: 'player_active',
        });
      }
    };
  }, [videoId, resumePosition]);

  // Media Controls Actions
  const togglePlayPause = useCallback(() => {
    if (!playerRef.current) return;
    if (isPlaying) {
      playerRef.current.pauseVideo();
      setCenterSplash('pause');
    } else {
      playerRef.current.playVideo();
      setCenterSplash('play');
    }
    setTimeout(() => setCenterSplash(null), 500);
  }, [isPlaying, playerRef]);

  const toggleMute = useCallback(() => {
    if (!playerRef.current) return;
    if (isMuted) {
      playerRef.current.unMute();
      setIsMuted(false);
      if (volume === 0) {
        setVolume(50);
        playerRef.current.setVolume(50);
      }
    } else {
      playerRef.current.mute();
      setIsMuted(true);
    }
  }, [isMuted, volume, playerRef]);

  const handleVolumeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    setVolume(val);
    if (playerRef.current && typeof playerRef.current.setVolume === 'function') {
      playerRef.current.setVolume(val);
      if (val === 0) {
        playerRef.current.mute();
        setIsMuted(true);
      } else if (isMuted) {
        playerRef.current.unMute();
        setIsMuted(false);
      }
    }
  }, [isMuted, playerRef]);

  const exitFullscreen = useCallback(() => {
    setIsPseudoFullscreen(false);
    try {
      (window.screen?.orientation as any)?.unlock?.();
    } catch {
      // ignore orientation unlock failures
    }
    const nativeFsEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
    if (nativeFsEl) {
      try {
        if (typeof document.exitFullscreen === 'function') {
          document.exitFullscreen().catch(() => {});
        } else if (typeof (document as any).webkitExitFullscreen === 'function') {
          (document as any).webkitExitFullscreen();
        }
      } catch {
        // ignore native exit failures
      }
    }
    setIsNativeFullscreen(false);
  }, []);

  const enterFullscreen = useCallback(() => {
    const wrapper = wrapperRef.current as any;
    if (!wrapper) return;

    try {
      const req =
        typeof wrapper.requestFullscreen === 'function'
          ? wrapper.requestFullscreen()
          : typeof wrapper.webkitRequestFullscreen === 'function'
          ? wrapper.webkitRequestFullscreen()
          : null;

      if (req && typeof req.then === 'function') {
        req
          .then(() => {
            lockLandscapeOrientation();
          })
          .catch(() => {
            setIsPseudoFullscreen(true);
            lockLandscapeOrientation();
          });
      } else if (typeof wrapper.webkitRequestFullscreen === 'function') {
        lockLandscapeOrientation();
        setTimeout(() => {
          if (!(document.fullscreenElement || (document as any).webkitFullscreenElement)) {
            setIsPseudoFullscreen(true);
          }
        }, 120);
      } else {
        // Fallback fullscreen overlay for browsers without element Fullscreen API (e.g. iPhone Safari/Brave PWA)
        setIsPseudoFullscreen(true);
        lockLandscapeOrientation();
      }
    } catch {
      setIsPseudoFullscreen(true);
      lockLandscapeOrientation();
    }
    handleUserActivity();
  }, [handleUserActivity, lockLandscapeOrientation]);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreenRef.current) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen]);

  // Automatically exit fullscreen if player sheet minimizes or unmounts
  useEffect(() => {
    if (!isActive && isFullscreenRef.current) {
      exitFullscreen();
    }
  }, [isActive, exitFullscreen]);

  // Exit pseudo-fullscreen cleanly on Escape before PlayerSheet minimizes
  useEffect(() => {
    if (!isActive || !isPseudoFullscreen) return;
    const handleEscapeFs = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        exitFullscreen();
      }
    };
    window.addEventListener('keydown', handleEscapeFs, { capture: true });
    return () => window.removeEventListener('keydown', handleEscapeFs, { capture: true });
  }, [isActive, isPseudoFullscreen, exitFullscreen]);

  const handleSetRate = useCallback((rate: number) => {
    setPlaybackRate(rate);
    setShowSpeedMenu(false);
    if (playerRef.current && typeof playerRef.current.setPlaybackRate === 'function') {
      playerRef.current.setPlaybackRate(rate);
    }
  }, [playerRef]);

  const toggleCaptions = useCallback(() => {
    const nextEnabled = !captionsEnabled;
    setCaptionsEnabled(nextEnabled);
    captionsEnabledRef.current = nextEnabled;
    saveCaptionsPreference(nextEnabled);
    applyIframeCaptions(playerRef.current, nextEnabled);
    handleUserActivity();
  }, [captionsEnabled, playerRef, handleUserActivity]);

  // Scrubber Seeking Logic (supports mouse and touch dragging with floating timestamp)
  const computeScrubPoint = useCallback((clientX: number) => {
    if (!progressBarRef.current || duration <= 0) return null;
    const rect = progressBarRef.current.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const clickX = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const ratio = clickX / rect.width;
    return {
      posPct: ratio * 100,
      targetTime: ratio * duration,
    };
  }, [duration]);

  const seekToClientX = useCallback((clientX: number) => {
    const pt = computeScrubPoint(clientX);
    if (!pt) return;
    setScrubPosPct(pt.posPct);
    setScrubTime(pt.targetTime);
    if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
      playerRef.current.seekTo(pt.targetTime, true);
      setCurrentTime(pt.targetTime);
    }
  }, [computeScrubPoint, playerRef, setCurrentTime]);

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && !isScrubbing) return;
    const pt = computeScrubPoint(e.clientX);
    if (!pt) return;
    setHoverPosPct(pt.posPct);
    setHoverTime(pt.targetTime);
  };

  const handleProgressPointerLeave = () => {
    if (isScrubbing) return;
    setHoverTime(null);
    setHoverPosPct(null);
  };

  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    handleUserActivity();
    seekToClientX(e.clientX);
  };

  const handleScrubberKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0 || !playerRef.current?.seekTo) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.key === 'ArrowLeft' ? -5 : 5;
      const target = Math.max(0, Math.min(duration, currentTime + delta));
      playerRef.current.seekTo(target, true);
      setCurrentTime(target);
      handleUserActivity();
    }
  };

  useEffect(() => {
    if (!isScrubbing) return;
    const handlePointerMove = (e: PointerEvent) => {
      seekToClientX(e.clientX);
    };
    const finishScrubbing = () => {
      isScrubbingRef.current = false;
      setIsScrubbing(false);
      setScrubTime(null);
      setScrubPosPct(null);
      handleUserActivity();
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishScrubbing);
    window.addEventListener('pointercancel', finishScrubbing);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishScrubbing);
      window.removeEventListener('pointercancel', finishScrubbing);
    };
  }, [isScrubbing, seekToClientX, handleUserActivity]);

  // Keyboard Shortcuts (active when video player is visible)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlayPause();
        handleUserActivity();
      } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
          const target = Math.max(0, currentTime - 10);
          playerRef.current.seekTo(target, true);
          setCurrentTime(target);
        }
        handleUserActivity();
      } else if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
          const target = Math.min(duration || Infinity, currentTime + 10);
          playerRef.current.seekTo(target, true);
          setCurrentTime(target);
        }
        handleUserActivity();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(100, volume + 5);
        setVolume(nextVol);
        if (playerRef.current?.setVolume) {
          playerRef.current.setVolume(nextVol);
          if (isMuted) {
            playerRef.current.unMute();
            setIsMuted(false);
          }
        }
        handleUserActivity();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, volume - 5);
        setVolume(nextVol);
        if (playerRef.current?.setVolume) playerRef.current.setVolume(nextVol);
        handleUserActivity();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
        handleUserActivity();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        handleUserActivity();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        onToggleTheater?.();
        handleUserActivity();
      } else if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleCaptions();
      } else if (e.key >= '0' && e.key <= '9' && duration > 0) {
        e.preventDefault();
        const pct = parseInt(e.key, 10) / 10;
        const target = duration * pct;
        if (playerRef.current?.seekTo) {
          playerRef.current.seekTo(target, true);
          setCurrentTime(target);
        }
        handleUserActivity();
      } else if (e.shiftKey && (e.key === 'N' || e.key === 'n')) {
        e.preventDefault();
        onNextVideo?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlayPause, currentTime, duration, volume, isMuted, toggleMute, toggleFullscreen, toggleCaptions, handleUserActivity, onToggleTheater, onNextVideo, playerRef, setCurrentTime]);

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const displayPct = isScrubbing && scrubPosPct !== null ? scrubPosPct : progressPct;
  const displayRatio = Math.min(1, Math.max(0, displayPct / 100));
  const activePreviewTime = isScrubbing ? scrubTime : hoverTime;
  const activePreviewPosPct = isScrubbing ? scrubPosPct : hoverPosPct;
  const controlsVisibilityClass = showControls
    ? 'opacity-100 pointer-events-auto'
    : 'opacity-0 pointer-events-none';

  const renderCaptionsButton = () => (
    <button
      type="button"
      onClick={toggleCaptions}
      className={`relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full yume-glass-press yume-glass-focus ${
        captionsEnabled
          ? 'text-[#FF5F1F] bg-white/10'
          : 'text-[#F2F2F2]/90 hover:text-[#FF5F1F]'
      }`}
      title={captionsEnabled ? 'Subtitles/closed captions (c) — On' : 'Subtitles/closed captions (c) — Off'}
      aria-label={captionsEnabled ? 'Turn off captions' : 'Turn on captions'}
      aria-pressed={captionsEnabled}
    >
      {captionsEnabled ? (
        <Captions className="w-5 h-5 relative z-10" />
      ) : (
        <CaptionsOff className="w-5 h-5 relative z-10" />
      )}
      {captionsEnabled && (
        <span
          aria-hidden="true"
          className="absolute bottom-2 left-3 right-3 h-0.5 rounded-full bg-[#FF5F1F]"
        />
      )}
    </button>
  );

  const renderSpeedControl = (menuPlacement: 'up' | 'down') => (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setShowSpeedMenu((prev) => !prev);
          handleUserActivity();
        }}
        className={`relative min-w-[44px] min-h-[44px] px-2.5 text-xs font-semibold rounded-full flex items-center justify-center gap-1 yume-glass-press yume-glass-focus ${
          playbackRate !== 1
            ? 'text-[#FF5F1F] bg-white/10'
            : 'text-[#F2F2F2]/90 hover:text-[#FF5F1F]'
        }`}
        title="Playback speed"
        aria-label={`Playback speed ${playbackRate}x`}
        aria-expanded={showSpeedMenu}
      >
        <Gauge className="w-4 h-4 relative z-10" />
        <span className="relative z-10">{playbackRate}x</span>
      </button>

      {showSpeedMenu && (
        <div
          className={`absolute ${
            menuPlacement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          } right-0 yume-glass yume-glass--dark rounded-2xl p-1.5 z-30 min-w-[96px] animate-fade-in`}
        >
          {PLAYBACK_RATES.map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => handleSetRate(rate)}
              className={`relative w-full min-h-[44px] text-left px-3 py-2 rounded-xl text-xs font-medium yume-glass-press yume-glass-focus ${
                playbackRate === rate
                  ? 'bg-[#FF5F1F] text-white font-semibold'
                  : 'text-[#E5E5E5] hover:text-[#F2F2F2] hover:bg-white/10'
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div 
      ref={wrapperRef}
      onMouseMove={handleUserActivity}
      onPointerDown={(e) => {
        const pType = e.pointerType || 'mouse';
        lastPointerTypeRef.current = pType;
        controlsVisibleOnPointerDownRef.current = showControlsRef.current;
        if (pType === 'touch') {
          setIsTouchInput(true);
        }
      }}
      onFocusCapture={handleUserActivity}
      onMouseLeave={handleMouseLeave}
      className={`yume-player-shell relative w-full h-full bg-black overflow-hidden select-none group shadow-2xl ${
        isPseudoFullscreen ? 'yume-player-fullscreen' : ''
      } ${
        !showControls && isPlaying ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* 1. Underlying YouTube Video Stream */}
      <div 
        ref={containerRef} 
        className="yume-yt-mount w-full h-full" 
        style={{ pointerEvents: 'none' }}
      />

      {/* 2. Click Shield: mouse clicks toggle play/pause; touch taps toggle HUD cleanly */}
      <div 
        onClick={() => {
          if (showSpeedMenu) setShowSpeedMenu(false);
          if (lastPointerTypeRef.current === 'touch') {
            if (controlsVisibleOnPointerDownRef.current) {
              setShowControls(false);
              if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
            } else {
              handleUserActivity();
            }
            return;
          }
          togglePlayPause();
          handleUserActivity();
        }}
        onDoubleClick={() => {
          if (lastPointerTypeRef.current === 'touch') return;
          toggleFullscreen();
        }}
        className="absolute inset-0 z-10 cursor-pointer"
        aria-label="Toggle Playback / Double Click Fullscreen"
      />

      {/* 2b. Touch Center Play/Pause Button (visible when HUD is open on touch devices) */}
      {isReady && !playbackError && (
        <div
          className={`${isTouchInput ? 'flex' : 'hidden [@media(pointer:coarse)]:flex'} absolute inset-0 z-[15] items-center justify-center pointer-events-none transition-opacity duration-200 ${
            showControls && !centerSplash ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (showSpeedMenu) setShowSpeedMenu(false);
              togglePlayPause();
              handleUserActivity();
            }}
            className={`relative w-16 h-16 rounded-full yume-glass yume-glass--control flex items-center justify-center text-[#F2F2F2] hover:text-[#FF5F1F] yume-glass-press yume-glass-focus ${
              showControls ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-7 h-7 fill-current relative z-10" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-0.5 relative z-10" />
            )}
          </button>
        </div>
      )}

      {/* 3. Center Animated Play/Pause Glass Feedback (transform & opacity only) */}
      {centerSplash && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none animate-fade-in">
          <div className="w-16 h-16 rounded-full yume-glass yume-glass--control flex items-center justify-center text-[#FF5F1F]">
            {centerSplash === 'play' ? (
              <Play className="w-7 h-7 fill-current ml-0.5 relative z-10" />
            ) : (
              <Pause className="w-7 h-7 fill-current relative z-10" />
            )}
          </div>
        </div>
      )}

      {/* 4. Loading Spinner */}
      {!isReady && !playbackError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#191919] animate-pulse z-20">
          <div className="w-10 h-10 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* 5. Playback Error Dialog */}
      {playbackError && (
        <div className="absolute inset-0 bg-[#191919]/95 flex flex-col items-center justify-center p-6 text-center z-30">
          <AlertCircle className="w-8 h-8 text-[#FF5F1F] mb-2" />
          <p className="text-xs text-[#F2F2F2] font-medium max-w-xs mb-3">
            {playbackError}
          </p>
          <a
            href={`https://www.youtube.com/watch?v=${videoId}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3.5 py-1.5 min-h-[44px] bg-[#222222] border border-[#333333] hover:border-[#FF5F1F] text-xs font-semibold text-[#F2F2F2] rounded-xl yume-glass-press yume-glass-focus"
          >
            <span>Watch on YouTube</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#FF5F1F]" />
          </a>
        </div>
      )}

      {/* 6a. Mobile Top-Right Glass Capsule for Captions & Speed (respects notch safe area in landscape) */}
      <div
        className={`sm:hidden absolute top-[max(10px,env(safe-area-inset-top))] right-[max(10px,env(safe-area-inset-right))] z-20 transition-opacity duration-200 ${controlsVisibilityClass}`}
      >
        <div className="yume-glass yume-glass--control rounded-full p-1 flex items-center gap-0.5">
          {renderCaptionsButton()}
          {renderSpeedControl('down')}
        </div>
      </div>

      {/* 6b. Bottom Scrubber + Shared Liquid Glass Control Capsules */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 transition-opacity duration-200 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-6 pb-[max(10px,env(safe-area-inset-bottom))] pl-[max(10px,env(safe-area-inset-left))] pr-[max(10px,env(safe-area-inset-right))] sm:pl-[max(16px,env(safe-area-inset-left))] sm:pr-[max(16px,env(safe-area-inset-right))] ${controlsVisibilityClass}`}
      >
        {/* Interactive Timeline Scrubber with 44px touch target & growing drag thumb */}
        <div
          ref={progressBarRef}
          role="slider"
          tabIndex={0}
          aria-label="Seek video timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(currentTime || 0)}
          onKeyDown={handleScrubberKeyDown}
          onPointerDown={handleScrubberPointerDown}
          onPointerMove={handleProgressPointerMove}
          onPointerLeave={handleProgressPointerLeave}
          className="group/scrubber relative w-full min-h-[44px] flex items-center cursor-pointer touch-none select-none rounded-lg yume-glass-focus"
        >
          {/* Active timestamp bubble positioned cleanly above fingertip / pointer */}
          {activePreviewTime !== null && activePreviewPosPct !== null && (
            <div
              className="yume-glass yume-glass--dark absolute -top-9 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold text-[#F2F2F2] pointer-events-none whitespace-nowrap z-30"
              style={{
                left: `clamp(28px, ${activePreviewPosPct}%, calc(100% - 28px))`,
                transform: 'translateX(-50%)',
              }}
            >
              <span className="relative z-10">{formatTime(activePreviewTime)}</span>
            </div>
          )}

          {/* Track Rail (scales smoothly on Y via transform only) */}
          <div
            className={`w-full h-1.5 rounded-full bg-white/25 overflow-hidden relative transition-transform duration-150 origin-center ${
              isScrubbing || hoverTime !== null ? 'scale-y-[1.35]' : 'scale-y-100'
            }`}
          >
            <div
              className="w-full h-full bg-[#FF5F1F] origin-left"
              style={{ transform: `scaleX(${displayRatio})` }}
            />
          </div>

          {/* Scrubber Thumb (grows cleanly while dragging via transform-only scale) */}
          <div
            className="absolute top-1/2 w-3.5 h-3.5 rounded-full bg-[#FF5F1F] ring-2 ring-white/90 shadow-[0_2px_10px_rgba(0,0,0,0.65)] pointer-events-none transition-transform duration-150"
            style={{
              left: `${displayPct}%`,
              transform: `translate(-50%, -50%) scale(${
                isScrubbing ? 1.75 : hoverTime !== null ? 1.25 : 0.9
              })`,
            }}
          />
        </div>

        {/* Control Groups Row */}
        <div className="flex items-center justify-between gap-2 -mt-1 text-[#F2F2F2]">
          {/* Left Shared Glass Capsule: Play/Pause, Next, Volume, Time */}
          <div className="yume-glass yume-glass--control rounded-full px-1.5 py-0.5 flex items-center gap-0.5 sm:gap-1 min-w-0 shrink">
            <button
              type="button"
              onClick={togglePlayPause}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F2F2F2] hover:text-[#FF5F1F] yume-glass-press yume-glass-focus"
              title={isPlaying ? 'Pause (k / Space)' : 'Play (k / Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current relative z-10" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5 relative z-10" />
              )}
            </button>

            {onNextVideo && (
              <button
                type="button"
                onClick={onNextVideo}
                className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F2F2F2] hover:text-[#FF5F1F] yume-glass-press yume-glass-focus"
                title="Next video (Shift+N)"
                aria-label="Next video"
              >
                <SkipForward className="w-5 h-5 fill-current relative z-10" />
              </button>
            )}

            <div className="group/vol flex items-center">
              <button
                type="button"
                onClick={toggleMute}
                className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F2F2F2] hover:text-[#FF5F1F] yume-glass-press yume-glass-focus"
                title={isMuted ? 'Unmute (m)' : 'Mute (m)'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-5 h-5 text-[#FF5F1F] relative z-10" />
                ) : volume < 50 ? (
                  <Volume1 className="w-5 h-5 relative z-10" />
                ) : (
                  <Volume2 className="w-5 h-5 relative z-10" />
                )}
              </button>

              <div className="hidden sm:flex items-center w-0 group-hover/vol:w-16 group-focus-within/vol:w-16 opacity-0 group-hover/vol:opacity-100 group-focus-within/vol:opacity-100 overflow-hidden transition-opacity duration-150 pr-1">
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-14 h-1 bg-white/30 rounded-lg appearance-none accent-[#FF5F1F] cursor-pointer yume-glass-focus"
                  title={`Volume ${volume}%`}
                  aria-label="Volume"
                />
              </div>
            </div>

            <span className="text-[11px] sm:text-xs font-mono text-[#F2F2F2]/95 px-1.5 sm:px-2 select-none font-medium whitespace-nowrap">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Right Shared Glass Capsule: Captions, Speed, Theater, Fullscreen */}
          <div className="yume-glass yume-glass--control rounded-full px-1.5 py-0.5 flex items-center gap-0.5 sm:gap-1 shrink-0">
            <div className="hidden sm:flex items-center gap-0.5">
              {renderCaptionsButton()}
              {renderSpeedControl('up')}
              {onToggleTheater && (
                <button
                  type="button"
                  onClick={onToggleTheater}
                  className={`relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full yume-glass-press yume-glass-focus ${
                    isTheaterMode
                      ? 'text-[#FF5F1F] bg-white/10'
                      : 'text-[#F2F2F2]/90 hover:text-[#FF5F1F]'
                  }`}
                  title="Theater mode (t)"
                  aria-label="Theater mode"
                  aria-pressed={isTheaterMode}
                >
                  <Tv className="w-5 h-5 relative z-10" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F2F2F2] hover:text-[#FF5F1F] yume-glass-press yume-glass-focus"
              title={isFullscreen ? 'Exit fullscreen (f)' : 'Fullscreen (f)'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <Minimize className="w-5 h-5 relative z-10" />
              ) : (
                <Maximize className="w-5 h-5 relative z-10" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
