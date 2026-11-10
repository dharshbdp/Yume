import React, { useState, useEffect } from 'react';
import { 
  ChevronDown, 
  Bookmark, 
  Check, 
  Share2, 
  Eye, 
  Clock, 
  Sparkles,
  Gauge
} from 'lucide-react';
import { VideoPlayer } from './VideoPlayer';
import { VideoCard } from '../common/VideoCard';
import { usePlayer } from '../../context/PlayerContext';
import { useStorage } from '../../context/StorageContext';
import { fetchRelatedVideos, formatPublishedDate } from '../../api/youtube';
import { Video } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface PlayerSheetProps {
  onShowToast: (message: string) => void;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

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
  const { isSaved, toggleSaveVideo } = useStorage();

  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [relatedVideos, setRelatedVideos] = useState<Video[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);

  useEffect(() => {
    if (!currentVideo) return;
    let isCancelled = false;
    setDescriptionExpanded(false);
    setShowSpeedMenu(false);
    setPlaybackRate(1);

    setLoadingRelated(true);
    fetchRelatedVideos(currentVideo.id, currentVideo.title)
      .then((videos) => {
        if (!isCancelled) {
          setRelatedVideos(videos);
          setLoadingRelated(false);
        }
      })
      .catch(() => {
        if (!isCancelled) setLoadingRelated(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [currentVideo?.id]);

  // Keyboard navigation & playback shortcuts when player is open
  useEffect(() => {
    if (!isPlayerOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        minimizePlayer();
      } else if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        if (playerRef.current) {
          if (isPlaying) {
            playerRef.current.pauseVideo();
            setIsPlaying(false);
          } else {
            playerRef.current.playVideo();
            setIsPlaying(true);
          }
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
          const curr = playerRef.current.getCurrentTime();
          playerRef.current.seekTo(Math.max(0, curr - 10), true);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
          const curr = playerRef.current.getCurrentTime();
          playerRef.current.seekTo(curr + 10, true);
        }
      } else if (e.key === 'm') {
        e.preventDefault();
        if (playerRef.current) {
          if (playerRef.current.isMuted()) {
            playerRef.current.unMute();
            onShowToast('Unmuted');
          } else {
            playerRef.current.mute();
            onShowToast('Muted');
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlayerOpen, isPlaying, minimizePlayer, setIsPlaying, playerRef, onShowToast]);

  if (!currentVideo) return null;

  const saved = isSaved(currentVideo.id);

  const handleToggleSave = () => {
    triggerHaptic('light');
    const nowSaved = toggleSaveVideo(currentVideo);
    onShowToast(nowSaved ? 'Saved to Library' : 'Removed from Library');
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

  return (
    <div 
      className={`fixed inset-0 z-50 bg-[#191919] flex flex-col overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
        isPlayerOpen 
          ? 'translate-y-0 opacity-100 pointer-events-auto' 
          : 'translate-y-full opacity-0 pointer-events-none'
      }`}
      style={{
        height: '100dvh',
        maxHeight: '100dvh',
      }}
    >
      {/* Top Header Bar */}
      <div className="shrink-0 h-11 px-3 sm:px-6 flex items-center justify-between bg-[#191919] border-b border-[#222222] max-w-7xl mx-auto w-full z-30 pt-[env(safe-area-inset-top,0px)]">
        <button
          onClick={() => {
            triggerHaptic('selection');
            minimizePlayer();
          }}
          className="p-2 -ml-1 text-[#A0A0A0] hover:text-[#F2F2F2] rounded-full active:scale-90 transition-transform min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Minimize player"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        <span className="text-[11px] font-semibold text-[#A0A0A0] tracking-wider uppercase">
          Now Playing
        </span>

        <button
          onClick={handleShare}
          className="p-2 -mr-1 text-[#A0A0A0] hover:text-[#FF5F1F] rounded-full active:scale-90 transition-transform min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Share video"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content: Responsive layout */}
      <div className="flex-1 overflow-y-auto overscroll-contain w-full">
        <div className="max-w-7xl mx-auto lg:grid lg:grid-cols-12 lg:gap-8 lg:p-6 pb-36 sm:pb-28">
          
          {/* Left Column on Desktop / Top section on Mobile: Player + Details */}
          <div className="lg:col-span-8 space-y-3.5">
            {/* 16:9 Video Player Container (Sticky on mobile with elevation, rounded on desktop) */}
            <div className="shrink-0 w-full aspect-video max-h-[calc(100dvh-52px)] bg-black sticky top-0 z-20 sm:static lg:rounded-2xl lg:overflow-hidden shadow-xl border-b border-[#292929] lg:border-none transition-all duration-200">
              <VideoPlayer 
                videoId={currentVideo.id} 
                onEnded={() => {
                  if (relatedVideos.length > 0) {
                    playVideo(relatedVideos[0]);
                  }
                }}
              />
            </div>

            {/* Video Metadata & Actions with mobile-optimized padding */}
            <div className="px-3.5 sm:px-4 lg:px-0 space-y-3.5">
              <div>
                <h1 className="text-[15px] sm:text-xl font-semibold text-[#F2F2F2] leading-snug">
                  {currentVideo.title}
                </h1>

                <div className="flex items-center gap-2 mt-1.5 text-xs text-[#A0A0A0]">
                  {currentVideo.viewCount && (
                    <span className="flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5 text-[#A0A0A0]/70" />
                      {currentVideo.viewCount}
                    </span>
                  )}
                  {currentVideo.publishedAt && (
                    <>
                      <span className="text-[#333333]">•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#A0A0A0]/70" />
                        {formatPublishedDate(currentVideo.publishedAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Action Buttons Row */}
              <div className="flex items-center gap-2.5 pt-0.5 relative">
                <button
                  onClick={handleToggleSave}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 min-h-[44px] ${
                    saved
                      ? 'bg-[#FF5F1F] border-[#FF5F1F] text-white shadow-md'
                      : 'bg-[#222222] border-[#333333] text-[#F2F2F2] hover:bg-[#292929]'
                  }`}
                >
                  {saved ? <Check className="w-4 h-4 stroke-[3]" /> : <Bookmark className="w-4 h-4" />}
                  <span>{saved ? 'Saved' : 'Save'}</span>
                </button>

                {/* Speed selector */}
                <div className="relative">
                  <button
                    onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold border transition-all active:scale-95 min-h-[44px] ${
                      playbackRate !== 1
                        ? 'bg-[#FF5F1F] border-[#FF5F1F] text-white'
                        : 'bg-[#222222] border-[#333333] text-[#F2F2F2] hover:bg-[#292929]'
                    }`}
                    title="Playback speed"
                  >
                    <Gauge className="w-4 h-4" />
                    <span>{playbackRate}x</span>
                  </button>

                  {/* Dropdown menu */}
                  {showSpeedMenu && (
                    <div className="absolute bottom-full mb-2 right-0 bg-[#222222] border border-[#333333] rounded-xl py-1 px-1 shadow-2xl z-30 min-w-[90px] animate-fade-in">
                      {PLAYBACK_RATES.map((rate) => (
                        <button
                          key={rate}
                          onClick={() => handleSetRate(rate)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                            playbackRate === rate
                              ? 'bg-[#FF5F1F] text-white font-semibold'
                              : 'text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929]'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={handleShare}
                  className="flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-xl text-xs font-semibold bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:bg-[#292929] active:scale-95 transition-all min-h-[44px]"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
              </div>

              {/* Channel Identity */}
              <div className="flex items-center justify-between py-2.5 border-y border-[#292929]">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#292929] border border-[#333333] flex items-center justify-center text-[#F2F2F2] font-semibold text-xs shrink-0">
                    {currentVideo.channelTitle.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-semibold text-[#F2F2F2] truncate">
                      {currentVideo.channelTitle}
                    </h3>
                    <p className="text-[10px] text-[#A0A0A0]">Creator</p>
                  </div>
                </div>
              </div>

              {/* Expandable Description Box */}
              {currentVideo.description && (
                <div
                  onClick={() => setDescriptionExpanded(!descriptionExpanded)}
                  className="bg-[#222222] border border-[#2e2e2e] rounded-xl p-3 text-xs cursor-pointer hover:border-[#383838] transition-colors"
                >
                  <p
                    className={`text-[#A0A0A0] leading-relaxed whitespace-pre-line text-xs ${
                      descriptionExpanded ? '' : 'line-clamp-2'
                    }`}
                  >
                    {currentVideo.description}
                  </p>
                  <button className="mt-1.5 text-xs font-semibold text-[#FF5F1F] hover:underline">
                    {descriptionExpanded ? 'Show less' : 'Show more'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Column on Desktop / Below Video Info on Mobile: Related Videos */}
          <div className="lg:col-span-4 px-3.5 sm:px-4 lg:px-0 pt-5 lg:pt-0">
            <div className="flex items-center gap-1.5 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F]" />
              <h3 className="text-xs sm:text-sm font-semibold text-[#F2F2F2] tracking-tight uppercase tracking-wider">
                Related Editorial
              </h3>
            </div>

            {loadingRelated ? (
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
                {relatedVideos.map((video) => (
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

        </div>
      </div>
    </div>
  );
};
