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
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  variant = 'large',
  onShowToast,
  onRemove,
  removeLabel,
  showFeedbackMenu = true,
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
      <div
        onClick={handleCardClick}
        className="flex gap-3 items-center group cursor-pointer p-2 rounded-[14px] hover:bg-[#222222]/80"
      >
        {/* Compact 16:9 Thumbnail */}
        <div className="relative w-36 aspect-video shrink-0 rounded-[12px] overflow-hidden bg-[#222222]">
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
            className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-105 transition-transform duration-300"
          />
          {video.duration && (
            <span className="absolute bottom-1 right-1 bg-black/80 backdrop-blur-sm text-[10px] text-[#F2F2F2] font-medium px-1 py-0.5 rounded">
              {video.duration}
            </span>
          )}
          {(video.contentKind === 'short' || video.contentKind === 'live' || video.contentKind === 'upcoming' || video.contentKind === 'channel' || video.contentKind === 'playlist') && (
            <span className={`absolute top-1 left-1 text-[9px] font-bold px-1.5 py-0.5 rounded tracking-wider uppercase pointer-events-none ${
              video.contentKind === 'live' ? 'bg-red-600 text-white animate-pulse' :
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
            {decodeHtmlEntities(video.title)}
          </h4>
          <p className="text-[11px] text-[#A0A0A0] mt-1 truncate">{decodeHtmlEntities(video.channelTitle)}</p>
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

        {/* Feedback button for compact list */}
        {!onRemove && showFeedbackMenu && (
          <div className="relative shrink-0">
            <button
              onClick={handleMenuToggle}
              aria-label="Recommendation options"
              title="Recommendation options"
              className="p-1.5 rounded-full text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
            {isMenuOpen && (
              <div
                ref={menuRef}
                onClick={(e) => e.stopPropagation()}
                className="absolute top-8 right-0 w-48 bg-[#222222] border border-[#333333] rounded-[12px] shadow-2xl py-1.5 z-40 text-left backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150"
              >
                <button
                  type="button"
                  onClick={handleMoreLikeThis}
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-xs text-[#F2F2F2] hover:bg-[#292929] hover:text-[#FF5F1F] transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                  <span>More like this</span>
                </button>
                <button
                  type="button"
                  onClick={handleNotInterested}
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-xs text-[#F2F2F2] hover:bg-[#292929] transition-colors"
                >
                  <EyeOff className="w-3.5 h-3.5 text-[#A0A0A0] shrink-0" />
                  <span>Not interested</span>
                </button>
                {video.channelId && (
                  <button
                    type="button"
                    onClick={handleHideChannel}
                    className="w-full px-3 py-1.5 flex items-center gap-2 text-xs text-rose-400 hover:bg-[#292929] transition-colors"
                  >
                    <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">Hide channel</span>
                  </button>
                )}

                {/* Add to Playlist button */}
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
                    className="w-full px-3 py-1.5 flex items-center justify-between text-xs text-[#F2F2F2] hover:bg-[#292929] hover:text-[#FF5F1F] transition-colors"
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
                          className="w-full px-3 py-1 text-left text-[11px] text-[#A0A0A0] hover:text-[#FF5F1F] hover:bg-[#222222] truncate block"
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
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-xs text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors border-t border-[#333333]/50 mt-1"
                >
                  <Info className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                  <span>Why recommended?</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Large Editorial Card
  return (
    <article
      onClick={handleCardClick}
      className="group cursor-pointer flex flex-col w-full"
    >
      {/* Cinematic 16:9 Thumbnail Container */}
      <div className="relative aspect-video w-full rounded-[15px] overflow-hidden bg-[#222222] shadow-sm">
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
          className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-[1.025] transition-transform duration-500 ease-out"
        />

        {/* Subtle dark gradient overlay on hover */}
        <div className="absolute inset-0 bg-black/10 group-hover:bg-black/25 transition-colors duration-200 flex items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full bg-[#191919]/85 backdrop-blur-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 shadow-md group-hover:scale-105 pointer-events-none">
            <Play className="w-5 h-5 text-[#F2F2F2] fill-[#F2F2F2] ml-0.5" />
          </div>
        </div>

        {/* Duration badge */}
        {video.duration && (
          <span className="absolute bottom-2.5 right-2.5 bg-black/80 backdrop-blur-sm text-[11px] font-semibold text-[#F2F2F2] px-1.5 py-0.5 rounded-md tracking-wider pointer-events-none">
            {video.duration}
          </span>
        )}

        {/* Content kind badge */}
        {(video.contentKind === 'short' || video.contentKind === 'live' || video.contentKind === 'upcoming' || video.contentKind === 'channel' || video.contentKind === 'playlist') && (
          <span className={`absolute bottom-2.5 left-2.5 text-[10px] font-bold px-2 py-0.5 rounded-md tracking-wider uppercase pointer-events-none flex items-center gap-1 ${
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

        {/* Action Top Right (Bookmark, Feedback Menu or Remove) */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 pointer-events-auto">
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
            <>
              {/* Feedback Popover Menu */}
              {showFeedbackMenu && (
                <div className="relative">
                  <button
                    onClick={handleMenuToggle}
                    aria-label="Recommendation options"
                    title="Recommendation options"
                    className="p-2 rounded-full backdrop-blur-md bg-[#191919]/70 text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#191919] transition-all opacity-80 group-hover:opacity-100"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>

                  {isMenuOpen && (
                    <div
                      ref={menuRef}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-10 right-0 w-52 bg-[#222222] border border-[#333333] rounded-[14px] shadow-2xl py-1.5 z-40 text-left backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150"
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

                      {/* Add to Playlist button */}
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

              {/* Bookmark Button */}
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
            </>
          )}
        </div>
      </div>

      {/* Video Information with Refined Spacing */}
      <div className="mt-2.5 sm:mt-3 px-0.5 flex gap-3 flex-1">
        <div className="w-8 h-8 rounded-full bg-[#242424] border border-[#333333] shrink-0 overflow-hidden flex items-center justify-center text-[#F2F2F2] font-semibold text-[11px] mt-0.5">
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

        <div className="flex flex-col justify-between flex-1 min-w-0">
          <div>
            <h3 className="text-[14px] sm:text-[15px] font-medium text-[#F2F2F2] line-clamp-2 leading-snug tracking-tight group-hover:text-[#FF5F1F] transition-colors">
              {decodeHtmlEntities(video.title)}
            </h3>

            <div className="flex items-center gap-2 mt-1 sm:mt-1.5 text-xs text-[#A0A0A0]">
              <span className="font-normal text-[#F2F2F2]/80 truncate max-w-[180px]">
                {decodeHtmlEntities(video.channelTitle)}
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
      </div>
    </article>
  );
};
