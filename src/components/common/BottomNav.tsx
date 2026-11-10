import React from 'react';
import { Home, Zap, Users, Search, Bookmark } from 'lucide-react';
import { Screen } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface BottomNavProps {
  currentScreen: Screen;
  onSelectScreen: (screen: Screen) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ currentScreen, onSelectScreen }) => {
  const navItems = [
    {
      id: 'home' as Screen,
      label: 'Home',
      icon: Home,
    },
    {
      id: 'shorts' as Screen,
      label: 'Shorts',
      icon: Zap,
    },
    {
      id: 'subscriptions' as Screen,
      label: 'Subscriptions',
      icon: Users,
    },
    {
      id: 'search' as Screen,
      label: 'Search',
      icon: Search,
    },
    {
      id: 'library' as Screen,
      label: 'Library',
      icon: Bookmark,
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 md:left-1/2 md:-translate-x-1/2 md:max-w-sm md:bottom-5 md:rounded-full md:border md:border-[#333333] md:shadow-2xl z-40 bg-[#191919]/95 backdrop-blur-lg border-t border-[#292929] pb-[max(env(safe-area-inset-bottom,0px),8px)] md:pb-2 pt-2 px-6 transition-all duration-200 touch-manipulation">
      <div className="max-w-md mx-auto flex items-center justify-around">
        {navItems.map((item) => {
          const isActive = currentScreen === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              onClick={() => {
                triggerHaptic('selection');
                onSelectScreen(item.id);
              }}
              className="relative flex flex-col items-center justify-center min-w-[64px] min-h-[48px] py-1 px-3 group transition-colors"
              aria-label={item.label}
            >
              <div
                className={`transition-all duration-200 ${
                  isActive
                    ? 'text-[#FF5F1F] scale-105'
                    : 'text-[#A0A0A0] group-hover:text-[#F2F2F2] group-active:scale-95'
                }`}
              >
                <Icon className="w-5 h-5 stroke-[2]" />
              </div>
              <span
                className={`text-[10px] mt-1 tracking-wide font-medium transition-colors ${
                  isActive ? 'text-[#F2F2F2]' : 'text-[#A0A0A0]/70'
                }`}
              >
                {item.label}
              </span>
              {isActive && (
                <span className="absolute bottom-0 w-4 h-[2px] rounded-full bg-[#FF5F1F] transition-all" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
