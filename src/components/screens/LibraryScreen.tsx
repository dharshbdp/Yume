import React, { useState, useEffect } from 'react';
import {
  History,
  Bookmark,
  Heart,
  ListVideo,
  Users,
  Trash2,
  Clock,
  Play,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  Plus,
  ArrowUp,
  ArrowDown,
  FolderPlus,
  X,
} from 'lucide-react';
import { VideoCard } from '../common/VideoCard';
import { EmptyState } from '../common/EmptyState';
import { PlaylistModal } from '../common/PlaylistModal';
import { YouTubeIcon } from '../common/YouTubeIcon';
import { useStorage } from '../../context/StorageContext';
import { usePlayer } from '../../context/PlayerContext';
import { useAuth } from '../../context/AuthContext';
import {
  fetchMyLikedVideos,
  fetchMyPlaylists,
  fetchMySubscriptions,
  fetchChannelVideos,
} from '../../api/youtubeAuthenticated';
import { Screen, Video, LibraryTab, YouTubePlaylist, YouTubeSubscription, LocalPlaylist } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface LibraryScreenProps {
  onSelectScreen: (screen: Screen) => void;
  onShowToast: (message: string) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  onSelectScreen,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<LibraryTab>('history');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Authenticated YouTube data states
  const [likedVideos, setLikedVideos] = useState<Video[]>([]);
  const [isLoadingLiked, setIsLoadingLiked] = useState<boolean>(false);
  const [likedError, setLikedError] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<YouTubePlaylist[]>([]);
  const [isLoadingPlaylists, setIsLoadingPlaylists] = useState<boolean>(false);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<YouTubePlaylist | null>(null);

  const [subscriptions, setSubscriptions] = useState<YouTubeSubscription[]>([]);
  const [isLoadingSubscriptions, setIsLoadingSubscriptions] = useState<boolean>(false);
  const [subscriptionsError, setSubscriptionsError] = useState<string | null>(null);

  // Subscriptions channel feed state
  const [selectedSubChannel, setSelectedSubChannel] = useState<YouTubeSubscription | null>(null);
  const [channelVideos, setChannelVideos] = useState<Video[]>([]);
  const [isLoadingChannelVideos, setIsLoadingChannelVideos] = useState<boolean>(false);
  const [channelVideosError, setChannelVideosError] = useState<string | null>(null);

  // Local Custom Playlists state
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [selectedLocalPlaylist, setSelectedLocalPlaylist] = useState<LocalPlaylist | null>(null);

  const { 
    history, 
    savedVideos, 
    clearHistory, 
    removeFromHistory, 
    removeFromSaved,
    localPlaylists,
    createPlaylist,
    deletePlaylist,
    removeVideoFromPlaylist,
    reorderPlaylist,
  } = useStorage();
  const { playVideo, currentVideo, isPlayerOpen } = usePlayer();
  const { isAuthenticated, user, signIn } = useAuth();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);

  // Keep selectedLocalPlaylist in sync when updated
  const activeSelectedLocal = selectedLocalPlaylist 
    ? localPlaylists.find((p) => p.id === selectedLocalPlaylist.id) || null
    : null;

  // Fetch Liked Videos when tab becomes active and user is authenticated
  useEffect(() => {
    if (activeTab === 'liked' && isAuthenticated && likedVideos.length === 0 && !isLoadingLiked) {
      setIsLoadingLiked(true);
      setLikedError(null);
      fetchMyLikedVideos()
        .then((res) => setLikedVideos(res.videos))
        .catch((err) => setLikedError(err?.message || 'Failed to load liked videos'))
        .finally(() => setIsLoadingLiked(false));
    }
  }, [activeTab, isAuthenticated, likedVideos.length, isLoadingLiked]);

  // Fetch Playlists when tab becomes active
  useEffect(() => {
    if (activeTab === 'playlists' && isAuthenticated && playlists.length === 0 && !isLoadingPlaylists) {
      setIsLoadingPlaylists(true);
      setPlaylistsError(null);
      fetchMyPlaylists()
        .then((res) => setPlaylists(res.playlists))
        .catch((err) => setPlaylistsError(err?.message || 'Failed to load playlists'))
        .finally(() => setIsLoadingPlaylists(false));
    }
  }, [activeTab, isAuthenticated, playlists.length, isLoadingPlaylists]);

  // Fetch Subscriptions when tab becomes active
  useEffect(() => {
    if (activeTab === 'subscriptions' && isAuthenticated && subscriptions.length === 0 && !isLoadingSubscriptions) {
      setIsLoadingSubscriptions(true);
      setSubscriptionsError(null);
      fetchMySubscriptions()
        .then((res) => setSubscriptions(res.subscriptions))
        .catch((err) => setSubscriptionsError(err?.message || 'Failed to load subscriptions'))
        .finally(() => setIsLoadingSubscriptions(false));
    }
  }, [activeTab, isAuthenticated, subscriptions.length, isLoadingSubscriptions]);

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

  const handleSelectChannel = (sub: YouTubeSubscription) => {
    triggerHaptic('light');
    if (selectedSubChannel?.channelId === sub.channelId) {
      setSelectedSubChannel(null);
      setChannelVideos([]);
      return;
    }
    setSelectedSubChannel(sub);
    setIsLoadingChannelVideos(true);
    setChannelVideosError(null);
    fetchChannelVideos(sub.channelId)
      .then((res) => setChannelVideos(res.videos))
      .catch((err) => setChannelVideosError(err?.message || 'Failed to load channel uploads'))
      .finally(() => setIsLoadingChannelVideos(false));
  };

  const recentWatched = history.slice(0, 5);

  return (
    <div className={`min-h-screen relative w-full pt-4 ${hasMiniPlayer ? 'pb-safe-nav-player lg:pb-24' : 'pb-safe-nav lg:pb-14'}`}>
      <div className="max-w-7xl mx-auto yume-safe-x">
        
        {/* Navigation Tabs Bar (Liquid Glass Capsules) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 gap-3">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 py-1 sm:mx-0 sm:px-0">
            {/* Local Device Tabs */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('history');
              }}
              className={`relative flex items-center gap-1.5 px-3.5 rounded-full text-xs font-medium whitespace-nowrap min-h-[44px] yume-glass yume-glass-press yume-glass-focus ${
                activeTab === 'history'
                  ? 'yume-glass--accent text-white font-semibold'
                  : 'yume-glass--control text-[#E2E2E2] hover:text-[#F2F2F2]'
              }`}
            >
              <History className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">History ({history.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('saved');
              }}
              className={`relative flex items-center gap-1.5 px-3.5 rounded-full text-xs font-medium whitespace-nowrap min-h-[44px] yume-glass yume-glass-press yume-glass-focus ${
                activeTab === 'saved'
                  ? 'yume-glass--accent text-white font-semibold'
                  : 'yume-glass--control text-[#E2E2E2] hover:text-[#F2F2F2]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Saved ({savedVideos.length})</span>
            </button>

            {/* Visual Divider */}
            <div className="h-5 w-px bg-white/15 mx-0.5 shrink-0" />

            {/* Cloud YouTube Tabs */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('liked');
              }}
              className={`relative flex items-center gap-1.5 px-3.5 rounded-full text-xs font-medium whitespace-nowrap min-h-[44px] yume-glass yume-glass-press yume-glass-focus ${
                activeTab === 'liked'
                  ? 'yume-glass--accent text-white font-semibold'
                  : 'yume-glass--control text-[#E2E2E2] hover:text-[#F2F2F2]'
              }`}
            >
              <Heart className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Liked {isAuthenticated && likedVideos.length > 0 ? `(${likedVideos.length})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('playlists');
              }}
              className={`relative flex items-center gap-1.5 px-3.5 rounded-full text-xs font-medium whitespace-nowrap min-h-[44px] yume-glass yume-glass-press yume-glass-focus ${
                activeTab === 'playlists'
                  ? 'yume-glass--accent text-white font-semibold'
                  : 'yume-glass--control text-[#E2E2E2] hover:text-[#F2F2F2]'
              }`}
            >
              <ListVideo className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Playlists {isAuthenticated && playlists.length > 0 ? `(${playlists.length})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('subscriptions');
              }}
              className={`relative flex items-center gap-1.5 px-3.5 rounded-full text-xs font-medium whitespace-nowrap min-h-[44px] yume-glass yume-glass-press yume-glass-focus ${
                activeTab === 'subscriptions'
                  ? 'yume-glass--accent text-white font-semibold'
                  : 'yume-glass--control text-[#E2E2E2] hover:text-[#F2F2F2]'
              }`}
            >
              <Users className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Subscriptions {isAuthenticated && subscriptions.length > 0 ? `(${subscriptions.length})` : ''}</span>
            </button>
          </div>

          {/* Clear History Button (Only for History Tab) */}
          {activeTab === 'history' && history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setShowClearConfirm(true);
              }}
              className="relative flex items-center gap-1.5 text-xs text-[#D0D0D0] hover:text-[#FF5F1F] min-h-[44px] px-3.5 rounded-full yume-glass yume-glass--control yume-glass-press yume-glass-focus shrink-0 self-end sm:self-auto"
              title="Clear all watch history"
            >
              <Trash2 className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Clear History</span>
            </button>
          )}
        </div>

        {/* Confirmation Modal for Clearing History */}
        {showClearConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="bg-[#222222] border border-[#333333] rounded-2xl p-5 max-w-xs w-full max-h-[90dvh] overflow-y-auto shadow-2xl">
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

        {/* TAB 1: HISTORY (LOCAL) */}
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

                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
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

        {/* TAB 2: SAVED (LOCAL BOOKMARKS) */}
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

        {/* TAB 3: LIKED VIDEOS (YOUTUBE ACCOUNT) */}
        {activeTab === 'liked' && (
          <div className="mt-5">
            {!isAuthenticated ? (
              <div className="bg-[#222222] border border-[#333333] rounded-2xl p-6 text-center max-w-md mx-auto my-8 space-y-4 shadow-sm">
                <div className="w-12 h-12 rounded-full bg-[#292929] border border-[#3a3a3a] flex items-center justify-center mx-auto text-[#FF5F1F]">
                  <Heart className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#F2F2F2]">
                    Sync Your Liked Videos
                  </h3>
                  <p className="text-xs text-[#A0A0A0] leading-relaxed">
                    Connect your Google account to access your personal YouTube liked videos directly inside Yume.
                  </p>
                </div>
                <button
                  onClick={() => signIn('consent')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#F2F2F2] text-[#191919] hover:bg-white transition-all shadow-md active:scale-95"
                >
                  <YouTubeIcon className="w-4 h-4 text-[#FF5F1F]" />
                  <span>Connect with Google</span>
                </button>
              </div>
            ) : isLoadingLiked ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                {[...Array(8)].map((_, i) => (
                  <div key={i} className="animate-pulse space-y-3">
                    <div className="aspect-video bg-[#222222] rounded-xl" />
                    <div className="h-3.5 bg-[#292929] rounded w-5/6" />
                    <div className="h-3 bg-[#292929] rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : likedError ? (
              <div className="py-12 text-center space-y-3 text-rose-400">
                <AlertCircle className="w-8 h-8 mx-auto" />
                <p className="text-xs">{likedError}</p>
                <button
                  onClick={() => {
                    setLikedVideos([]);
                    setIsLoadingLiked(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:border-[#FF5F1F]"
                >
                  Retry
                </button>
              </div>
            ) : likedVideos.length === 0 ? (
              <EmptyState
                icon={Heart}
                title="No Liked Videos Found"
                description="Videos you like on YouTube will appear in this section."
                actionLabel="Explore Editorial Feed"
                onAction={() => onSelectScreen('home')}
              />
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wider">
                    Liked on YouTube ({likedVideos.length})
                  </h3>
                  <span className="text-[11px] text-[#A0A0A0]/70 font-mono">
                    Synced with {user?.email}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                  {likedVideos.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="large"
                      onShowToast={onShowToast}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PLAYLISTS (LOCAL CUSTOM + YOUTUBE ACCOUNT) */}
        {activeTab === 'playlists' && (
          <div className="mt-5 space-y-8">
            {/* SECTION 4A: CUSTOM LOCAL PLAYLISTS */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-xs font-semibold text-[#F2F2F2] uppercase tracking-wider flex items-center gap-1.5">
                    <ListVideo className="w-4 h-4 text-[#FF5F1F]" />
                    <span>Custom Playlists ({localPlaylists.length})</span>
                  </h3>
                  <p className="text-[11px] text-[#A0A0A0] mt-0.5">
                    Locally organized collections available offline
                  </p>
                </div>
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    setNewPlaylistTitle('');
                    setNewPlaylistDesc('');
                    setIsCreatePlaylistOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#FF5F1F] text-white hover:bg-[#e65115] transition-all shadow-sm active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Playlist</span>
                </button>
              </div>

              {localPlaylists.length === 0 ? (
                <div className="bg-[#222222]/60 border border-[#2e2e2e] rounded-2xl p-6 text-center max-w-md mx-auto my-4 space-y-3">
                  <FolderPlus className="w-8 h-8 text-[#A0A0A0]/60 mx-auto" />
                  <p className="text-xs text-[#A0A0A0]">
                    You haven't created any custom playlists yet. Tap <strong className="text-[#F2F2F2]">New Playlist</strong> above to start organizing your curated library.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                  {localPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedLocalPlaylist(pl);
                      }}
                      className="bg-[#222222] border border-[#2e2e2e] hover:border-[#FF5F1F]/40 rounded-xl overflow-hidden group cursor-pointer transition-all flex flex-col shadow-sm"
                    >
                      <div className="relative aspect-video bg-[#191919] overflow-hidden">
                        {pl.videos.length > 0 && pl.videos[0].thumbnailUrl ? (
                          <img
                            src={pl.videos[0].thumbnailUrl}
                            alt={pl.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#A0A0A0]">
                            <ListVideo className="w-8 h-8" />
                          </div>
                        )}
                        <span className="absolute bottom-2 right-2 bg-black/85 backdrop-blur-sm text-[10px] font-semibold text-white px-2 py-0.5 rounded-md flex items-center gap-1 border border-white/10">
                          <ListVideo className="w-3 h-3 text-[#FF5F1F]" />
                          <span>{pl.videos.length}</span>
                        </span>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between">
                        <div>
                          <h4 className="text-xs font-semibold text-[#F2F2F2] line-clamp-2 group-hover:text-[#FF5F1F] transition-colors leading-snug">
                            {pl.title}
                          </h4>
                          {pl.description && (
                            <p className="text-[11px] text-[#A0A0A0] mt-1 line-clamp-1">
                              {pl.description}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 pt-2 border-t border-[#292929] flex items-center justify-between text-[11px] text-[#A0A0A0]">
                          <span>Manage Playlist</span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#A0A0A0] group-hover:text-[#FF5F1F] group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SECTION 4B: YOUTUBE ACCOUNT PLAYLISTS */}
            <div className="pt-6 border-t border-[#292929]">
            {!isAuthenticated ? (
              <div className="bg-[#222222] border border-[#333333] rounded-2xl p-6 text-center max-w-md mx-auto my-8 space-y-4 shadow-sm">
                <div className="w-12 h-12 rounded-full bg-[#292929] border border-[#3a3a3a] flex items-center justify-center mx-auto text-[#FF5F1F]">
                  <ListVideo className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#F2F2F2]">
                    Access Your YouTube Playlists
                  </h3>
                  <p className="text-xs text-[#A0A0A0] leading-relaxed">
                    Sign in to browse, open, and stream your custom playlists in Yume's mobile-first player.
                  </p>
                </div>
                <button
                  onClick={() => signIn('consent')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#F2F2F2] text-[#191919] hover:bg-white transition-all shadow-md active:scale-95"
                >
                  <YouTubeIcon className="w-4 h-4 text-[#FF5F1F]" />
                  <span>Connect with Google</span>
                </button>
              </div>
            ) : isLoadingPlaylists ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="animate-pulse space-y-3">
                    <div className="aspect-video bg-[#222222] rounded-xl" />
                    <div className="h-3.5 bg-[#292929] rounded w-4/5" />
                    <div className="h-3 bg-[#292929] rounded w-1/3" />
                  </div>
                ))}
              </div>
            ) : playlistsError ? (
              <div className="py-12 text-center space-y-3 text-rose-400">
                <AlertCircle className="w-8 h-8 mx-auto" />
                <p className="text-xs">{playlistsError}</p>
              </div>
            ) : playlists.length === 0 ? (
              <EmptyState
                icon={ListVideo}
                title="No Playlists Found"
                description="Playlists created on your YouTube account will show up here."
                actionLabel="Explore Feed"
                onAction={() => onSelectScreen('home')}
              />
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wider">
                    Your YouTube Playlists ({playlists.length})
                  </h3>
                  <span className="text-[11px] text-[#A0A0A0]/70 font-mono">
                    Synced with {user?.email}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                  {playlists.map((playlist) => (
                    <div
                      key={playlist.id}
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedPlaylist(playlist);
                      }}
                      className="bg-[#222222] border border-[#2e2e2e] rounded-xl overflow-hidden group cursor-pointer hover:border-[#FF5F1F]/40 transition-all flex flex-col shadow-sm"
                    >
                      <div className="relative aspect-video bg-[#191919] overflow-hidden">
                        {playlist.thumbnailUrl ? (
                          <img
                            src={playlist.thumbnailUrl}
                            alt={playlist.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#A0A0A0]">
                            <ListVideo className="w-8 h-8" />
                          </div>
                        )}
                        <span className="absolute bottom-2 right-2 bg-black/85 backdrop-blur-sm text-[10px] font-semibold text-white px-2 py-0.5 rounded-md flex items-center gap-1 border border-white/10">
                          <ListVideo className="w-3 h-3 text-[#FF5F1F]" />
                          <span>{playlist.itemCount}</span>
                        </span>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between">
                        <div>
                          <h4 className="text-xs font-semibold text-[#F2F2F2] line-clamp-2 group-hover:text-[#FF5F1F] transition-colors leading-snug">
                            {playlist.title}
                          </h4>
                          <p className="text-[11px] text-[#A0A0A0] mt-1 truncate">
                            {playlist.channelTitle}
                          </p>
                        </div>

                        <div className="mt-3 pt-2 border-t border-[#292929] flex items-center justify-between text-[11px] text-[#A0A0A0]">
                          <span>Open Playlist</span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#A0A0A0] group-hover:text-[#FF5F1F] group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            </div>
          </div>
        )}

        {/* TAB 5: SUBSCRIPTIONS (YOUTUBE ACCOUNT & CHANNEL FEED) */}
        {activeTab === 'subscriptions' && (
          <div className="mt-5 space-y-6">
            {!isAuthenticated ? (
              <div className="bg-[#222222] border border-[#333333] rounded-2xl p-6 text-center max-w-md mx-auto my-8 space-y-4 shadow-sm">
                <div className="w-12 h-12 rounded-full bg-[#292929] border border-[#3a3a3a] flex items-center justify-center mx-auto text-[#FF5F1F]">
                  <Users className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#F2F2F2]">
                    Sync Your Subscribed Channels
                  </h3>
                  <p className="text-xs text-[#A0A0A0] leading-relaxed">
                    Connect your account to browse your subscribed channels and explore their latest video uploads.
                  </p>
                </div>
                <button
                  onClick={() => signIn('consent')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#F2F2F2] text-[#191919] hover:bg-white transition-all shadow-md active:scale-95"
                >
                  <YouTubeIcon className="w-4 h-4 text-[#FF5F1F]" />
                  <span>Connect with Google</span>
                </button>
              </div>
            ) : isLoadingSubscriptions ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
                {[...Array(12)].map((_, i) => (
                  <div key={i} className="animate-pulse bg-[#222222] p-4 rounded-xl flex flex-col items-center space-y-2">
                    <div className="w-14 h-14 rounded-full bg-[#292929]" />
                    <div className="h-3 bg-[#292929] rounded w-3/4" />
                  </div>
                ))}
              </div>
            ) : subscriptionsError ? (
              <div className="py-12 text-center space-y-3 text-rose-400">
                <AlertCircle className="w-8 h-8 mx-auto" />
                <p className="text-xs">{subscriptionsError}</p>
              </div>
            ) : subscriptions.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No Subscriptions Found"
                description="Channels you subscribe to on YouTube will be listed here."
                actionLabel="Explore Feed"
                onAction={() => onSelectScreen('home')}
              />
            ) : (
              <div className="space-y-6">
                {/* Horizontal Channel Selector Bar */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wider">
                      Subscribed Channels ({subscriptions.length})
                    </h3>
                    {selectedSubChannel && (
                      <button
                        onClick={() => {
                          setSelectedSubChannel(null);
                          setChannelVideos([]);
                        }}
                        className="text-xs text-[#FF5F1F] hover:underline"
                      >
                        View All Channels
                      </button>
                    )}
                  </div>

                  <div className="flex gap-3 overflow-x-auto no-scrollbar py-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
                    {subscriptions.map((sub) => {
                      const isSelected = selectedSubChannel?.channelId === sub.channelId;
                      return (
                        <button
                          key={sub.id}
                          onClick={() => handleSelectChannel(sub)}
                          className="flex flex-col items-center shrink-0 w-16 group text-center focus:outline-none transition-all"
                        >
                          <div
                            className={`w-12 h-12 rounded-full overflow-hidden p-0.5 border-2 transition-all ${
                              isSelected
                                ? 'border-[#FF5F1F] scale-105'
                                : 'border-[#333333] group-hover:border-[#666666]'
                            }`}
                          >
                            <img
                              src={sub.thumbnailUrl}
                              alt={sub.title}
                              className="w-full h-full object-cover rounded-full"
                            />
                          </div>
                          <span
                            className={`text-[10px] mt-1 line-clamp-1 w-full transition-colors ${
                              isSelected ? 'text-[#FF5F1F] font-semibold' : 'text-[#A0A0A0] group-hover:text-[#F2F2F2]'
                            }`}
                          >
                            {sub.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Channel Uploads Feed when a channel is selected */}
                {selectedSubChannel ? (
                  <div className="space-y-4 pt-2 border-t border-[#292929]">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={selectedSubChannel.thumbnailUrl}
                          alt={selectedSubChannel.title}
                          className="w-7 h-7 rounded-full object-cover border border-[#444444]"
                        />
                        <div>
                          <h4 className="text-xs font-semibold text-[#F2F2F2]">
                            {selectedSubChannel.title} • Recent Uploads
                          </h4>
                        </div>
                      </div>
                    </div>

                    {isLoadingChannelVideos ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                        {[...Array(6)].map((_, i) => (
                          <div key={i} className="animate-pulse space-y-3">
                            <div className="aspect-video bg-[#222222] rounded-xl" />
                            <div className="h-3.5 bg-[#292929] rounded w-5/6" />
                            <div className="h-3 bg-[#292929] rounded w-1/2" />
                          </div>
                        ))}
                      </div>
                    ) : channelVideosError ? (
                      <div className="py-8 text-center text-rose-400 text-xs">
                        {channelVideosError}
                      </div>
                    ) : channelVideos.length === 0 ? (
                      <div className="py-8 text-center text-[#A0A0A0] text-xs">
                        No recent videos found for this channel.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                        {channelVideos.map((video) => (
                          <VideoCard
                            key={video.id}
                            video={video}
                            variant="large"
                            onShowToast={onShowToast}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* Channels Overview Grid */
                  <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 sm:gap-4">
                    {subscriptions.map((sub) => (
                      <div
                        key={sub.id}
                        onClick={() => handleSelectChannel(sub)}
                        className="bg-[#222222] border border-[#2e2e2e] hover:border-[#FF5F1F]/40 rounded-xl p-3.5 flex flex-col items-center text-center group transition-all cursor-pointer"
                      >
                        <div className="w-14 h-14 rounded-full overflow-hidden bg-[#191919] border border-[#333333] mb-2.5 shrink-0 group-hover:scale-105 transition-transform">
                          {sub.thumbnailUrl ? (
                            <img
                              src={sub.thumbnailUrl}
                              alt={sub.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#A0A0A0]">
                              <YouTubeIcon className="w-6 h-6" />
                            </div>
                          )}
                        </div>

                        <h4 className="text-xs font-semibold text-[#F2F2F2] line-clamp-1 group-hover:text-[#FF5F1F] transition-colors w-full">
                          {sub.title}
                        </h4>
                        <p className="text-[10px] text-[#A0A0A0] line-clamp-1 mt-0.5">
                          {sub.totalItemCount ? `${sub.totalItemCount} uploads` : 'Channel'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Selected YouTube Cloud Playlist Modal */}
        {selectedPlaylist && (
          <PlaylistModal
            playlist={selectedPlaylist}
            onClose={() => setSelectedPlaylist(null)}
            onShowToast={onShowToast}
          />
        )}

        {/* Create Local Playlist Modal */}
        {isCreatePlaylistOpen && (
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
            onClick={() => setIsCreatePlaylistOpen(false)}
          >
            <div 
              className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-[#222222] border border-[#333333] rounded-[20px] p-5 shadow-2xl animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#2e2e2e]">
                <h3 className="text-sm font-semibold text-[#F2F2F2]">Create New Playlist</h3>
                <button
                  onClick={() => setIsCreatePlaylistOpen(false)}
                  className="p-1 text-[#A0A0A0] hover:text-[#F2F2F2]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newPlaylistTitle.trim()) return;
                  triggerHaptic('light');
                  createPlaylist(newPlaylistTitle.trim(), newPlaylistDesc.trim());
                  setIsCreatePlaylistOpen(false);
                  onShowToast(`Created playlist "${newPlaylistTitle.trim()}"`);
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label className="block text-xs font-medium text-[#A0A0A0] mb-1">
                    Playlist Title
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Cinema Masterpieces, Architecture..."
                    value={newPlaylistTitle}
                    onChange={(e) => setNewPlaylistTitle(e.target.value)}
                    className="w-full bg-[#191919] border border-[#333333] rounded-xl px-3 py-2 text-xs text-[#F2F2F2] placeholder-[#A0A0A0]/50 focus:outline-none focus:border-[#FF5F1F]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#A0A0A0] mb-1">
                    Description (optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Notes on this collection..."
                    value={newPlaylistDesc}
                    onChange={(e) => setNewPlaylistDesc(e.target.value)}
                    className="w-full bg-[#191919] border border-[#333333] rounded-xl px-3 py-2 text-xs text-[#F2F2F2] placeholder-[#A0A0A0]/50 focus:outline-none focus:border-[#FF5F1F] resize-none"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreatePlaylistOpen(false)}
                    className="px-3 py-2 text-xs font-medium text-[#A0A0A0] hover:text-[#F2F2F2]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newPlaylistTitle.trim()}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#FF5F1F] hover:bg-[#e65115] text-white disabled:opacity-50 transition-all active:scale-95 shadow-md"
                  >
                    Create
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Local Playlist Detail Modal */}
        {activeSelectedLocal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-fade-in"
            onClick={() => setSelectedLocalPlaylist(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[88dvh] bg-[#1c1c1c] border border-[#333333] rounded-[24px] shadow-2xl flex flex-col overflow-hidden animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-[#2e2e2e] flex items-center justify-between">
                <div>
                  <h3 className="text-sm sm:text-base font-semibold text-[#F2F2F2]">
                    {activeSelectedLocal.title}
                  </h3>
                  <p className="text-xs text-[#A0A0A0] mt-0.5">
                    {activeSelectedLocal.videos.length} videos • {activeSelectedLocal.description || 'Custom local playlist'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      if (confirm(`Delete playlist "${activeSelectedLocal.title}"?`)) {
                        deletePlaylist(activeSelectedLocal.id);
                        setSelectedLocalPlaylist(null);
                        onShowToast('Playlist deleted');
                      }
                    }}
                    className="p-2 text-[#A0A0A0] hover:text-rose-400 hover:bg-[#292929] rounded-xl transition-colors"
                    title="Delete playlist"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setSelectedLocalPlaylist(null)}
                    className="p-2 text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] rounded-xl transition-colors"
                    title="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Videos List with Reordering */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
                {activeSelectedLocal.videos.length === 0 ? (
                  <div className="py-12 text-center text-[#A0A0A0]">
                    <ListVideo className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p className="text-xs">No videos added to this playlist yet.</p>
                    <p className="text-[11px] text-[#A0A0A0]/60 mt-1">
                      Tap the three-dots menu on any video card to add it here.
                    </p>
                  </div>
                ) : (
                  activeSelectedLocal.videos.map((vid, idx) => (
                    <div
                      key={vid.id}
                      className="flex items-center gap-3 p-2.5 bg-[#242424] hover:bg-[#292929] rounded-xl group transition-all"
                    >
                      {/* Play trigger */}
                      <div 
                        onClick={() => {
                          triggerHaptic('light');
                          playVideo(vid);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-3 cursor-pointer"
                      >
                        <div className="relative w-20 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                          <img src={vid.thumbnailUrl} alt={vid.title} className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-4 h-4 text-white fill-white" />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-medium text-[#F2F2F2] line-clamp-1 group-hover:text-[#FF5F1F] transition-colors">
                            {vid.title}
                          </h4>
                          <p className="text-[10px] text-[#A0A0A0] truncate mt-0.5">
                            {vid.channelTitle}
                          </p>
                        </div>
                      </div>

                      {/* Reorder and Delete actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            triggerHaptic('selection');
                            reorderPlaylist(activeSelectedLocal.id, idx, idx - 1);
                          }}
                          disabled={idx === 0}
                          className="p-1.5 text-[#A0A0A0] hover:text-[#F2F2F2] disabled:opacity-20 transition-opacity"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            triggerHaptic('selection');
                            reorderPlaylist(activeSelectedLocal.id, idx, idx + 1);
                          }}
                          disabled={idx === activeSelectedLocal.videos.length - 1}
                          className="p-1.5 text-[#A0A0A0] hover:text-[#F2F2F2] disabled:opacity-20 transition-opacity"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            triggerHaptic('light');
                            removeVideoFromPlaylist(activeSelectedLocal.id, vid.id);
                            onShowToast('Removed from playlist');
                          }}
                          className="p-1.5 text-[#A0A0A0] hover:text-rose-400 transition-colors ml-1"
                          title="Remove from playlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              {activeSelectedLocal.videos.length > 0 && (
                <div className="p-4 border-t border-[#2e2e2e] flex items-center justify-between bg-[#191919]">
                  <button
                    onClick={() => {
                      triggerHaptic('light');
                      playVideo(activeSelectedLocal.videos[0]);
                    }}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5F1F] hover:bg-[#e65115] text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Play All</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
