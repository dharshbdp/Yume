import React from 'react';

export const SkeletonCard: React.FC = () => {
  return (
    <div className="w-full animate-pulse">
      {/* 16:9 Thumbnail Skeleton */}
      <div className="aspect-video w-full rounded-[15px] bg-[#222222] border border-[#292929]" />
      
      {/* Metadata Skeleton */}
      <div className="mt-3 px-1 space-y-2">
        <div className="h-4 bg-[#222222] rounded w-5/6" />
        <div className="flex items-center gap-2">
          <div className="h-3 bg-[#222222] rounded w-1/3" />
          <div className="h-3 bg-[#222222] rounded w-1/4" />
        </div>
      </div>
    </div>
  );
};

