import React, { useRef, useEffect } from 'react';
import { Category } from '../../types';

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

  // Smoothly center the active category pill in the horizontal scroll container
  useEffect(() => {
    if (selectedBtnRef.current && containerRef.current) {
      const container = containerRef.current;
      const btn = selectedBtnRef.current;
      const btnLeft = btn.offsetLeft;
      const btnWidth = btn.offsetWidth;
      const containerWidth = container.offsetWidth;
      const scrollTarget = btnLeft - containerWidth / 2 + btnWidth / 2;
      container.scrollTo({
        left: Math.max(0, scrollTarget),
        behavior: 'smooth',
      });
    }
  }, [selectedCategory]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-x-auto no-scrollbar py-2 border-b border-[#222222] bg-[#191919] overscroll-x-contain"
      style={{
        WebkitOverflowScrolling: 'touch',
        overscrollBehaviorX: 'contain',
      }}
    >
      <div className="flex items-center gap-2 px-3.5 sm:px-6 lg:px-8 w-max">
        {CATEGORIES.map((category) => {
          const isSelected = selectedCategory === category;
          return (
            <button
              key={category}
              ref={isSelected ? selectedBtnRef : undefined}
              onClick={() => onSelectCategory(category)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-150 active:scale-95 min-h-[34px] flex items-center justify-center ${
                isSelected
                  ? 'bg-[#FF5F1F] text-white shadow-sm font-semibold'
                  : 'bg-[#222222] text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] border border-[#2e2e2e]'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>
    </div>
  );
};
