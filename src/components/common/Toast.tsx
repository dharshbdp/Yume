import React, { useEffect } from 'react';
import { Check } from 'lucide-react';

interface ToastProps {
  message: string | null;
  onClear: () => void;
  duration?: number;
}

export const Toast: React.FC<ToastProps> = ({ message, onClear, duration = 2500 }) => {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      onClear();
    }, duration);
    return () => clearTimeout(timer);
  }, [message, duration, onClear]);

  if (!message) return null;

  return (
    <div className="fixed bottom-20 md:bottom-24 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 bg-[#222222]/95 border border-[#333333] text-[#F2F2F2] text-xs font-medium rounded-full shadow-2xl backdrop-blur-md animate-slide-up pointer-events-none whitespace-nowrap">
      <div className="w-4 h-4 rounded-full bg-[#FF5F1F] flex items-center justify-center text-white shrink-0">
        <Check className="w-2.5 h-2.5 stroke-[3]" />
      </div>
      <span>{message}</span>
    </div>
  );
};
