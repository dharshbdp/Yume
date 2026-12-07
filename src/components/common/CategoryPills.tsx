import React, { useRef, useEffect } from 'react';
import { Category } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface CategoryPillsProps {
  selectedCategory: Category;
  onSelectCategory: (category: Category) => void;
}

const CATEGORIES: Category[] = [
  'All',
  'Design',
  'Cinema',
  'Architecture',
  'Technology',
  'Music',
  'Documentary',
  'Philosophy',
  'Photography',
];

export const CategoryPills: React.FC<CategoryPillsProps> = ({
  selectedCategory,
  onSelectCategory,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedBtnRef = useRef<HTMLButtonElement>(null);

  // Smoothly center the active category pill when overflowing horizontally
  useEffect(() => {
    if (selectedBtnRef.current && containerRef.current) {
      const container = containerRef.current;
      const btn = selectedBtnRef.current;
      const btnLeft = btn.offsetLeft;
      const btnWidth = btn.offsetWidth;
      const containerWidth = container.offsetWidth;
      const scrollTarget = btnLeft - containerWidth / 2 + btnWidth / 2;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      container.scrollTo({
        left: Math.max(0, scrollTarget),
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }
  }, [selectedCategory]);

  return (
    <div className="w-full border-b border-[#242424] bg-[#191919]">
      {/* Aligned cleanly to the exact centered container and gutters as Header & Shelves */}
      <div className="max-w-7xl mx-auto yume-safe-x">
        <div
          ref={containerRef}
          role="tablist"
          aria-label="Video categories"
          className="yume-category-strip w-full overflow-x-auto no-scrollbar py-2 overscroll-x-contain"
          style={{
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorX: 'contain',
          }}
        >
          <div className="flex items-center gap-2 w-max">
            {CATEGORIES.map((category) => {
              const isSelected = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  ref={isSelected ? selectedBtnRef : undefined}
                  onClick={() => {
                    triggerHaptic('selection');
                    onSelectCategory(category);
                  }}
                  className={`yume-category-chip px-3.5 rounded-full text-[13px] whitespace-nowrap h-[44px] lg:h-[34px] [@media(pointer:coarse)]:h-[44px] flex items-center justify-center border transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.97] yume-glass-focus ${
                    isSelected
                      ? 'bg-[#FF5F1F] border-[#FF5F1F] text-white font-semibold'
                      : 'bg-[#1E1E1E] border-[#272727] text-[#A8A8A8] hover:bg-[#262626] hover:border-[#333333] hover:text-[#F2F2F2] font-medium'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
