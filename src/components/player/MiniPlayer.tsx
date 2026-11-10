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

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div
      onClick={() => {
        triggerHaptic('selection');
        expandPlayer();
      }}
      className="fixed bottom-[calc(56px+max(env(safe-area-inset-bottom,0px),8px))] md:bottom-6 left-2 right-2 md:left-auto md:right-8 md:w-[380px] z-40 bg-[#222222]/95 border border-[#333333] backdrop-blur-md rounded-2xl p-2 shadow-2xl flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition-all animate-slide-up group overflow-hidden touch-manipulation"
    >
      {/* Thumbnail with active playing badge */}
      <div className="relative w-14 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
        <img
          src={currentVideo.thumbnailUrl}
          alt={currentVideo.title}
          className="w-full h-full object-cover"
        />
        {isPlaying && (
          <span className="absolute bottom-1 right-1 w-2 h-2 rounded-full bg-[#FF5F1F] animate-pulse" />
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0 pr-1">
        <p className="text-xs font-medium text-[#F2F2F2] truncate group-hover:text-[#FF5F1F] transition-colors">
          {currentVideo.title}
        </p>
        <p className="text-[10px] text-[#A0A0A0] truncate">
          {currentVideo.channelTitle}
        </p>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={handlePlayPause}
          className="p-2 rounded-full text-[#F2F2F2] hover:text-[#FF5F1F] hover:bg-[#292929] active:scale-90 transition-transform"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <button
          onClick={handleClose}
          className="p-2 rounded-full text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] active:scale-90 transition-transform"
          aria-label="Close player"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Synchronized Playback Progress Bar */}
      {duration > 0 && (
        <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#333333]">
          <div
            className="h-full bg-[#FF5F1F] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
      )}
    </div>
  );
};
