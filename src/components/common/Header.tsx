import React from 'react';
import { Key, Sparkles, Download } from 'lucide-react';
import { hasApiKey } from '../../api/apiKeyManager';
import { Screen } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface HeaderProps {
  currentScreen: Screen;
  onOpenApiKeyModal: () => void;
  onSelectScreen: (screen: Screen) => void;
  installPrompt?: any;
  onInstallApp?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentScreen,
  onOpenApiKeyModal,
  onSelectScreen,
  installPrompt,
  onInstallApp,
}) => {
  const isKeyActive = hasApiKey();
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
                <span>Live API</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3 text-[#FF5F1F]" />
                <span>Curated</span>
              </>
            )}
            <Key className="w-3 h-3 ml-0.5 text-[#A0A0A0]" />
          </button>
        </div>
      </div>
    </header>
  );
};
