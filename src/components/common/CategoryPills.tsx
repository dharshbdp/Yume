import React from 'react';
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
  return (
    <div className="w-full overflow-x-auto no-scrollbar py-2.5 border-b border-[#222222] bg-[#191919]">
      <div className="flex items-center gap-2 px-3.5 sm:px-6 lg:px-8 w-max">
        {CATEGORIES.map((category) => {
          const isSelected = selectedCategory === category;
          return (
            <button
              key={category}
              onClick={() => onSelectCategory(category)}
              className={`px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-150 active:scale-95 min-h-[36px] flex items-center justify-center ${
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
