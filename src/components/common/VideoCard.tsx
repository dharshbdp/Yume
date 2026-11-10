import React from 'react';
import { Bookmark, Play, Check, Trash2 } from 'lucide-react';
import { Video, WatchHistoryItem } from '../../types';
import { formatPublishedDate } from '../../api/youtube';
import { useStorage } from '../../context/StorageContext';
import { usePlayer } from '../../context/PlayerContext';
import { triggerHaptic } from '../../utils/haptics';

interface VideoCardProps {
  video: Video | WatchHistoryItem;
  variant?: 'large' | 'compact';
  onShowToast?: (message: string) => void;
  onRemove?: () => void;
  removeLabel?: string;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  variant = 'large',
  onShowToast,
  onRemove,
  removeLabel,
}) => {
  const { playVideo } = usePlayer();
  const { isSaved, toggleSaveVideo } = useStorage();

  const saved = isSaved(video.id);
  const historyItem = video as WatchHistoryItem;
  const hasProgress = typeof historyItem.progress === 'number' && historyItem.progress > 5;

  const handleCardClick = () => {
    triggerHaptic('light');
    playVideo(video, historyItem.progress);
  };

  const handleBookmarkClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    const nowSaved = toggleSaveVideo(video);
    if (onShowToast) {
      onShowToast(nowSaved ? 'Saved to Library' : 'Removed from Library');
    }
  };

  const handleRemoveClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    onRemove?.();
  };

  const relativeDate = formatPublishedDate(video.publishedAt);

  if (variant === 'compact') {
    return (
      <div
        onClick={handleCardClick}
        className="flex gap-3 items-center group cursor-pointer active:scale-[0.99] transition-all duration-200 p-2 rounded-[14px] hover:bg-[#222222]/80"
      >
        {/* Compact 16:9 Thumbnail */}
        <div className="relative w-36 aspect-video shrink-0 rounded-[12px] overflow-hidden bg-[#222222]">
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            loading="lazy"
            draggable={false}
            className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-105 transition-transform duration-300"
          />
          {video.duration && (
            <span className="absolute bottom-1 right-1 bg-black/80 backdrop-blur-sm text-[10px] text-[#F2F2F2] font-medium px-1 py-0.5 rounded">
              {video.duration}
            </span>
          )}
          {hasProgress && (
            <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-black/60">
              <div
                className="h-full bg-[#FF5F1F]"
                style={{
                  width: `${Math.min(100, Math.max(15, Math.floor((historyItem.progress! / 300) * 100)))}%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Compact Metadata */}
        <div className="flex-1 min-w-0 pr-1">
          <h4 className="text-xs font-medium text-[#F2F2F2] line-clamp-2 leading-snug group-hover:text-[#FF5F1F] transition-colors">
            {video.title}
          </h4>
          <p className="text-[11px] text-[#A0A0A0] mt-1 truncate">{video.channelTitle}</p>
          <div className="flex items-center gap-1.5 text-[10px] text-[#A0A0A0]/70 mt-0.5">
            {video.viewCount && <span>{video.viewCount}</span>}
            {video.viewCount && relativeDate && <span>•</span>}
            {relativeDate && <span>{relativeDate}</span>}
          </div>
        </div>

        {/* Remove button if passed */}
        {onRemove && (
          <button
            onClick={handleRemoveClick}
            className="p-2 text-[#A0A0A0] hover:text-[#FF5F1F] hover:bg-[#292929] rounded-full transition-colors shrink-0"
            title={removeLabel || 'Remove'}
            aria-label={removeLabel || 'Remove'}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  // Large Editorial Card
  return (
    <article
      onClick={handleCardClick}
      className="group cursor-pointer transition-all duration-200 flex flex-col touch-pan-y select-none"
      style={{ touchAction: 'pan-y' }}
    >
      {/* Cinematic 16:9 Thumbnail Container */}
      <div className="relative aspect-video w-full rounded-[15px] overflow-hidden bg-[#222222] shadow-sm select-none">
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          loading="lazy"
          draggable={false}
          className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-[1.025] transition-transform duration-500 ease-out"
        />

        {/* Subtle dark gradient overlay on hover */}
        <div className="absolute inset-0 bg-black/10 group-hover:bg-black/25 transition-colors duration-200 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full bg-[#191919]/85 backdrop-blur-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 shadow-md group-hover:scale-105">
            <Play className="w-5 h-5 text-[#F2F2F2] fill-[#F2F2F2] ml-0.5" />
          </div>
        </div>

        {/* Duration badge */}
        {video.duration && (
          <span className="absolute bottom-2.5 right-2.5 bg-black/80 backdrop-blur-sm text-[11px] font-semibold text-[#F2F2F2] px-1.5 py-0.5 rounded-md tracking-wider">
            {video.duration}
          </span>
        )}

        {/* Resume progress bar */}
        {hasProgress && (
          <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-black/60 z-10">
            <div
              className="h-full bg-[#FF5F1F]"
              style={{
                width: `${Math.min(100, Math.max(15, Math.floor((historyItem.progress! / 300) * 100)))}%`,
              }}
            />
          </div>
        )}

        {/* Action Top Right (Bookmark or Remove) */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          {onRemove ? (
            <button
              onClick={handleRemoveClick}
              aria-label={removeLabel || 'Remove'}
              title={removeLabel || 'Remove'}
              className="p-2 rounded-full backdrop-blur-md bg-[#191919]/80 text-[#A0A0A0] hover:text-[#FF5F1F] hover:bg-[#191919] transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={handleBookmarkClick}
              aria-label={saved ? 'Remove from saved' : 'Save video'}
              className={`p-2 rounded-full backdrop-blur-md transition-all duration-200 ${
                saved
                  ? 'bg-[#FF5F1F] text-white shadow-md'
                  : 'bg-[#191919]/70 text-[#F2F2F2] hover:bg-[#191919] opacity-80 group-hover:opacity-100'
              }`}
            >
              {saved ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Bookmark className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Video Information with Refined Spacing */}
      <div className="mt-2.5 sm:mt-3 px-0.5 flex flex-col justify-between flex-1">
        <div>
          <h3 className="text-[14px] sm:text-[15px] font-medium text-[#F2F2F2] line-clamp-2 leading-snug tracking-tight group-hover:text-[#FF5F1F] transition-colors">
            {video.title}
          </h3>

          <div className="flex items-center gap-2 mt-1 sm:mt-1.5 text-xs text-[#A0A0A0]">
            <span className="font-normal text-[#F2F2F2]/80 truncate max-w-[180px]">
              {video.channelTitle}
            </span>
            {video.viewCount && (
              <>
                <span className="text-[#333333]">•</span>
                <span className="shrink-0">{video.viewCount}</span>
              </>
            )}
            {relativeDate && (
              <>
                <span className="text-[#333333]">•</span>
                <span className="shrink-0">{relativeDate}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
