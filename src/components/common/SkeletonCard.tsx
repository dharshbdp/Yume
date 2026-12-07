import React from 'react';

export const SkeletonCard: React.FC = () => {
  return (
    <div className="w-full animate-pulse">
      {/* 16:9 Thumbnail Skeleton matching shared 14px corner radius */}
      <div className="aspect-video w-full rounded-[14px] bg-[#222222] border border-[#292929]" />

      {/* Avatar + Two-line Title & Metadata Skeleton */}
      <div className="mt-2.5 flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-[#222222] shrink-0 mt-[2px]" />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="space-y-1.5">
            <div className="h-4 bg-[#222222] rounded w-11/12" />
            <div className="h-4 bg-[#222222] rounded w-2/3" />
          </div>
          <div className="h-3 bg-[#222222] rounded w-2/5" />
          <div className="h-3 bg-[#222222] rounded w-1/3" />
        </div>
      </div>
    </div>
  );
};

