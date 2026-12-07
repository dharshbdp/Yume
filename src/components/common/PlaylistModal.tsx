import React, { useState, useEffect } from 'react';
import { X, Play, AlertCircle } from 'lucide-react';
import { YouTubeIcon } from './YouTubeIcon';
import { YouTubePlaylist, Video } from '../../types';
import { fetchPlaylistVideos } from '../../api/youtubeAuthenticated';
import { usePlayer } from '../../context/PlayerContext';
import { triggerHaptic } from '../../utils/haptics';

interface PlaylistModalProps {
  playlist: YouTubePlaylist | null;
  onClose: () => void;
  onShowToast: (message: string) => void;
}

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  playlist,
  onClose,
  onShowToast,
}) => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const { playVideo } = usePlayer();

  useEffect(() => {
    if (!playlist) return;

    let isMounted = true;
    setIsLoading(true);
    setError(null);

    fetchPlaylistVideos(playlist.id)
      .then((res) => {
        if (isMounted) {
          setVideos(res.videos);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err?.message || 'Failed to load playlist videos');
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [playlist]);

  if (!playlist) return null;

  const handlePlayAll = () => {
    if (videos.length > 0) {
      triggerHaptic('medium');
      playVideo(videos[0]);
      onShowToast(`Playing playlist: ${playlist.title}`);
      onClose();
    }
  };

  const handleSelectVideo = (video: Video) => {
    triggerHaptic('light');
    playVideo(video);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div 
        className="w-full sm:max-w-2xl bg-[#191919] border-t sm:border border-[#333333] rounded-t-[20px] sm:rounded-2xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden animate-slide-up pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Playlist Header */}
        <div className="p-4 sm:p-5 border-b border-[#292929] flex items-start gap-4 relative">
          <div className="w-24 sm:w-32 aspect-video shrink-0 rounded-lg overflow-hidden bg-[#222222] border border-[#333333]">
            {playlist.thumbnailUrl ? (
              <img
                src={playlist.thumbnailUrl}
                alt={playlist.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#A0A0A0]">
                <YouTubeIcon className="w-6 h-6" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 pr-8">
            <span className="text-[10px] font-semibold tracking-wider uppercase text-[#FF5F1F]">
              Playlist • {playlist.itemCount} videos
            </span>
            <h3 className="text-sm sm:text-base font-bold text-[#F2F2F2] line-clamp-1 mt-0.5">
              {playlist.title}
            </h3>
            <p className="text-xs text-[#A0A0A0] truncate mt-0.5">
              {playlist.channelTitle}
            </p>

            {videos.length > 0 && (
              <button
                onClick={handlePlayAll}
                className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#FF5F1F] text-white hover:bg-[#e65115] transition-all active:scale-95 shadow-sm"
              >
                <Play className="w-3 h-3 fill-white" />
                <span>Play All</span>
              </button>
            )}
          </div>

          <button
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="absolute top-4 right-4 p-1.5 rounded-full text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video List */}
        <div className="p-3 sm:p-5 overflow-y-auto flex-1 space-y-2">
          {isLoading ? (
            <div className="space-y-3 py-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex gap-3 animate-pulse">
                  <div className="w-24 sm:w-32 aspect-video bg-[#222222] rounded-lg shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 bg-[#292929] rounded w-3/4" />
                    <div className="h-2.5 bg-[#292929] rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="py-8 text-center space-y-2 text-rose-400">
              <AlertCircle className="w-6 h-6 mx-auto" />
              <p className="text-xs">{error}</p>
            </div>
          ) : videos.length === 0 ? (
            <div className="py-8 text-center text-[#A0A0A0] text-xs">
              No playable videos found in this playlist.
            </div>
          ) : (
            videos.map((vid, index) => (
              <div
                key={`${vid.id}-${index}`}
                onClick={() => handleSelectVideo(vid)}
                className="flex items-center gap-3 p-2 rounded-xl hover:bg-[#222222] transition-colors cursor-pointer group"
              >
                <span className="text-xs font-mono text-[#A0A0A0]/60 w-4 text-center shrink-0">
                  {index + 1}
                </span>

                <div className="w-24 sm:w-28 aspect-video rounded-lg overflow-hidden bg-[#222222] shrink-0 relative">
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play className="w-4 h-4 text-white fill-white" />
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-medium text-[#F2F2F2] line-clamp-1 group-hover:text-[#FF5F1F] transition-colors">
                    {vid.title}
                  </h4>
                  <p className="text-[11px] text-[#A0A0A0] truncate mt-0.5">
                    {vid.channelTitle}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
