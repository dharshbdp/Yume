import React, { useState, useEffect, useCallback } from 'react';
import { 
  ChevronDown, 
  Bookmark, 
  Check, 
  Share2, 
  Eye, 
  Clock, 
  Sparkles,
  Gauge,
  ThumbsUp,
  ThumbsDown,
  Tv,
  MessageSquare
} from 'lucide-react';
import { VideoPlayer } from './VideoPlayer';
import { VideoCard } from '../common/VideoCard';
import { usePlayer } from '../../context/PlayerContext';
import { useStorage } from '../../context/StorageContext';
import { useAuth } from '../../context/AuthContext';
import { 
  fetchRelatedVideos, 
  formatPublishedDate, 
  fetchChannelInfo, 
  fetchVideoComments, 
  fetchLiveVideoDetails,
  VideoDetailedInfo,
  CommentItem 
} from '../../api/youtube';
import { Video } from '../../types';
import { fetchChannelVideos } from '../../api/youtubeAuthenticated';
import { triggerHaptic } from '../../utils/haptics';
import { recordBehaviouralEvent } from '../../engine/behaviouralEvents';

interface PlayerSheetProps {
  onShowToast: (message: string) => void;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

function parseCount(text?: string): number {
  if (!text) return 0;
  const cleaned = text.trim().toUpperCase().replace(/,/g, '').replace(/VIEWS?/i, '').replace(/LIKES?/i, '').trim();
  if (cleaned.endsWith('B')) return Math.round(parseFloat(cleaned) * 1_000_000_000);
  if (cleaned.endsWith('M')) return Math.round(parseFloat(cleaned) * 1_000_000);
  if (cleaned.endsWith('K')) return Math.round(parseFloat(cleaned) * 1_000);
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? 0 : num;
}

function formatLikeCount(count: number): string {
  if (count <= 0) return 'Like';
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) {
    const k = count / 1_000;
    return k >= 10 ? `${Math.round(k)}K` : `${k.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return `${count.toLocaleString()}`;
}

export const PlayerSheet: React.FC<PlayerSheetProps> = ({ onShowToast }) => {
  const { 
    currentVideo, 
    isPlayerOpen, 
    minimizePlayer, 
    playVideo, 
    playerRef, 
    isPlaying, 
    setIsPlaying,
    currentTime 
  } = usePlayer();
  const { 
    isSaved, 
    toggleSaveVideo, 
    isLiked, 
    isDisliked, 
    toggleLikeVideo, 
    toggleDislikeVideo 
  } = useStorage();
  const { user } = useAuth();

  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [relatedVideos, setRelatedVideos] = useState<Video[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);

  // Live video details (exact view count, creator's real like count, full description)
  const [videoDetails, setVideoDetails] = useState<VideoDetailedInfo | null>(null);

  // Channel avatar & subscriber state
  const [channelAvatarUrl, setChannelAvatarUrl] = useState<string>('');
  const [channelSubscribers, setChannelSubscribers] = useState<string>('');

  // Theater Mode state
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);
  const [isTheaterMode, setIsTheaterMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('yume_theater_mode') === 'true';
    } catch {
      return false;
    }
  });

  // Comments state
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState<boolean>(false);

  // Filter chips for Up Next shelf
  const [relatedFilter, setRelatedFilter] = useState<'all' | 'channel' | 'related' | 'foryou'>('all');
  const [channelVideos, setChannelVideos] = useState<Video[]>([]);

  const handlePlayNextVideo = useCallback(() => {
    if (relatedVideos && relatedVideos.length > 0) {
      triggerHaptic('selection');
      playVideo(relatedVideos[0]);
      onShowToast(`Playing next: ${relatedVideos[0].title}`);
    }
  }, [relatedVideos, playVideo, onShowToast]);

  // Load creator videos for "From <Creator>" filter chip
  useEffect(() => {
    if (currentVideo?.channelId && currentVideo.channelId !== 'unknown_channel' && currentVideo.channelId !== 'youtube_creator') {
      fetchChannelVideos(currentVideo.channelId)
        .then((res) => {
          if (res?.videos) {
            setChannelVideos(res.videos.filter((v) => v.id !== currentVideo.id));
          }
        })
        .catch(() => {});
    } else {
      setChannelVideos([]);
    }
  }, [currentVideo?.id, currentVideo?.channelId]);

  // Reset & fetch live details when video changes
  useEffect(() => {
    if (!currentVideo) return;
    let isMounted = true;

    setDescriptionExpanded(false);
    setShowSpeedMenu(false);
    setPlaybackRate(1);
    setVideoDetails(null);

    // Initial avatar from video object
    setChannelAvatarUrl(currentVideo.channelThumbnailUrl || '');
    setChannelSubscribers('');

    // Fetch live video details (live view count, creator like count, full multi-line description, and related videos)
    fetchLiveVideoDetails(currentVideo.id).then((details) => {
      if (isMounted && details) {
        setVideoDetails(details);
        if (details.channelThumbnailUrl) {
          setChannelAvatarUrl(details.channelThumbnailUrl);
        }
        if (details.subscriberCount) {
          setChannelSubscribers(details.subscriberCount);
        }
        if (details.relatedVideos && details.relatedVideos.length > 0) {
          setRelatedVideos(details.relatedVideos);
        }
      }
    });

    // Resolve channel avatar if still missing
    if (currentVideo.channelId) {
      fetchChannelInfo(currentVideo.channelId).then((info) => {
        if (isMounted && info) {
          if (info.avatarUrl) setChannelAvatarUrl(info.avatarUrl);
          if (info.subscriberCount) {
            const num = parseInt(info.subscriberCount, 10);
            if (!isNaN(num) && num > 0) {
              const formatted = num >= 1_000_000 
                ? `${(num / 1_000_000).toFixed(1)}M subscribers` 
                : num >= 1_000 
                ? `${(num / 1_000).toFixed(1)}K subscribers` 
                : `${num} subscribers`;
              setChannelSubscribers(formatted);
            }
          }
        }
      });
    }

    // Fetch genuine comments
    setLoadingComments(true);
    setComments([]);
    fetchVideoComments(currentVideo.id)
      .then((items) => {
        if (isMounted) {
          setComments(items);
          setLoadingComments(false);
        }
      })
      .catch(() => {
        if (isMounted) setLoadingComments(false);
      });

    // Fetch related videos (fallback/complementary)
    setLoadingRelated(true);
    fetchRelatedVideos(currentVideo.id, currentVideo.title)
      .then((videos) => {
        if (isMounted) {
          if (videos.length > 0) {
            setRelatedVideos((prev) => (prev.length > 0 ? prev : videos));
          }
          setLoadingRelated(false);
        }
      })
      .catch(() => {
        if (isMounted) setLoadingRelated(false);
      });

    return () => {
      isMounted = false;
    };
  }, [currentVideo?.id]);

  const toggleTheaterMode = () => {
    triggerHaptic('light');
    setIsTheaterMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('yume_theater_mode', String(next));
      } catch {}
      onShowToast(next ? 'Theater mode on' : 'Default view');
      return next;
    });
  };

  // Escape key to minimize player when open
  useEffect(() => {
    if (!isPlayerOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.key === 'Escape') {
        if (isVideoFullscreen) return;
        e.preventDefault();
        minimizePlayer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlayerOpen, isVideoFullscreen, minimizePlayer]);

  if (!currentVideo) return null;

  const saved = isSaved(currentVideo.id);
  const userLiked = isLiked(currentVideo.id);
  const userDisliked = isDisliked(currentVideo.id);

  const handleToggleSave = () => {
    triggerHaptic('light');
    const nowSaved = toggleSaveVideo(currentVideo);
    if (nowSaved) {
      recordBehaviouralEvent(user?.id, {
        eventType: 'VIDEO_SAVED',
        videoId: currentVideo.id,
        channelId: currentVideo.channelId,
        channelTitle: currentVideo.channelTitle,
        contentType: currentVideo.contentKind === 'short' ? 'SHORT' : 'REGULAR',
      });
    }
    onShowToast(nowSaved ? 'Saved to Library' : 'Removed from Library');
  };

  const handleToggleLike = () => {
    triggerHaptic('selection');
    const res = toggleLikeVideo(currentVideo);
    if (res.isLiked) {
      recordBehaviouralEvent(user?.id, {
        eventType: 'VIDEO_LIKED',
        videoId: currentVideo.id,
        channelId: currentVideo.channelId,
        channelTitle: currentVideo.channelTitle,
        contentType: currentVideo.contentKind === 'short' ? 'SHORT' : 'REGULAR',
        metadata: { feedback: 'more_like_this' },
      });
      onShowToast('Added to Liked videos');
    } else {
      onShowToast('Removed from Liked videos');
    }
  };

  const handleToggleDislike = () => {
    triggerHaptic('selection');
    const res = toggleDislikeVideo(currentVideo);
    if (res.isDisliked) {
      recordBehaviouralEvent(user?.id, {
        eventType: 'VIDEO_DISLIKED',
        videoId: currentVideo.id,
        channelId: currentVideo.channelId,
        channelTitle: currentVideo.channelTitle,
        contentType: currentVideo.contentKind === 'short' ? 'SHORT' : 'REGULAR',
        metadata: { feedback: 'not_interested' },
      });
      onShowToast('Disliked video');
    } else {
      onShowToast('Removed dislike');
    }
  };

  const handleShare = async () => {
    triggerHaptic('light');
    const timeParam = currentTime > 10 ? `?t=${Math.floor(currentTime)}` : '';
    const url = `https://youtu.be/${currentVideo.id}${timeParam}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: currentVideo.title,
          text: `Watch "${currentVideo.title}" on Yume`,
          url,
        });
      } catch {
        // User cancelled share
      }
    } else {
      await navigator.clipboard.writeText(url);
      onShowToast(timeParam ? 'Video link copied (with timestamp)' : 'Video link copied to clipboard');
    }
  };

  const handleSetRate = (rate: number) => {
    triggerHaptic('selection');
    setPlaybackRate(rate);
    setShowSpeedMenu(false);
    if (playerRef.current && typeof playerRef.current.setPlaybackRate === 'function') {
      try {
        playerRef.current.setPlaybackRate(rate);
        onShowToast(`Playback speed: ${rate}x`);
      } catch {
        // ignore rate error
      }
    }
  };

  // Like count display: retains creator's real like count from YouTube
  const creatorLikeCountStr = videoDetails?.likeCount || currentVideo.likeCount || '';
  const creatorRawLikes = videoDetails?.rawLikeCount || parseCount(creatorLikeCountStr);

  let formattedLikeText = creatorLikeCountStr || 'Like';
  if (userLiked) {
    if (creatorRawLikes > 0) {
      formattedLikeText = formatLikeCount(creatorRawLikes + 1);
    } else if (creatorLikeCountStr) {
      formattedLikeText = creatorLikeCountStr;
    } else {
      formattedLikeText = 'Like';
    }
  } else {
    if (creatorLikeCountStr) {
      formattedLikeText = creatorLikeCountStr;
    } else if (creatorRawLikes > 0) {
      formattedLikeText = formatLikeCount(creatorRawLikes);
    } else {
      formattedLikeText = 'Like';
    }
  }

  // Exact view count from live YouTube player
  const displayViewCount = videoDetails?.viewCount || currentVideo.viewCount || '';

  // Full description from YouTube player
  const displayDescription = videoDetails?.description || currentVideo.description || '';

  // Video info and action section
  const renderVideoMetadata = () => (
    <div className="pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] lg:px-0 space-y-3.5">
      <div>
        <h1 className="text-[15px] sm:text-xl font-semibold text-[#F2F2F2] leading-snug">
          {videoDetails?.title || currentVideo.title}
        </h1>

        <div className="flex items-center gap-2 mt-1.5 text-xs text-[#A0A0A0]">
          {displayViewCount && (
            <span className="flex items-center gap-1 font-medium text-[#F2F2F2]/90">
              <Eye className="w-3.5 h-3.5 text-[#A0A0A0]/70" />
              {displayViewCount}
            </span>
          )}
          {(videoDetails?.publishedAt || currentVideo.publishedAt) && (
            <>
              <span className="text-[#333333]">•</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#A0A0A0]/70" />
                {formatPublishedDate(videoDetails?.publishedAt || currentVideo.publishedAt)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Action Buttons Row: Like/Dislike, Save, Theater Mode, Speed, Share (shared Liquid Glass capsules) */}
      <div className="flex items-center flex-wrap gap-2 pt-0.5 relative">
        {/* Segmented Like / Dislike */}
        <div className="flex items-center rounded-full yume-glass yume-glass--control overflow-hidden min-h-[44px]">
          <button
            type="button"
            onClick={handleToggleLike}
            className={`relative flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold rounded-l-full yume-glass-press yume-glass-focus ${
              userLiked ? 'text-[#FF5F1F] bg-white/10' : 'text-[#F2F2F2] hover:text-[#FF5F1F]'
            }`}
            title="I like this"
            aria-pressed={userLiked}
          >
            <ThumbsUp className={`w-4 h-4 relative z-10 ${userLiked ? 'fill-current text-[#FF5F1F]' : ''}`} />
            <span className="relative z-10">{formattedLikeText}</span>
          </button>
          <div className="w-[1px] h-5 bg-white/15" />
          <button
            type="button"
            onClick={handleToggleDislike}
            className={`relative px-3.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-xs font-semibold rounded-r-full yume-glass-press yume-glass-focus ${
              userDisliked ? 'text-[#FF5F1F] bg-white/10' : 'text-[#F2F2F2] hover:text-[#FF5F1F]'
            }`}
            title="I dislike this"
            aria-label="Dislike video"
            aria-pressed={userDisliked}
          >
            <ThumbsDown className={`w-4 h-4 relative z-10 ${userDisliked ? 'fill-current text-[#FF5F1F]' : ''}`} />
          </button>
        </div>

        {/* Save Button */}
        <button
          type="button"
          onClick={handleToggleSave}
          className={`relative flex items-center justify-center gap-2 px-4 rounded-full text-xs font-semibold min-h-[44px] min-w-[44px] yume-glass yume-glass--control yume-glass-press yume-glass-focus ${
            saved
              ? 'ring-1 ring-[#FF5F1F]/70 text-[#FF5F1F]'
              : 'text-[#F2F2F2] hover:text-[#FF5F1F]'
          }`}
          aria-pressed={saved}
        >
          {saved ? <Check className="w-4 h-4 stroke-[3] relative z-10" /> : <Bookmark className="w-4 h-4 relative z-10" />}
          <span className="relative z-10">{saved ? 'Saved' : 'Save'}</span>
        </button>

        {/* Theater Mode Toggle Button */}
        <button
          type="button"
          onClick={toggleTheaterMode}
          className={`relative hidden sm:flex items-center justify-center gap-1.5 px-4 rounded-full text-xs font-semibold min-h-[44px] min-w-[44px] yume-glass yume-glass--control yume-glass-press yume-glass-focus ${
            isTheaterMode
              ? 'ring-1 ring-[#FF5F1F]/70 text-[#FF5F1F]'
              : 'text-[#F2F2F2] hover:text-[#FF5F1F]'
          }`}
          title="Theater mode (t)"
          aria-pressed={isTheaterMode}
        >
          <Tv className="w-4 h-4 relative z-10" />
          <span className="relative z-10">Theater</span>
        </button>

        {/* Speed selector */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowSpeedMenu(!showSpeedMenu)}
            className={`relative flex items-center justify-center gap-1.5 px-3.5 rounded-full text-xs font-semibold min-h-[44px] min-w-[44px] yume-glass yume-glass--control yume-glass-press yume-glass-focus ${
              playbackRate !== 1
                ? 'ring-1 ring-[#FF5F1F]/70 text-[#FF5F1F]'
                : 'text-[#F2F2F2] hover:text-[#FF5F1F]'
            }`}
            title="Playback speed"
            aria-expanded={showSpeedMenu}
          >
            <Gauge className="w-4 h-4 relative z-10" />
            <span className="relative z-10">{playbackRate}x</span>
          </button>

          {/* Dropdown menu */}
          {showSpeedMenu && (
            <div className="absolute bottom-full mb-2 right-0 yume-glass yume-glass--dark rounded-2xl p-1.5 z-30 min-w-[96px] animate-fade-in">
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

        {/* Share Button */}
        <button
          type="button"
          onClick={handleShare}
          className="relative flex items-center justify-center gap-2 px-4 rounded-full text-xs font-semibold text-[#F2F2F2] hover:text-[#FF5F1F] min-h-[44px] min-w-[44px] yume-glass yume-glass--control yume-glass-press yume-glass-focus"
        >
          <Share2 className="w-4 h-4 relative z-10" />
          <span className="relative z-10">Share</span>
        </button>
      </div>

      {/* Channel Identity with Real Avatar Resolution */}
      <div className="flex items-center justify-between py-2.5 border-y border-[#292929]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#292929] border border-[#333333] flex items-center justify-center text-[#F2F2F2] font-semibold text-xs shrink-0 overflow-hidden relative">
            {channelAvatarUrl ? (
              <img
                src={channelAvatarUrl}
                alt={currentVideo.channelTitle}
                className="w-full h-full object-cover"
                onError={() => setChannelAvatarUrl('')}
              />
            ) : (
              currentVideo.channelTitle.charAt(0)
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-[#F2F2F2] truncate">
              {videoDetails?.channelTitle || currentVideo.channelTitle}
            </h3>
            <p className="text-[10px] text-[#A0A0A0]">{channelSubscribers || 'Creator'}</p>
          </div>
        </div>
      </div>

      {/* Expandable Description Box with Full Content */}
      {displayDescription && (
        <div
          onClick={() => setDescriptionExpanded(!descriptionExpanded)}
          className="bg-[#222222] border border-[#2e2e2e] rounded-xl p-3 text-xs cursor-pointer hover:border-[#383838] transition-colors"
        >
          <div className="flex items-center gap-2 mb-1.5 text-[11px] font-medium text-[#F2F2F2]">
            <span>{displayViewCount || 'Video details'}</span>
            <span>•</span>
            <span>{formatPublishedDate(videoDetails?.publishedAt || currentVideo.publishedAt)}</span>
          </div>

          <p
            className={`text-[#D0D0D0] leading-relaxed whitespace-pre-line text-xs ${
              descriptionExpanded ? '' : 'line-clamp-2'
            }`}
          >
            {displayDescription}
          </p>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDescriptionExpanded(!descriptionExpanded);
            }}
            className="mt-2 text-xs font-semibold text-[#FF5F1F] hover:underline inline-block"
          >
            {descriptionExpanded ? 'Show less' : 'Show more'}
          </button>
        </div>
      )}

      {/* Real YouTube Comments Section */}
      <div className="mt-4 pt-4 border-t border-[#292929] space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#FF5F1F]" />
          <h3 className="text-sm font-semibold text-[#F2F2F2]">
            Comments {comments.length > 0 && <span className="text-[#A0A0A0] text-xs font-normal">({comments.length})</span>}
          </h3>
        </div>

        {loadingComments ? (
          <div className="space-y-3 py-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3 animate-pulse">
                <div className="w-8 h-8 rounded-full bg-[#242424] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-[#242424] rounded w-1/4" />
                  <div className="h-2.5 bg-[#242424] rounded w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : comments.length === 0 ? (
          <p className="text-xs text-[#A0A0A0] py-2">No comments available for this video.</p>
        ) : (
          <div className="space-y-4 pt-1 max-h-[500px] overflow-y-auto pr-1">
            {comments.map((c) => (
              <div key={c.id} className="flex items-start gap-3 text-xs">
                <div className="w-8 h-8 rounded-full bg-[#292929] border border-[#333333] shrink-0 overflow-hidden flex items-center justify-center text-[#F2F2F2] font-semibold text-[10px]">
                  {c.authorAvatarUrl ? (
                    <img src={c.authorAvatarUrl} alt={c.authorName} className="w-full h-full object-cover" />
                  ) : (
                    c.authorName.charAt(0)
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[#F2F2F2] text-[11px] truncate">{c.authorName}</span>
                    <span className="text-[10px] text-[#A0A0A0]">{c.publishedAt}</span>
                  </div>
                  <p className="text-[#D0D0D0] mt-1 leading-relaxed whitespace-pre-line text-xs break-words">
                    {c.text}
                  </p>
                  <div className="flex items-center gap-3 mt-1.5 text-[11px] text-[#A0A0A0]">
                    <span className="flex items-center gap-1">
                      <ThumbsUp className="w-3 h-3 text-[#A0A0A0]/70" />
                      {c.likeCount || '0'}
                    </span>
                    {c.replyCount ? (
                      <span className="text-[#FF5F1F] font-medium">{c.replyCount} {c.replyCount === 1 ? 'reply' : 'replies'}</span>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  // Related videos section (uses live YouTube recommendation column with filter chips)
  const renderRelatedVideos = () => {
    let displayedRelated = relatedVideos;
    if (relatedFilter === 'channel') {
      displayedRelated = channelVideos.length > 0 
        ? channelVideos 
        : relatedVideos.filter((v) => v.channelTitle?.toLowerCase() === currentVideo.channelTitle?.toLowerCase());
    } else if (relatedFilter === 'related') {
      displayedRelated = relatedVideos.slice(0, 8);
    } else if (relatedFilter === 'foryou') {
      displayedRelated = relatedVideos.slice(3);
    }

    return (
      <div className="pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] lg:px-0 pt-5 lg:pt-0">
        <div className="flex items-center gap-1.5 mb-2.5">
          <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F]" />
          <h3 className="text-xs sm:text-sm font-semibold text-[#F2F2F2] tracking-wider uppercase">
            Up Next
          </h3>
        </div>

        {/* Filter Chips (Replicating YouTube Desktop Recommendation Shelf) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-2 scrollbar-none">
          {[
            { id: 'all', label: 'All' },
            { id: 'channel', label: `From ${currentVideo.channelTitle || 'Creator'}` },
            { id: 'related', label: 'Related' },
            { id: 'foryou', label: 'For you' },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setRelatedFilter(chip.id as any);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                relatedFilter === chip.id
                  ? 'bg-[#F2F2F2] text-[#191919] font-semibold shadow-sm'
                  : 'bg-[#222222] text-[#F2F2F2] hover:bg-[#2c2c2c] border border-[#333333]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {loadingRelated && relatedVideos.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex gap-3 items-center animate-pulse">
                <div className="w-32 aspect-video bg-[#222222] rounded-xl shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-[#222222] rounded w-5/6" />
                  <div className="h-2.5 bg-[#222222] rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {displayedRelated.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                variant="compact"
                onShowToast={onShowToast}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div 
      className={`fixed inset-0 ${isVideoFullscreen ? 'z-[120]' : 'z-50'} bg-[#191919] flex flex-col overflow-hidden transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
        isPlayerOpen 
          ? '[transform:none] opacity-100 pointer-events-auto'
          : 'translate-y-full opacity-0 pointer-events-none'
      }`}
      style={{
        height: '100dvh',
        maxHeight: '100dvh',
      }}
    >
      {/* Top Header Bar (hidden in fullscreen so nothing overlaps video) */}
      {!isVideoFullscreen && (
        <div className="relative shrink-0 min-h-[48px] px-3 sm:px-6 flex items-center justify-between yume-glass yume-glass--dark border-x-0 border-t-0 max-w-7xl mx-auto w-full z-30 pt-[env(safe-area-inset-top,0px)]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              minimizePlayer();
            }}
            className="relative -ml-1 text-[#F2F2F2]/85 hover:text-[#FF5F1F] rounded-full min-w-[44px] min-h-[44px] flex items-center justify-center yume-glass-press yume-glass-focus"
            aria-label="Minimize player"
          >
            <ChevronDown className="w-5 h-5 relative z-10" />
          </button>

          <span className="relative z-10 text-[11px] font-semibold text-[#D0D0D0] tracking-wider uppercase">
            Now Playing {isTheaterMode && <span className="text-[#FF5F1F] font-normal">• Theater Mode</span>}
          </span>

          <button
            type="button"
            onClick={handleShare}
            className="relative -mr-1 text-[#F2F2F2]/85 hover:text-[#FF5F1F] rounded-full min-w-[44px] min-h-[44px] flex items-center justify-center yume-glass-press yume-glass-focus"
            aria-label="Share video"
          >
            <Share2 className="w-4 h-4 relative z-10" />
          </button>
        </div>
      )}

      {/* Main Content: Responsive layout with Theater Mode & Mobile Landscape Support */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain w-full">
        {isTheaterMode ? (
          /* THEATER MODE LAYOUT: Full-width cinema player on top with strictly bounded 16:9 aspect ratio */
          <div className="w-full pb-36 sm:pb-28">
            <div className="w-full bg-black flex justify-center border-b border-[#292929] shadow-2xl">
              <div 
                className="yume-player-stage w-full flex items-center justify-center mx-auto"
                style={{
                  height: 'calc(100dvh - 120px)',
                  maxHeight: 'calc(100dvh - 120px)',
                  maxWidth: 'calc((100dvh - 120px) * 16 / 9)',
                  aspectRatio: '16 / 9',
                }}
              >
                <VideoPlayer 
                  videoId={currentVideo.id} 
                  onEnded={handlePlayNextVideo}
                  isTheaterMode={true}
                  onToggleTheater={toggleTheaterMode}
                  onNextVideo={handlePlayNextVideo}
                  onFullscreenChange={setIsVideoFullscreen}
                  isActive={isPlayerOpen}
                />
              </div>
            </div>

            <div className="max-w-7xl mx-auto lg:grid lg:grid-cols-12 lg:gap-8 lg:p-6 pt-4">
              <div className="lg:col-span-8 space-y-3.5">
                {renderVideoMetadata()}
              </div>
              <div className="lg:col-span-4">
                {renderRelatedVideos()}
              </div>
            </div>
          </div>
        ) : (
          /* STANDARD LAYOUT: 2-column on desktop; fits cleanly on short mobile landscape viewports */
          <div className="max-w-7xl mx-auto lg:grid lg:grid-cols-12 lg:gap-8 lg:p-6 pb-36 sm:pb-28">
            <div className="lg:col-span-8 space-y-3.5">
              <div className="yume-player-stage shrink-0 w-full aspect-video bg-black sticky top-0 z-20 sm:static lg:rounded-2xl lg:overflow-hidden shadow-xl border-b border-[#292929] lg:border-none">
                <VideoPlayer 
                  videoId={currentVideo.id} 
                  onEnded={handlePlayNextVideo}
                  isTheaterMode={false}
                  onToggleTheater={toggleTheaterMode}
                  onNextVideo={handlePlayNextVideo}
                  onFullscreenChange={setIsVideoFullscreen}
                  isActive={isPlayerOpen}
                />
              </div>
              {renderVideoMetadata()}
            </div>

            <div className="lg:col-span-4">
              {renderRelatedVideos()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
