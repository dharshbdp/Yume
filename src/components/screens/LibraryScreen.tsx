import React, { useState } from 'react';
import { History, Bookmark, Trash2, Clock, Play } from 'lucide-react';
import { VideoCard } from '../common/VideoCard';
import { EmptyState } from '../common/EmptyState';
import { useStorage } from '../../context/StorageContext';
import { usePlayer } from '../../context/PlayerContext';
import { Screen, Video } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface LibraryScreenProps {
  onSelectScreen: (screen: Screen) => void;
  onShowToast: (message: string) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  onSelectScreen,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'history' | 'saved'>('history');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const { history, savedVideos, clearHistory, removeFromHistory, removeFromSaved } = useStorage();
  const { playVideo, currentVideo, isPlayerOpen } = usePlayer();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);

  const handleClearHistory = () => {
    triggerHaptic('medium');
    clearHistory();
    setShowClearConfirm(false);
    onShowToast('Watch history cleared');
  };

  const handleRemoveHistoryItem = (videoId: string) => {
    triggerHaptic('light');
    removeFromHistory(videoId);
    onShowToast('Removed from History');
  };

  const handleRemoveSavedItem = (videoId: string) => {
    triggerHaptic('light');
    removeFromSaved(videoId);
    onShowToast('Removed from Saved');
  };

  // Recently watched: first 5 items from history
  const recentWatched = history.slice(0, 5);

  return (
    <div
      className={`min-h-screen relative w-full pt-4 ${hasMiniPlayer ? 'pb-36' : 'pb-24'}`}
    >
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8">
        
        {/* Tabs Row with Refined Spacing */}
        <div className="flex items-center justify-between border-b border-[#292929] pb-3.5">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('history');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                activeTab === 'history'
                  ? 'bg-[#FF5F1F] text-white font-semibold shadow-sm'
                  : 'text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#222222]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>History ({history.length})</span>
            </button>

            <button
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('saved');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                activeTab === 'saved'
                  ? 'bg-[#FF5F1F] text-white font-semibold shadow-sm'
                  : 'text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#222222]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved ({savedVideos.length})</span>
            </button>
          </div>

          {/* Clear History Button */}
          {activeTab === 'history' && history.length > 0 && (
            <button
              onClick={() => {
                triggerHaptic('selection');
                setShowClearConfirm(true);
              }}
              className="flex items-center gap-1 text-xs text-[#A0A0A0] hover:text-[#FF5F1F] transition-colors p-1"
              title="Clear all watch history"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>

        {/* Confirmation Modal for Clearing History */}
        {showClearConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="bg-[#222222] border border-[#333333] rounded-2xl p-5 max-w-xs w-full shadow-2xl">
              <h4 className="text-sm font-semibold text-[#F2F2F2] mb-2">Clear Watch History?</h4>
              <p className="text-xs text-[#A0A0A0] leading-relaxed mb-4">
                This will remove all {history.length} video records stored on this device.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowClearConfirm(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#A0A0A0] hover:bg-[#292929]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleClearHistory}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#FF5F1F] hover:bg-[#e65115] text-white"
                >
                  Clear History
                </button>
              </div>
            </div>
          </div>
        )}

        {/* History Tab View */}
        {activeTab === 'history' && (
          <div className="mt-5 space-y-8">
            {history.length === 0 ? (
              <EmptyState
                icon={History}
                title="No Watch History"
                description="Videos you watch in Yume will appear here so you can easily resume them anytime."
                actionLabel="Explore Editorial Feed"
                onAction={() => onSelectScreen('home')}
              />
            ) : (
              <>
                {/* Recently Watched Highlight Section */}
                {recentWatched.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Clock className="w-4 h-4 text-[#FF5F1F]" />
                      <h3 className="text-xs font-semibold text-[#F2F2F2] uppercase tracking-wider">
                        Recently Watched
                      </h3>
                    </div>

                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
                      {recentWatched.map((video) => (
                        <div
                          key={`recent-${video.id}`}
                          onClick={() => {
                            triggerHaptic('light');
                            playVideo(video, video.progress);
                          }}
                          className="w-56 shrink-0 group cursor-pointer"
                        >
                          <div className="relative aspect-video rounded-[12px] overflow-hidden bg-[#222222] shadow-sm">
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              draggable={false}
                              className="w-full h-full object-cover pointer-events-none select-none group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <div className="w-8 h-8 rounded-full bg-[#191919]/80 backdrop-blur-md flex items-center justify-center">
                                <Play className="w-4 h-4 text-[#F2F2F2] fill-[#F2F2F2] ml-0.5" />
                              </div>
                            </div>
                            {video.duration && (
                              <span className="absolute bottom-1.5 right-1.5 bg-black/80 backdrop-blur-sm text-[10px] text-[#F2F2F2] font-semibold px-1 py-0.5 rounded">
                                {video.duration}
                              </span>
                            )}
                            {video.progress && video.progress > 5 && (
                              <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-black/60 z-10">
                                <div
                                  className="h-full bg-[#FF5F1F]"
                                  style={{
                                    width: `${Math.min(100, Math.max(15, Math.floor((video.progress / 300) * 100)))}%`,
                                  }}
                                />
                              </div>
                            )}
                          </div>
                          <h4 className="text-xs font-medium text-[#F2F2F2] line-clamp-1 mt-2 group-hover:text-[#FF5F1F] transition-colors">
                            {video.title}
                          </h4>
                          <p className="text-[11px] text-[#A0A0A0] truncate">{video.channelTitle}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* All Watch History Grid */}
                <div>
                  <h3 className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wider mb-4">
                    Full Watch History ({history.length})
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                    {history.map((video) => (
                      <VideoCard
                        key={`${video.id}-${video.watchedAt}`}
                        video={video}
                        variant="large"
                        onShowToast={onShowToast}
                        onRemove={() => handleRemoveHistoryItem(video.id)}
                        removeLabel="Remove from history"
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Saved Videos Tab View */}
        {activeTab === 'saved' && (
          <div className="mt-5">
            {savedVideos.length === 0 ? (
              <EmptyState
                icon={Bookmark}
                title="No Saved Videos"
                description="Bookmark editorial films and documentaries to curate your personal library."
                actionLabel="Discover Content"
                onAction={() => onSelectScreen('home')}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                {savedVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    variant="large"
                    onShowToast={onShowToast}
                    onRemove={() => handleRemoveSavedItem(video.id)}
                    removeLabel="Remove from saved"
                  />
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
