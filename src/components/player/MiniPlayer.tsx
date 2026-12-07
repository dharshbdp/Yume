import React from 'react';
import { Play, Pause, X } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { triggerHaptic } from '../../utils/haptics';

export const MiniPlayer: React.FC = () => {
  const {
    currentVideo,
    isPlaying,
    isPlayerOpen,
    currentTime,
    duration,
    expandPlayer,
    closePlayer,
    setIsPlaying,
    playerRef,
  } = usePlayer();

  if (!currentVideo || isPlayerOpen) return null;

  const handleExpand = () => {
    triggerHaptic('selection');
    expandPlayer();
  };

  const handlePlayPause = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    if (playerRef.current) {
      try {
        if (isPlaying) {
          playerRef.current.pauseVideo();
          setIsPlaying(false);
        } else {
          playerRef.current.playVideo();
          setIsPlaying(true);
        }
      } catch (err) {
        console.warn('Error controlling player', err);
      }
    }
  };

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    closePlayer();
  };

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  return (
    <div
      role="region"
      aria-label="Mini player"
      className="yume-mini-player fixed bottom-[calc(76px+max(env(safe-area-inset-bottom,0px),10px))] lg:bottom-5 left-3 right-3 mx-auto max-w-[420px] sm:max-w-[440px] lg:left-auto lg:right-6 lg:mx-0 lg:w-[390px] z-40 yume-glass yume-glass--dark rounded-2xl p-1.5 flex items-center justify-between gap-2 animate-slide-up overflow-hidden touch-manipulation"
    >
      {/* Tapping artwork or title expands the full player */}
      <button
        type="button"
        onClick={handleExpand}
        className="relative z-10 flex-1 min-w-0 min-h-[48px] flex items-center gap-2.5 text-left rounded-xl p-1 pr-1.5 group cursor-pointer yume-glass-press yume-glass-press--row yume-glass-focus"
        aria-label={`Expand player for ${currentVideo.title}`}
      >
        <div className="relative w-14 aspect-video rounded-lg overflow-hidden bg-black shrink-0 ring-1 ring-white/10">
          <img
            src={currentVideo.thumbnailUrl}
            alt={currentVideo.title}
            className="w-full h-full object-cover"
          />
          {isPlaying && (
            <span
              aria-hidden="true"
              className="absolute bottom-1 right-1 w-2 h-2 rounded-full bg-[#FF5F1F] shadow-[0_0_6px_rgba(255,95,31,0.9)]"
            />
          )}
        </div>

        {/* Darker frosted scrim behind title/channel so text stays legible over bright thumbnails */}
        <div className="flex-1 min-w-0 rounded-lg px-2.5 py-1 yume-glass-scrim">
          <p className="text-xs font-semibold text-[#F2F2F2] truncate group-hover:text-[#FF5F1F] transition-opacity">
            {currentVideo.title}
          </p>
          <p className="text-[10px] text-[#B8B8B8] truncate">
            {currentVideo.channelTitle}
          </p>
        </div>
      </button>

      {/* Direct playback & dismiss controls (do not expand player) */}
      <div className="relative z-10 flex items-center gap-1 shrink-0 pr-0.5">
        <button
          type="button"
          onClick={handlePlayPause}
          className="relative min-w-[44px] min-h-[44px] rounded-full yume-glass yume-glass--control yume-glass-press yume-glass-focus flex items-center justify-center text-[#F2F2F2] hover:text-[#FF5F1F]"
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current relative z-10" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5 relative z-10" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          className="relative min-w-[44px] min-h-[44px] rounded-full yume-glass-press yume-glass-focus flex items-center justify-center text-[#B8B8B8] hover:text-[#F2F2F2]"
          aria-label="Close mini player"
        >
          <X className="w-4 h-4 relative z-10" />
        </button>
      </div>

      {/* Synchronized Playback Progress Bar (transform-only GPU update) */}
      {duration > 0 && (
        <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-white/10 pointer-events-none z-20">
          <div
            className="w-full h-full bg-[#FF5F1F] transition-transform duration-200 origin-left"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      )}
    </div>
  );
};
