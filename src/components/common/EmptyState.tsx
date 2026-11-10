import React from 'react';
import { LucideIcon } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center max-w-sm mx-auto animate-fade-in">
      <div className="w-14 h-14 rounded-2xl bg-[#222222] border border-[#333333] flex items-center justify-center text-[#A0A0A0] mb-4">
        <Icon className="w-6 h-6 stroke-[1.5]" />
      </div>
      <h3 className="text-base font-semibold text-[#F2F2F2] mb-1.5">{title}</h3>
      <p className="text-xs text-[#A0A0A0] leading-relaxed mb-5">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={() => {
            triggerHaptic('light');
            onAction();
          }}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#222222] hover:bg-[#292929] text-[#F2F2F2] border border-[#333333] hover:border-[#FF5F1F]/40 transition-all active:scale-95"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
