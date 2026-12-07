import React from 'react';
import { Screen } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { PRIMARY_NAV_ITEMS } from '../../utils/navigation';

interface BottomNavProps {
  currentScreen: Screen;
  onSelectScreen: (screen: Screen) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ currentScreen, onSelectScreen }) => {
  const activeIndex = Math.max(
    0,
    PRIMARY_NAV_ITEMS.findIndex((item) => item.id === currentScreen)
  );

  return (
    <nav
      aria-label="Primary navigation"
      className="yume-nav-mobile lg:hidden fixed bottom-[max(env(safe-area-inset-bottom,0px),10px)] left-3 right-3 mx-auto max-w-[420px] z-40 yume-glass rounded-full p-1.5 touch-manipulation"
    >
      <div className="relative z-10 grid grid-cols-5 items-center">
        {/* Single rounded selection capsule that slides immediately to the active item */}
        <span
          aria-hidden="true"
          data-testid="bottom-nav-indicator"
          className="yume-glass-indicator pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-full"
          style={{
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
        />

        {PRIMARY_NAV_ITEMS.map((item) => {
          const isActive = currentScreen === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onSelectScreen(item.id);
              }}
              className="relative z-10 flex flex-col items-center justify-center min-w-0 min-h-[48px] py-1.5 px-1 rounded-full group select-none yume-glass-press yume-glass-focus"
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              <span
                className={`transition-transform duration-150 ${
                  isActive
                    ? 'text-[#FF5F1F] scale-105'
                    : 'text-[#E5E5E5]/85 group-hover:text-[#F2F2F2]'
                }`}
              >
                <Icon className="w-[19px] h-[19px] stroke-[2]" />
              </span>
              <span
                className={`text-[9.5px] sm:text-[10px] mt-0.5 leading-tight tracking-tight truncate max-w-full [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] transition-opacity duration-150 ${
                  isActive
                    ? 'text-[#F2F2F2] font-semibold opacity-100'
                    : 'text-[#D8D8D8] font-medium opacity-80 group-hover:opacity-100'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
