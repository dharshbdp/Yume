import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  User,
  Check,
  Plus,
  LogOut,
  ShieldCheck,
  AlertTriangle,
  Trash2,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { YouTubeIcon } from './YouTubeIcon';
import { useAuth } from '../../context/AuthContext';
import { GoogleUser } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (message: string) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  onShowToast,
}) => {
  const {
    isAuthenticated,
    isConfigured,
    missingConfig,
    user,
    accounts,
    signIn,
    signOut,
    switchAccount,
    disconnect,
  } = useAuth();

  const [accountToRemove, setAccountToRemove] = useState<GoogleUser | null>(null);
  const [showConfigGuide, setShowConfigGuide] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (accountToRemove) {
          setAccountToRemove(null);
        } else {
          onClose();
        }
      }
    };

    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, accountToRemove, onClose]);

  if (!isOpen) return null;

  const handleSignIn = () => {
    triggerHaptic('medium');
    signIn('consent');
  };

  const handleAddAccount = () => {
    triggerHaptic('medium');
    signIn('select_account');
  };

  const handleSwitch = async (id: string) => {
    if (user?.id === id) return;
    triggerHaptic('light');
    await switchAccount(id);
    onShowToast('Account switched');
  };

  const handleConfirmRemove = async () => {
    if (!accountToRemove) return;
    triggerHaptic('medium');
    const removedEmail = accountToRemove.email;
    await disconnect(accountToRemove.id);
    setAccountToRemove(null);
    onShowToast(`Removed ${removedEmail}`);
    if (accounts.length <= 1) {
      onClose();
    }
  };

  const handleSignOutAll = async () => {
    triggerHaptic('medium');
    await signOut(undefined, true);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:justify-end sm:p-4 sm:pt-14 bg-black/70 backdrop-blur-sm animate-fade-in">
      {/* Click outside backdrop for closing on desktop */}
      <div 
        className="fixed inset-0 -z-10" 
        onClick={() => {
          if (!accountToRemove) {
            triggerHaptic('light');
            onClose();
          }
        }} 
      />

      {/* Popover / Sheet Container */}
      <div
        ref={dropdownRef}
        className="w-full sm:w-[390px] bg-[#191919] border-t sm:border border-[#333333] rounded-t-[22px] sm:rounded-2xl max-h-[90dvh] sm:max-h-[85dvh] flex flex-col shadow-2xl overflow-hidden animate-slide-up sm:animate-fade-in pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#292929]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#FF5F1F]" />
            <h3 className="text-xs font-semibold tracking-wider text-[#F2F2F2] uppercase font-sans">
              Google Account Management
            </h3>
          </div>
          <button
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="p-1 rounded-full text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          
          {/* Missing Google Cloud Configuration Alert */}
          {!isConfigured && (
            <div className="bg-[#222222] border border-amber-500/30 rounded-xl p-3.5 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-semibold text-[#F2F2F2]">
                    Google Cloud Setup Required
                  </h4>
                  <p className="text-[11px] text-[#A0A0A0] leading-relaxed mt-0.5">
                    Configure your OAuth Web Client in Google Cloud Console to enable Google Account integration.
                  </p>
                </div>
              </div>

              <div className="text-[10px] font-mono bg-[#191919] p-2 rounded border border-[#333333] text-amber-200/90 break-all">
                Missing: {missingConfig.join(', ')}
              </div>

              <button
                onClick={() => setShowConfigGuide(!showConfigGuide)}
                className="text-[11px] text-[#FF5F1F] hover:underline flex items-center gap-1 font-medium pt-1"
              >
                {showConfigGuide ? 'Hide instructions' : 'View instructions'}
              </button>

              {showConfigGuide && (
                <div className="text-[11px] text-[#A0A0A0] space-y-1.5 pt-2 border-t border-[#333333] leading-relaxed">
                  <ol className="list-decimal list-inside space-y-1 pl-1 text-[10px]">
                    <li>Enable <span className="text-[#F2F2F2]">YouTube Data API v3</span> in Google Cloud Console.</li>
                    <li>Add scope <span className="text-amber-300">youtube.readonly</span> to OAuth consent.</li>
                    <li>Create OAuth 2.0 Web Client credentials.</li>
                    <li>Set Redirect URI: <span className="text-[#F2F2F2]">{window.location.origin}/api/auth/callback</span></li>
                    <li>Save credentials in <span className="text-[#F2F2F2]">.env</span> or download the secret JSON into the project folder.</li>
                  </ol>
                </div>
              )}
            </div>
          )}

          {/* SIGNED IN STATE */}
          {isAuthenticated && user ? (
            <>
              {/* Active Account Card */}
              <div className="bg-[#222222] border border-[#383838] rounded-xl p-4 space-y-3 shadow-sm relative overflow-hidden">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      {user.avatarUrl ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.name}
                          className="w-12 h-12 rounded-full object-cover border border-[#444444]"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#292929] border border-[#444444] flex items-center justify-center">
                          <User className="w-6 h-6 text-[#A0A0A0]" />
                        </div>
                      )}
                      <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 border-2 border-[#222222] rounded-full" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-semibold text-[#F2F2F2] truncate">
                          {user.name}
                        </h4>
                        <span className="text-[9px] font-semibold bg-[#FF5F1F]/20 text-[#FF5F1F] px-1.5 py-0.2 rounded uppercase tracking-wider shrink-0">
                          Active
                        </span>
                      </div>
                      <p className="text-xs text-[#A0A0A0] truncate mt-0.5">{user.email}</p>
                    </div>
                  </div>
                </div>

                {/* YouTube Channel Badge */}
                <div className="pt-2.5 border-t border-[#2d2d2d] flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {user.channelAvatar ? (
                      <img
                        src={user.channelAvatar}
                        alt={user.channelTitle || 'YouTube'}
                        className="w-5 h-5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <YouTubeIcon className="w-4 h-4 text-[#FF5F1F] shrink-0" />
                    )}
                    <span className="text-[#F2F2F2] font-medium truncate text-[11px]">
                      {user.channelTitle || 'YouTube Channel Connected'}
                    </span>
                  </div>
                  <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 shrink-0 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Authorized</span>
                  </span>
                </div>
              </div>

              {/* All Connected Accounts List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wider">
                    Connected Accounts ({accounts.length})
                  </span>
                  <button
                    onClick={handleAddAccount}
                    className="flex items-center gap-1 text-xs font-medium text-[#FF5F1F] hover:text-[#e65115] transition-colors active:scale-95"
                    title="Add another Google account"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add account</span>
                  </button>
                </div>

                <div className="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
                  {accounts.map((acc) => {
                    const isActive = acc.id === user.id;
                    return (
                      <div
                        key={acc.id}
                        className={`flex items-center justify-between p-2.5 rounded-xl border transition-all ${
                          isActive
                            ? 'bg-[#222222] border-[#FF5F1F]/40'
                            : 'bg-[#1e1e1e] border-[#292929] hover:border-[#444444]'
                        }`}
                      >
                        <div
                          onClick={() => !isActive && handleSwitch(acc.id)}
                          className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                            isActive ? 'cursor-default' : 'cursor-pointer'
                          }`}
                        >
                          {acc.avatarUrl ? (
                            <img
                              src={acc.avatarUrl}
                              alt={acc.name}
                              className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#333333]"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#292929] flex items-center justify-center shrink-0 border border-[#333333]">
                              <User className="w-4 h-4 text-[#A0A0A0]" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-medium text-[#F2F2F2] truncate">
                                {acc.name}
                              </p>
                              {isActive && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#FF5F1F] shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-[#A0A0A0] truncate">{acc.email}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          {isActive ? (
                            <span className="text-[10px] text-[#FF5F1F] font-semibold px-2 py-0.5 rounded bg-[#FF5F1F]/10 border border-[#FF5F1F]/20 flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Active</span>
                            </span>
                          ) : (
                            <button
                              onClick={() => handleSwitch(acc.id)}
                              className="text-[11px] text-[#A0A0A0] hover:text-[#F2F2F2] px-2 py-1 rounded hover:bg-[#292929] transition-colors"
                              title="Switch to this account"
                            >
                              Switch
                            </button>
                          )}

                          {/* Individual Account Removal Button */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic('light');
                              setAccountToRemove(acc);
                            }}
                            className="p-1.5 rounded-lg text-[#A0A0A0]/60 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            title={`Remove ${acc.email}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-[#292929] space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#A0A0A0]">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Secure multi-account session</span>
                  </span>
                  <span>{accounts.length} connected</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={handleAddAccount}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:border-[#FF5F1F]/50 transition-all active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#FF5F1F]" />
                    <span>Add Account</span>
                  </button>

                  <button
                    onClick={handleSignOutAll}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-[#222222] border border-[#333333] text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-all active:scale-95"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out All</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* SIGNED OUT STATE */
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-[#222222] border border-[#333333] flex items-center justify-center mx-auto text-[#FF5F1F]">
                <YouTubeIcon className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[#F2F2F2]">
                  Sign In with Google
                </h4>
                <p className="text-xs text-[#A0A0A0] leading-relaxed max-w-xs mx-auto">
                  Connect your Google account to unlock your personal YouTube Subscriptions, Playlists, and Liked Videos.
                </p>
              </div>

              <div className="bg-[#222222] border border-[#2d2d2d] rounded-xl p-3 text-left space-y-1.5 text-xs text-[#A0A0A0]">
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                  <span>Subscribed channels & upload feeds</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                  <span>Custom YouTube playlists</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                  <span>Synchronized Liked Videos</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                  <span>Multi-account switching</span>
                </div>
              </div>

              <button
                onClick={handleSignIn}
                disabled={!isConfigured}
                className={`w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl text-xs font-semibold transition-all active:scale-[0.98] ${
                  isConfigured
                    ? 'bg-[#F2F2F2] text-[#191919] hover:bg-white shadow-lg shadow-white/5'
                    : 'bg-[#292929] text-[#777777] cursor-not-allowed'
                }`}
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </button>
            </div>
          )}
        </div>

        {/* Confirmation Modal for Removing Account */}
        {accountToRemove && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
            <div className="bg-[#222222] border border-[#333333] rounded-2xl p-5 max-w-xs w-full max-h-[90dvh] overflow-y-auto shadow-2xl space-y-3">
              <div className="flex items-center gap-3">
                {accountToRemove.avatarUrl ? (
                  <img
                    src={accountToRemove.avatarUrl}
                    alt={accountToRemove.name}
                    className="w-10 h-10 rounded-full object-cover border border-[#444444]"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#292929] flex items-center justify-center">
                    <User className="w-5 h-5 text-[#A0A0A0]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-semibold text-[#F2F2F2] truncate">
                    Remove Account?
                  </h4>
                  <p className="text-[11px] text-[#A0A0A0] truncate">
                    {accountToRemove.email}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#A0A0A0] leading-relaxed">
                This will revoke Google OAuth permissions for this account and remove it from Yume on this device. Other connected accounts will remain active.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setAccountToRemove(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#A0A0A0] hover:bg-[#292929]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmRemove}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white"
                >
                  Remove Account
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
