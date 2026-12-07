import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Key, Sparkles, Download, User } from 'lucide-react';
import { hasApiKey } from '../../api/apiKeyManager';
import { Screen } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { useAuth } from '../../context/AuthContext';
import { PRIMARY_NAV_ITEMS } from '../../utils/navigation';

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

  const navTrackRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const activeIndex = Math.max(
    0,
    PRIMARY_NAV_ITEMS.findIndex((item) => item.id === currentScreen)
  );

  const measureIndicator = useCallback(() => {
    const activeEl = tabRefs.current[activeIndex];
    if (!activeEl) return;
    setIndicator({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: true,
    });
  }, [activeIndex]);

  useLayoutEffect(() => {
    measureIndicator();
  }, [measureIndicator]);

  useEffect(() => {
    const track = navTrackRef.current;
    if (!track) return;
    const handleResize = () => measureIndicator();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(track);
      tabRefs.current.forEach((btn) => btn && ro?.observe(btn));
    }
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    document.fonts?.ready?.then(handleResize).catch(() => {});
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, [measureIndicator]);

  return (
    <header className="sticky top-0 z-30 bg-[#191919]/92 backdrop-blur-md border-b border-[#252525] pt-[env(safe-area-inset-top,0px)]">
      <div className="yume-header-inner max-w-7xl mx-auto yume-safe-x h-14 sm:h-16 flex items-center justify-between gap-3">
        {/* Left Brand (aligned flush to shared container edge, quiet treatment) */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onSelectScreen('home');
          }}
          className="min-h-[44px] flex items-center gap-2 text-left cursor-pointer group yume-glass-focus rounded-lg shrink-0 active:scale-[0.98] transition-transform duration-150"
          aria-label="Yume home"
        >
          <span className="text-xl font-bold tracking-tight text-[#F2F2F2] flex items-center gap-1.5 font-sans">
            YUME
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF5F1F]" />
          </span>
          <span className="yume-brand-badge hidden sm:inline-block text-[11px] font-medium uppercase tracking-widest text-[#A0A0A0]/70 pl-2 border-l border-[#333333]">
            Editorial
          </span>
        </button>

        {/* Center Desktop / Landscape Primary Navigation */}
        <nav
          aria-label="Primary navigation"
          className="yume-nav-desktop hidden lg:block yume-glass rounded-full p-1 touch-manipulation"
        >
          <div ref={navTrackRef} className="relative z-10 inline-flex items-center">
            <span
              aria-hidden="true"
              data-testid="top-nav-indicator"
              className="yume-glass-indicator--subtle pointer-events-none absolute top-0 bottom-0 left-0 rounded-full"
              style={{
                width: indicator.width ? `${indicator.width}px` : undefined,
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                opacity: indicator.ready && indicator.width > 0 ? 1 : 0,
              }}
            />

            {PRIMARY_NAV_ITEMS.map((item, idx) => {
              const isActive = currentScreen === item.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onSelectScreen(item.id);
                  }}
                  className={`yume-nav-tab relative z-10 whitespace-nowrap shrink-0 min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] px-3.5 xl:px-4 rounded-full text-[13px] flex items-center justify-center select-none transition-[color,background-color,transform] duration-150 active:scale-[0.97] yume-glass-focus ${
                    isActive
                      ? `text-[#FF5F1F] font-semibold ${!indicator.ready || indicator.width === 0 ? 'bg-white/[0.08]' : ''}`
                      : 'text-[#C8C8C8] hover:text-[#F2F2F2] hover:bg-white/[0.04] font-medium'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Right Controls (low-emphasis monochrome charcoal so selection orange owns focus) */}
        <div className="flex items-center gap-2 shrink-0">
          {installPrompt && !isStandalone && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onInstallApp?.();
              }}
              className="flex items-center gap-1.5 px-3 min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] rounded-full text-[13px] font-medium bg-[#202020] hover:bg-[#292929] border border-[#2C2C2C] text-[#D0D0D0] hover:text-[#F2F2F2] transition-[background-color,color,transform] duration-150 active:scale-[0.97] yume-glass-focus"
              title="Install Yume as an app"
              aria-label="Install app"
            >
              <Download className="w-3.5 h-3.5 text-[#A0A0A0]" />
              <span className="hidden sm:inline">Install</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenApiKeyModal();
            }}
            className="flex items-center gap-1.5 px-3 min-h-[36px] min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] justify-center rounded-full text-[13px] font-medium bg-[#202020] hover:bg-[#292929] border border-[#2C2C2C] text-[#D0D0D0] hover:text-[#F2F2F2] transition-[background-color,color,transform] duration-150 active:scale-[0.97] yume-glass-focus"
            title={isKeyActive ? 'YouTube API Connected' : 'Running in Curated Mode - Tap to add API Key'}
            aria-label={isKeyActive ? 'Live API key connected' : 'Open API key settings'}
          >
            {isKeyActive ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
                <span className="hidden sm:inline">Live API</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-[#A0A0A0]" />
                <span className="hidden sm:inline">Curated</span>
              </>
            )}
            <Key className="w-3.5 h-3.5 text-[#8A8A8A]" />
          </button>

          {isAuthenticated && user ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenAccountModal();
              }}
              className="relative flex items-center justify-center rounded-full min-w-[36px] min-h-[36px] [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] hover:opacity-90 active:scale-[0.96] transition-[opacity,transform] duration-150 yume-glass-focus"
              title={`${user.name} (${user.email})`}
              aria-label={`Account menu for ${user.name}`}
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-8 h-8 rounded-full object-cover border border-[#333333]"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#242424] border border-[#333333] flex items-center justify-center">
                  <User className="w-4 h-4 text-[#F2F2F2]" />
                </div>
              )}
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#191919]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenAccountModal();
              }}
              className="flex items-center gap-1.5 px-3 min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] rounded-full text-[13px] font-medium bg-[#202020] hover:bg-[#292929] border border-[#2C2C2C] text-[#D0D0D0] hover:text-[#F2F2F2] transition-[background-color,color,transform] duration-150 active:scale-[0.97] yume-glass-focus"
              title="Sign in with Google"
              aria-label="Sign in with Google"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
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
