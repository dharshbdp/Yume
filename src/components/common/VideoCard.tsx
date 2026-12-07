import React, { useState, useRef, useEffect } from 'react';
import { Bookmark, Play, Check, Trash2, MoreVertical, Sparkles, EyeOff, Ban, Info, FolderPlus } from 'lucide-react';
import { Video, WatchHistoryItem } from '../../types';
import { formatPublishedDate } from '../../api/youtube';
import { useStorage } from '../../context/StorageContext';
import { usePlayer } from '../../context/PlayerContext';
import { useRecommendations } from '../../context/RecommendationContext';
import { useAuth } from '../../context/AuthContext';
import { recordBehaviouralEvent } from '../../engine/telemetry';
import { triggerHaptic } from '../../utils/haptics';
import { decodeHtmlEntities } from '../../utils/text';
import { normalizeThumbnailUrl, FALLBACK_THUMBNAIL_SVG } from '../../utils/media';

interface VideoCardProps {
  video: Video | WatchHistoryItem;
  variant?: 'large' | 'compact';
  onShowToast?: (message: string) => void;
  onRemove?: () => void;
  removeLabel?: string;
  showFeedbackMenu?: boolean;
  hideStats?: boolean;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  variant = 'large',
  onShowToast,
  onRemove,
  removeLabel,
  showFeedbackMenu = true,
  hideStats = false,
}) => {
  const { user } = useAuth();
  const accountId = user?.id || 'guest';
  const { playVideo } = usePlayer();
  const { isSaved, toggleSaveVideo, localPlaylists, addVideoToPlaylist } = useStorage();
  const { provideFeedback, getProvenance } = useRecommendations();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isPlaylistPickerOpen, setIsPlaylistPickerOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const saved = isSaved(video.id);
  const historyItem = video as WatchHistoryItem;
  const hasProgress = typeof historyItem.progress === 'number' && historyItem.progress > 5;

  // Click outside to close feedback popover
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isMenuOpen]);

  const handleCardClick = () => {
    if (isMenuOpen) {
      setIsMenuOpen(false);
      return;
    }
    triggerHaptic('light');
    recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_CLICK',
      videoId: video.id,
      channelId: video.channelId,
      channelTitle: video.channelTitle,
      contentType: video.contentKind === 'short' ? 'SHORT' : 'REGULAR',
      sourceShelf: variant === 'compact' ? 'compact_shelf' : 'large_shelf',
    });
    playVideo(video, historyItem.progress);
  };

  const handleBookmarkClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    triggerHaptic('light');
    const nowSaved = toggleSaveVideo(video);
    if (nowSaved) {
      recordBehaviouralEvent(accountId, {
        eventType: 'VIDEO_SAVED',
        videoId: video.id,
        channelId: video.channelId,
        channelTitle: video.channelTitle,
        contentType: video.contentKind === 'short' ? 'SHORT' : 'REGULAR',
      });
    }
    if (onShowToast) {
      onShowToast(nowSaved ? 'Saved to Library' : 'Removed from Library');
    }
  };

  const handleRemoveClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    triggerHaptic('light');
    onRemove?.();
  };

  const handleMenuToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('selection');
    setIsMenuOpen((prev) => !prev);
  };

  const handleMoreLikeThis = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    triggerHaptic('selection');
    recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_LIKED',
      videoId: video.id,
      channelId: video.channelId,
      channelTitle: video.channelTitle,
      metadata: { feedback: 'more_like_this' },
    });
    provideFeedback('more_like_this', video);
    onShowToast?.('Tuned feed: More like this topic');
  };

  const handleNotInterested = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    triggerHaptic('medium');
    recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_DISLIKED',
      videoId: video.id,
      channelId: video.channelId,
      channelTitle: video.channelTitle,
      metadata: { feedback: 'not_interested' },
    });
    provideFeedback('not_interested', video);
    onShowToast?.("Marked as 'Not interested'");
  };

  const handleHideChannel = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    triggerHaptic('medium');
    recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_DISLIKED',
      videoId: video.id,
      channelId: video.channelId,
      channelTitle: video.channelTitle,
      metadata: { feedback: 'hide_channel' },
    });
    provideFeedback('hide_channel', video);
    onShowToast?.(`Hidden channel: ${video.channelTitle}`);
  };

  const handleShowProvenance = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    triggerHaptic('light');
    const prov = getProvenance(video.id);
    if (prov) {
      const subBadge = prov.isSubscribed ? '[Subscribed +35]' : '[Unsubscribed +0]';
      const reasonsText = prov.reasons.length > 0 ? prov.reasons.join(' • ') : 'Editorial baseline';
      onShowToast?.(`Why: ${subBadge} ${reasonsText} (${prov.score} pts)`);
    } else {
      onShowToast?.('Why: [Unsubscribed +0] Curated based on editorial discipline affinity');
    }
  };

  const handleAddToPlaylist = (e: React.MouseEvent, playlistId: string, playlistTitle: string) => {
    e.stopPropagation();
    triggerHaptic('light');
    const added = addVideoToPlaylist(playlistId, video);
    setIsMenuOpen(false);
    setIsPlaylistPickerOpen(false);
    if (onShowToast) {
      onShowToast(added ? `Added to "${playlistTitle}"` : `Already in "${playlistTitle}"`);
    }
  };

  const relativeDate = formatPublishedDate(video.publishedAt);

  if (variant === 'compact') {
    return (
      <article
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            handleCardClick();
          }
        }}
        tabIndex={0}
        className="flex gap-3 items-stretch group cursor-pointer p-2.5 rounded-[16px] bg-[#202020]/70 hover:bg-[#252525] border border-[#292929]/80 hover:border-[#333333] yume-card-press yume-glass-focus"
      >
        {/* Compact 16:9 Thumbnail (~40% card width, shared 14px radius and duration inset) */}
        <div className="relative w-[40%] aspect-video shrink-0 rounded-[14px] overflow-hidden bg-[#222222]">
          <img
            src={normalizeThumbnailUrl(video.thumbnailUrl, video.id)}
            alt={decodeHtmlEntities(video.title)}
            loading="lazy"
            draggable={false}
            onError={(e) => {
              const target = e.currentTarget;
              if (target.src.includes('maxresdefault.jpg')) {
                target.src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
              } else if (!target.src.includes('data:image/svg')) {
                target.src = FALLBACK_THUMBNAIL_SVG;
              }
            }}
            className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-[1.02] transition-transform duration-200"
          />
          {video.duration && (
            <span className="absolute bottom-2 right-2 bg-black/85 text-[11px] sm:text-xs text-[#F2F2F2] font-medium px-1.5 py-0.5 rounded tracking-wide pointer-events-none">
              {video.duration}
            </span>
          )}
          {(video.contentKind === 'short' || video.contentKind === 'live' || video.contentKind === 'upcoming' || video.contentKind === 'channel' || video.contentKind === 'playlist') && (
            <span className={`absolute top-2 left-2 text-[10px] font-semibold px-1.5 py-0.5 rounded tracking-wider uppercase pointer-events-none ${
              video.contentKind === 'live' ? 'bg-red-600 text-white' :
              video.contentKind === 'short' ? 'bg-[#FF5F1F] text-white' :
              video.contentKind === 'upcoming' ? 'bg-amber-600 text-white' :
              'bg-[#333333] text-[#F2F2F2]'
            }`}>
              {video.contentKind === 'live' ? 'LIVE' :
               video.contentKind === 'short' ? 'SHORT' :
               video.contentKind === 'upcoming' ? 'UPCOMING' :
               video.contentKind === 'channel' ? 'CHANNEL' : 'PLAYLIST'}
            </span>
          )}
          {hasProgress && (
            <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-black/60 z-10 pointer-events-none">
              <div
                className="h-full bg-[#FF5F1F]"
                style={{
                  width: `${Math.min(100, Math.max(15, Math.floor((historyItem.progress! / 300) * 100)))}%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Title & Creator (~60% card width for comfortable reading) */}
        <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
          <h4 className="text-[14.5px] sm:text-[15px] font-medium text-[#F2F2F2] line-clamp-2 leading-[1.32] group-hover:text-[#FF5F1F] transition-colors duration-150">
            {decodeHtmlEntities(video.title)}
          </h4>

          <div className="flex items-end justify-between gap-2 mt-1.5">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-[#A8A8A8] truncate">
                {decodeHtmlEntities(video.channelTitle)}
              </p>
              {!hideStats && (video.viewCount || relativeDate) && (
                <div className="flex items-center gap-1.5 text-[13px] text-[#9E9E9E] whitespace-nowrap truncate mt-0.5">
                  {video.viewCount && <span>{video.viewCount}</span>}
                  {video.viewCount && relativeDate && <span>•</span>}
                  {relativeDate && <span>{relativeDate}</span>}
                </div>
              )}
            </div>

            {onRemove && (
              <button
                type="button"
                onClick={handleRemoveClick}
                className="min-w-[36px] min-h-[36px] [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] -mr-1 -mb-1 flex items-center justify-center text-[#9E9E9E] hover:text-[#FF5F1F] hover:bg-[#2C2C2C] rounded-full transition-[background-color,color,transform] duration-150 active:scale-95 shrink-0 yume-glass-focus"
                title={removeLabel || 'Remove'}
                aria-label={removeLabel || 'Remove'}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {!onRemove && showFeedbackMenu && (
              <div className="relative shrink-0 -mr-1.5 -mb-1.5">
                <button
                  type="button"
                  onClick={handleMenuToggle}
                  aria-label="Recommendation options"
                  title="Recommendation options"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#2A2A2A] transition-colors yume-glass-focus"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {isMenuOpen && (
                  <div
                    ref={menuRef}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute bottom-11 right-0 w-48 bg-[#222222] border border-[#333333] rounded-[12px] shadow-2xl py-1.5 z-40 text-left animate-fade-in"
                  >
                    <button
                      type="button"
                      onClick={handleMoreLikeThis}
                      className="w-full px-3 py-2 flex items-center gap-2 text-xs text-[#F2F2F2] hover:bg-[#292929] hover:text-[#FF5F1F] transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                      <span>More like this</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNotInterested}
                      className="w-full px-3 py-2 flex items-center gap-2 text-xs text-[#F2F2F2] hover:bg-[#292929] transition-colors"
                    >
                      <EyeOff className="w-3.5 h-3.5 text-[#A0A0A0] shrink-0" />
                      <span>Not interested</span>
                    </button>
                    {video.channelId && (
                      <button
                        type="button"
                        onClick={handleHideChannel}
                        className="w-full px-3 py-2 flex items-center gap-2 text-xs text-rose-400 hover:bg-[#292929] transition-colors"
                      >
                        <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span className="truncate">Hide channel</span>
                      </button>
                    )}

                    <div className="border-t border-[#333333]/50 mt-1 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic('selection');
                          if (localPlaylists.length === 0) {
                            onShowToast?.('Create a playlist in Library first');
                            setIsMenuOpen(false);
                          } else {
                            setIsPlaylistPickerOpen((prev) => !prev);
                          }
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs text-[#F2F2F2] hover:bg-[#292929] hover:text-[#FF5F1F] transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <FolderPlus className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                          <span>Add to playlist</span>
                        </div>
                        <span className="text-[10px] text-[#A0A0A0]">{localPlaylists.length}</span>
                      </button>
                      {isPlaylistPickerOpen && (
                        <div className="bg-[#191919] border-t border-[#2e2e2e] py-1 max-h-32 overflow-y-auto">
                          {localPlaylists.map((pl) => (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={(e) => handleAddToPlaylist(e, pl.id, pl.title)}
                              className="w-full px-3 py-1.5 text-left text-[11px] text-[#A0A0A0] hover:text-[#FF5F1F] hover:bg-[#222222] truncate block"
                            >
                              {pl.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleShowProvenance}
                      className="w-full px-3 py-2 flex items-center gap-2 text-xs text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors border-t border-[#333333]/50 mt-1"
                    >
                      <Info className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                      <span>Why recommended?</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </article>
    );
  }

  // Large Editorial Card
  return (
    <article
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          handleCardClick();
        }
      }}
      tabIndex={0}
      className="group cursor-pointer flex flex-col w-full yume-card-press yume-glass-focus rounded-[14px]"
    >
      {/* Cinematic 16:9 Thumbnail Container */}
      <div className="relative aspect-video w-full rounded-[14px] overflow-hidden bg-[#222222]">
        <img
          src={normalizeThumbnailUrl(video.thumbnailUrl, video.id)}
          alt={decodeHtmlEntities(video.title)}
          loading="lazy"
          draggable={false}
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src.includes('maxresdefault.jpg')) {
              target.src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
            } else if (!target.src.includes('data:image/svg')) {
              target.src = FALLBACK_THUMBNAIL_SVG;
            }
          }}
          className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-[1.02] transition-transform duration-200 ease-out"
        />

        {/* Subtle hover overlay */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors duration-150 flex items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full bg-[#191919]/85 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none">
            <Play className="w-5 h-5 text-[#F2F2F2] fill-[#F2F2F2] ml-0.5" />
          </div>
        </div>

        {/* Duration badge (shared bottom-2 right-2 inset across all cards) */}
        {video.duration && (
          <span className="absolute bottom-2 right-2 bg-black/85 text-[11px] sm:text-xs font-medium text-[#F2F2F2] px-1.5 py-0.5 rounded tracking-wide pointer-events-none">
            {video.duration}
          </span>
        )}

        {/* Content kind badge */}
        {(video.contentKind === 'short' || video.contentKind === 'live' || video.contentKind === 'upcoming' || video.contentKind === 'channel' || video.contentKind === 'playlist') && (
          <span className={`absolute bottom-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded tracking-wider uppercase pointer-events-none flex items-center gap-1 ${
            video.contentKind === 'live' ? 'bg-red-600/90 text-white' :
            video.contentKind === 'short' ? 'bg-[#FF5F1F]/90 text-white' :
            video.contentKind === 'upcoming' ? 'bg-amber-600/90 text-white' :
            'bg-[#222222]/90 border border-[#333333] text-[#F2F2F2]'
          }`}>
            {video.contentKind === 'live' && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
            {video.contentKind === 'live' ? 'LIVE' :
             video.contentKind === 'short' ? 'SHORT' :
             video.contentKind === 'upcoming' ? 'UPCOMING' :
             video.contentKind === 'channel' ? 'CHANNEL' : 'PLAYLIST'}
          </span>
        )}

        {/* Resume progress bar */}
        {hasProgress && (
          <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-black/60 z-10 pointer-events-none">
            <div
              className="h-full bg-[#FF5F1F]"
              style={{
                width: `${Math.min(100, Math.max(15, Math.floor((historyItem.progress! / 300) * 100)))}%`,
              }}
            />
          </div>
        )}

        {/* Quiet Top Right Card Controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5 pointer-events-auto">
          {onRemove ? (
            <button
              type="button"
              onClick={handleRemoveClick}
              aria-label={removeLabel || 'Remove'}
              title={removeLabel || 'Remove'}
              className="min-w-[36px] min-h-[36px] [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] flex items-center justify-center rounded-full bg-[#191919]/85 border border-[#333333]/70 text-[#B8B8B8] hover:text-[#FF5F1F] transition-colors yume-glass-focus"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : (
            <>
              {showFeedbackMenu && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={handleMenuToggle}
                    aria-label="Recommendation options"
                    title="Recommendation options"
                    className={`min-w-[36px] min-h-[36px] [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] flex items-center justify-center rounded-full bg-[#191919]/85 border border-[#333333]/70 text-[#D0D0D0] hover:text-[#F2F2F2] transition-opacity yume-glass-focus ${
                      isMenuOpen ? 'opacity-100' : 'opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                    }`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {isMenuOpen && (
                    <div
                      ref={menuRef}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-11 right-0 w-52 bg-[#222222] border border-[#333333] rounded-[14px] shadow-2xl py-1.5 z-40 text-left animate-fade-in"
                    >
                      <button
                        type="button"
                        onClick={handleMoreLikeThis}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-xs text-[#F2F2F2] hover:bg-[#292929] hover:text-[#FF5F1F] transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                        <div className="flex flex-col text-left">
                          <span className="font-medium">More like this</span>
                          <span className="text-[10px] text-[#A0A0A0]">Tune feed to this topic</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={handleNotInterested}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-xs text-[#F2F2F2] hover:bg-[#292929] transition-colors"
                      >
                        <EyeOff className="w-3.5 h-3.5 text-[#A0A0A0] shrink-0" />
                        <div className="flex flex-col text-left">
                          <span className="font-medium">Not interested</span>
                          <span className="text-[10px] text-[#A0A0A0]">Remove from recommendations</span>
                        </div>
                      </button>

                      {video.channelId && (
                        <button
                          type="button"
                          onClick={handleHideChannel}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-xs text-rose-400 hover:bg-[#292929] transition-colors"
                        >
                          <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <div className="flex flex-col text-left truncate">
                            <span className="font-medium">Hide channel</span>
                            <span className="text-[10px] text-[#A0A0A0] truncate max-w-[130px]">
                              Don't recommend {video.channelTitle}
                            </span>
                          </div>
                        </button>
                      )}

                      <div className="border-t border-[#333333]/50 my-1 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic('selection');
                            if (localPlaylists.length === 0) {
                              onShowToast?.('Create a playlist in Library first');
                              setIsMenuOpen(false);
                            } else {
                              setIsPlaylistPickerOpen((prev) => !prev);
                            }
                          }}
                          className="w-full px-3.5 py-2 flex items-center justify-between text-xs text-[#F2F2F2] hover:bg-[#292929] hover:text-[#FF5F1F] transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <FolderPlus className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                            <span>Add to playlist</span>
                          </div>
                          <span className="text-[10px] text-[#A0A0A0]">{localPlaylists.length}</span>
                        </button>
                        {isPlaylistPickerOpen && (
                          <div className="bg-[#191919] border-t border-[#2e2e2e] py-1 max-h-36 overflow-y-auto">
                            {localPlaylists.map((pl) => (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={(e) => handleAddToPlaylist(e, pl.id, pl.title)}
                                className="w-full px-4 py-1.5 text-left text-[11px] text-[#A0A0A0] hover:text-[#FF5F1F] hover:bg-[#222222] truncate block"
                              >
                                {pl.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleShowProvenance}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-xs text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors border-t border-[#333333]/50"
                      >
                        <Info className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                        <div className="flex flex-col text-left">
                          <span className="font-medium text-[#F2F2F2]">Why recommended?</span>
                          <span className="text-[10px] text-[#A0A0A0]">Inspect scoring provenance</span>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleBookmarkClick}
                aria-label={saved ? 'Remove from saved' : 'Save video'}
                className={`min-w-[36px] min-h-[36px] [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] flex items-center justify-center rounded-full transition-opacity yume-glass-focus ${
                  saved
                    ? 'bg-[#FF5F1F] text-white opacity-100'
                    : 'bg-[#191919]/85 border border-[#333333]/70 text-[#F2F2F2] opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                }`}
              >
                {saved ? <Check className="w-4 h-4 stroke-[2.5]" /> : <Bookmark className="w-4 h-4" />}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Video Information (32px avatar aligned to first line; uniform 2-line title height aligns creator & view rows) */}
      <div className="mt-2.5 flex items-start gap-3 flex-1">
        <div className="w-8 h-8 rounded-full bg-[#242424] border border-[#2E2E2E] shrink-0 overflow-hidden flex items-center justify-center text-[#F2F2F2] font-semibold text-xs mt-[2px]">
          {video.channelThumbnailUrl ? (
            <img
              src={video.channelThumbnailUrl}
              alt={video.channelTitle}
              className="w-full h-full object-cover"
              loading="lazy"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            (video.channelTitle || 'Y').charAt(0)
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="sm:min-h-[44.2px] xl:min-h-[46.8px]">
            <h3 className="text-[17px] xl:text-[18px] font-medium text-[#F2F2F2] line-clamp-2 leading-[1.3] tracking-[-0.01em] group-hover:text-[#FF5F1F] transition-colors duration-150">
              {decodeHtmlEntities(video.title)}
            </h3>
          </div>

          <p className="mt-1.5 text-[13px] sm:text-[14px] leading-[1.35] text-[#B8B8B8] truncate min-h-[19px]">
            {decodeHtmlEntities(video.channelTitle)}
          </p>

          <div className="mt-0.5 min-h-[18px] flex items-center gap-1.5 text-[13px] leading-[1.35] text-[#9E9E9E] whitespace-nowrap truncate">
            {video.viewCount && <span>{video.viewCount}</span>}
            {video.viewCount && relativeDate && <span>•</span>}
            {relativeDate && <span>{relativeDate}</span>}
          </div>
        </div>
      </div>
    </article>
  );
};
