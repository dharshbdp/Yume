import React, { useState, useEffect } from 'react';
import { StorageProvider } from './context/StorageContext';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RecommendationProvider } from './context/RecommendationContext';
import { initSyncManager, syncPendingEvents } from './engine/eventSync';
import { Header } from './components/common/Header';
import { BottomNav } from './components/common/BottomNav';
import { ApiKeyModal } from './components/common/ApiKeyModal';
import { AccountModal } from './components/common/AccountModal';
import { Toast } from './components/common/Toast';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PlayerSheet } from './components/player/PlayerSheet';
import { MiniPlayer } from './components/player/MiniPlayer';
import { HomeScreen } from './components/screens/HomeScreen';
import { ShortsScreen } from './components/screens/ShortsScreen';
import { SearchScreen } from './components/screens/SearchScreen';
import { SubscriptionsScreen } from './components/screens/SubscriptionsScreen';
import { LibraryScreen } from './components/screens/LibraryScreen';
import { Screen } from './types';

interface AppContentProps {
  showToast: (message: string) => void;
  toastMessage: string | null;
  onClearToast: () => void;
}

const AppContent: React.FC<AppContentProps> = ({ showToast, toastMessage, onClearToast }) => {
  const [currentScreen, setCurrentScreen] = useState<Screen>('home');
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [keyVersion, setKeyVersion] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  const { isPlayerOpen, minimizePlayer } = usePlayer();
  const { user } = useAuth();

  // Initialize event synchronization manager and flush pending queue on login
  useEffect(() => {
    initSyncManager(() => user?.id);
    if (user?.id) {
      syncPendingEvents(user.id).catch(() => {});
    }
  }, [user?.id]);

  const handleKeyUpdated = () => {
    setKeyVersion((prev) => prev + 1);
    showToast('API Configuration updated');
  };

  // Capture PWA installation prompt for Android/Brave
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choiceResult = await installPrompt.userChoice;
    if (choiceResult.outcome === 'accepted') {
      showToast('Yume installed successfully');
    }
    setInstallPrompt(null);
  };

  // Android hardware / gesture back button handling
  useEffect(() => {
    const handlePopState = () => {
      if (isAccountModalOpen) {
        setIsAccountModalOpen(false);
      } else if (isApiKeyModalOpen) {
        setIsApiKeyModalOpen(false);
      } else if (isPlayerOpen) {
        minimizePlayer();
      } else if (currentScreen !== 'home') {
        setCurrentScreen('home');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isPlayerOpen, isAccountModalOpen, isApiKeyModalOpen, currentScreen, minimizePlayer]);

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#191919] text-[#F2F2F2] w-full relative flex flex-col overflow-x-clip">
      {/* Top Header */}
      <Header
        currentScreen={currentScreen}
        onOpenApiKeyModal={() => setIsApiKeyModalOpen(true)}
        onOpenAccountModal={() => setIsAccountModalOpen(true)}
        onSelectScreen={(screen) => setCurrentScreen(screen)}
        installPrompt={installPrompt}
        onInstallApp={handleInstallApp}
      />

      {/* Screen Views */}
      <main className="flex-1 w-full">
        {currentScreen === 'home' && (
          <HomeScreen key={keyVersion} onShowToast={showToast} />
        )}
        {currentScreen === 'shorts' && (
          <ShortsScreen onShowToast={showToast} />
        )}
        {currentScreen === 'subscriptions' && (
          <SubscriptionsScreen
            onSelectScreen={(screen) => setCurrentScreen(screen)}
            onShowToast={showToast}
          />
        )}
        {currentScreen === 'search' && (
          <SearchScreen key={keyVersion} onShowToast={showToast} />
        )}
        {currentScreen === 'library' && (
          <LibraryScreen
            onSelectScreen={(screen) => setCurrentScreen(screen)}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* Floating MiniPlayer when video is active but player sheet is minimized */}
      <MiniPlayer />

      {/* Fullscreen / Sheet Video Player (persistent so audio/video never unmounts) */}
      <PlayerSheet onShowToast={showToast} />

      {/* Bottom Navigation */}
      <BottomNav
        currentScreen={currentScreen}
        onSelectScreen={(screen) => {
          setCurrentScreen(screen);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Modals & Toasts */}
      <ApiKeyModal
        isOpen={isApiKeyModalOpen}
        onClose={() => setIsApiKeyModalOpen(false)}
        onKeyUpdated={handleKeyUpdated}
      />

      <AccountModal
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        onShowToast={showToast}
      />

      <Toast message={toastMessage} onClear={onClearToast} />
    </div>
  );
};

export const App: React.FC = () => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (message: string) => setToastMessage(message);

  return (
    <AuthProvider onAuthToast={showToast}>
      <StorageProvider>
        <PlayerProvider>
          <RecommendationProvider>
            <ErrorBoundary>
              <AppContent
                showToast={showToast}
                toastMessage={toastMessage}
                onClearToast={() => setToastMessage(null)}
              />
            </ErrorBoundary>
          </RecommendationProvider>
        </PlayerProvider>
      </StorageProvider>
    </AuthProvider>
  );
};

export default App;
