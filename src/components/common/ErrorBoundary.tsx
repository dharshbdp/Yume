import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Yume Error Boundary caught an unhandled error]:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    if (confirm('Reset application cache and reload Yume? Your account sessions will be preserved.')) {
      try {
        sessionStorage.clear();
      } catch {}
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen bg-[#191919] text-[#F2F2F2] flex items-center justify-center p-4 select-none">
          <div className="max-w-md w-full bg-[#222222] border border-[#333333] rounded-[24px] p-6 sm:p-8 shadow-2xl text-center space-y-5 animate-scale-in">
            <div className="w-14 h-14 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-base sm:text-lg font-bold text-[#F2F2F2]">
                Something went wrong
              </h2>
              <p className="text-xs text-[#A0A0A0] leading-relaxed">
                Yume encountered an unexpected render issue. The application has been safely contained to prevent data loss.
              </p>
            </div>

            {this.state.error?.message && (
              <div className="p-3 bg-[#191919] border border-[#2e2e2e] rounded-xl text-left">
                <p className="text-[11px] font-mono text-[#A0A0A0] break-words line-clamp-3">
                  {this.state.error.message}
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                onClick={this.handleReload}
                className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5F1F] hover:bg-[#e65115] text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload App</span>
              </button>
              <button
                onClick={this.handleReset}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#292929] hover:bg-[#333333] border border-[#3a3a3a] text-[#A0A0A0] hover:text-[#F2F2F2] text-xs font-medium active:scale-95 transition-all flex items-center justify-center gap-1.5"
                title="Reset cache"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

