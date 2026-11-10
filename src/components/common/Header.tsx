import React from 'react';
import { Key, Sparkles, Download, User } from 'lucide-react';
import { hasApiKey } from '../../api/apiKeyManager';
import { Screen } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { useAuth } from '../../context/AuthContext';

interface HeaderProps {
  currentScreen: Screen;
  onOpenApiKeyModal: () => void;
  onOpenAccountModal: () => void;
  onSelectScreen: (screen: Screen) => void;
  installPrompt?: any;
  onInstallApp?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentScreen,
  onOpenApiKeyModal,
  onOpenAccountModal,
  onSelectScreen,
  installPrompt,
  onInstallApp,
}) => {
  const isKeyActive = hasApiKey();
  const { isAuthenticated, user } = useAuth();
  const isStandalone = typeof window !== 'undefined' && (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );

  return (
    <header className="sticky top-0 z-30 bg-[#191919]/90 backdrop-blur-md border-b border-[#292929] transition-colors pt-[env(safe-area-inset-top,0px)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
        <div 
          onClick={() => {
            triggerHaptic('selection');
            onSelectScreen('home');
          }} 
          className="flex items-center gap-2 cursor-pointer group"
        >
          <span className="text-xl font-bold tracking-tight text-[#F2F2F2] flex items-center gap-1.5 font-sans">
            YUME
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF5F1F]" />
          </span>
          <span className="hidden sm:inline-block text-[11px] font-medium uppercase tracking-widest text-[#A0A0A0]/60 pl-1 border-l border-[#333333]">
            Editorial
          </span>
        </div>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-1 bg-[#222222]/70 border border-[#333333] rounded-full p-1">
          {[
            { id: 'home' as Screen, label: 'Home' },
            { id: 'shorts' as Screen, label: 'Shorts' },
            { id: 'subscriptions' as Screen, label: 'Subscriptions' },
            { id: 'search' as Screen, label: 'Search' },
            { id: 'library' as Screen, label: 'Library' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => {
                triggerHaptic('selection');
                onSelectScreen(item.id);
              }}
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentScreen === item.id
                  ? 'bg-[#FF5F1F] text-white shadow-sm'
                  : 'text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {/* PWA Install Button (if available on Android/Brave and not running standalone) */}
          {installPrompt && !isStandalone && (
            <button
              onClick={() => {
                triggerHaptic('light');
                onInstallApp?.();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:border-[#FF5F1F]/50 transition-all active:scale-95"
              title="Install Yume as an app"
            >
              <Download className="w-3 h-3 text-[#FF5F1F]" />
              <span className="hidden xs:inline">Install</span>
            </button>
          )}

          {/* API Status Indicator / Key Modal Button */}
          <button
            onClick={() => {
              triggerHaptic('light');
              onOpenApiKeyModal();
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all active:scale-95 ${
              isKeyActive
                ? 'bg-[#222222] border-[#333333] text-[#F2F2F2] hover:border-[#FF5F1F]/50'
                : 'bg-[#292929] border-[#FF5F1F]/30 text-[#FF5F1F] hover:bg-[#FF5F1F]/10'
            }`}
            title={isKeyActive ? 'YouTube API Connected' : 'Running in Curated Mode - Tap to add API Key'}
          >
            {isKeyActive ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="hidden xs:inline">Live API</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3 text-[#FF5F1F]" />
                <span className="hidden xs:inline">Curated</span>
              </>
            )}
            <Key className="w-3 h-3 ml-0.5 text-[#A0A0A0]" />
          </button>

          {/* Google Account Button */}
          {isAuthenticated && user ? (
            <button
              onClick={() => {
                triggerHaptic('light');
                onOpenAccountModal();
              }}
              className="relative p-0.5 rounded-full border border-[#333333] hover:border-[#FF5F1F]/60 transition-all active:scale-95 bg-[#222222]"
              title={`${user.name} (${user.email})`}
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#292929] flex items-center justify-center">
                  <User className="w-3.5 h-3.5 text-[#F2F2F2]" />
                </div>
              )}
              <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-400 border border-[#191919]" />
            </button>
          ) : (
            <button
              onClick={() => {
                triggerHaptic('light');
                onOpenAccountModal();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:border-[#FF5F1F]/50 transition-all active:scale-95"
              title="Sign in with Google"
            >
              <svg className="w-3 h-3" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
