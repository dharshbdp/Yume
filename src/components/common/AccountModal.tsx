import React, { useState } from 'react';
import {
  X,
  User,
  Check,
  Plus,
  LogOut,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { YouTubeIcon } from './YouTubeIcon';
import { useAuth } from '../../context/AuthContext';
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

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [showConfigGuide, setShowConfigGuide] = useState(false);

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
    triggerHaptic('light');
    await switchAccount(id);
    onShowToast('Account switched');
  };

  const handleSignOut = async () => {
    triggerHaptic('medium');
    await signOut();
    onClose();
  };

  const handleDisconnect = async () => {
    triggerHaptic('medium');
    await disconnect();
    setConfirmDisconnect(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div 
        className="w-full sm:max-w-md bg-[#191919] border-t sm:border border-[#333333] rounded-t-[20px] sm:rounded-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-slide-up pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#292929]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#FF5F1F]" />
            <h3 className="text-sm font-semibold tracking-wide text-[#F2F2F2] uppercase font-sans">
              Google Account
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

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Missing Google Cloud Configuration Warning */}
          {!isConfigured && (
            <div className="bg-[#222222] border border-amber-500/30 rounded-xl p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-semibold text-[#F2F2F2]">
                    Google Cloud Setup Required
                  </h4>
                  <p className="text-[11px] text-[#A0A0A0] leading-relaxed mt-0.5">
                    To authenticate real Google accounts, set up your OAuth 2.0 Web Client credentials in Google Cloud Console.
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
                {showConfigGuide ? 'Hide configuration instructions' : 'View configuration instructions'}
              </button>

              {showConfigGuide && (
                <div className="text-[11px] text-[#A0A0A0] space-y-2 pt-2 border-t border-[#333333] leading-relaxed">
                  <p className="font-semibold text-[#F2F2F2]">Setup Steps:</p>
                  <ol className="list-decimal list-inside space-y-1 pl-1 text-[11px]">
                    <li>Open Google Cloud Console: <span className="text-[#F2F2F2]">console.cloud.google.com</span></li>
                    <li>Enable <span className="text-[#F2F2F2]">YouTube Data API v3</span> in APIs & Services.</li>
                    <li>Configure OAuth Consent Screen with scope <span className="text-amber-300">youtube.readonly</span>.</li>
                    <li>Create OAuth 2.0 Client ID (Web Application).</li>
                    <li>
                      Add Authorized Redirect URI:
                      <div className="bg-[#191919] p-1.5 rounded mt-1 font-mono text-[10px] text-[#F2F2F2] border border-[#333333]">
                        {window.location.origin}/api/auth/callback
                      </div>
                    </li>
                    <li>Add <span className="text-[#F2F2F2]">GOOGLE_CLIENT_ID</span> and <span className="text-[#F2F2F2]">GOOGLE_CLIENT_SECRET</span> to your <span className="text-[#F2F2F2]">.env</span> file.</li>
                  </ol>
                </div>
              )}
            </div>
          )}

          {/* Signed In State */}
          {isAuthenticated && user ? (
            <>
              {/* Active User Card */}
              <div className="bg-[#222222] border border-[#333333] rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex items-center gap-3.5">
                  <div className="relative">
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

                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-[#F2F2F2] truncate">
                      {user.name}
                    </h4>
                    <p className="text-xs text-[#A0A0A0] truncate">{user.email}</p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-[10px] font-medium bg-[#FF5F1F]/10 text-[#FF5F1F] px-2 py-0.5 rounded-full border border-[#FF5F1F]/20 flex items-center gap-1">
                        <YouTubeIcon className="w-2.5 h-2.5" />
                        youtube.readonly
                      </span>
                    </div>
                  </div>
                </div>

                {/* YouTube Channel Metadata */}
                {user.channelTitle && (
                  <div className="pt-3 border-t border-[#292929] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      {user.channelAvatar ? (
                        <img
                          src={user.channelAvatar}
                          alt={user.channelTitle}
                          className="w-5 h-5 rounded-full object-cover"
                        />
                      ) : (
                        <YouTubeIcon className="w-4 h-4 text-[#FF5F1F]" />
                      )}
                      <span className="text-[#F2F2F2] font-medium truncate max-w-[180px]">
                        {user.channelTitle}
                      </span>
                    </div>
                    {user.subscriberCount && (
                      <span className="text-[11px] text-[#A0A0A0]">
                        {Number(user.subscriberCount).toLocaleString()} subs
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Connected Accounts Switcher */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wider">
                    Connected Accounts ({accounts.length})
                  </span>
                  <button
                    onClick={handleAddAccount}
                    className="flex items-center gap-1 text-xs font-medium text-[#FF5F1F] hover:text-[#e65115] transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add account</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {accounts.map((acc) => {
                    const isActive = acc.id === user.id;
                    return (
                      <div
                        key={acc.id}
                        onClick={() => !isActive && handleSwitch(acc.id)}
                        className={`flex items-center justify-between p-2.5 rounded-xl border transition-all ${
                          isActive
                            ? 'bg-[#222222] border-[#FF5F1F]/40 cursor-default'
                            : 'bg-[#1e1e1e] border-[#2c2c2c] hover:border-[#444444] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {acc.avatarUrl ? (
                            <img
                              src={acc.avatarUrl}
                              alt={acc.name}
                              className="w-7 h-7 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-[#292929] flex items-center justify-center shrink-0">
                              <User className="w-3.5 h-3.5 text-[#A0A0A0]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F2F2F2] truncate">{acc.name}</p>
                            <p className="text-[10px] text-[#A0A0A0] truncate">{acc.email}</p>
                          </div>
                        </div>

                        {isActive && (
                          <div className="w-5 h-5 rounded-full bg-[#FF5F1F]/20 text-[#FF5F1F] flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Account Security & Actions */}
              <div className="pt-2 border-t border-[#292929] space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] text-[#A0A0A0]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>PKCE authorization code flow • Tokens stored in secure HttpOnly session</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    onClick={handleSignOut}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:bg-[#292929] transition-all"
                  >
                    <LogOut className="w-3.5 h-3.5 text-[#A0A0A0]" />
                    <span>Sign Out</span>
                  </button>

                  <button
                    onClick={() => setConfirmDisconnect(true)}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-[#222222] border border-[#333333] text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Signed Out State */
            <div className="space-y-5 text-center py-4">
              <div className="w-14 h-14 rounded-full bg-[#222222] border border-[#333333] flex items-center justify-center mx-auto text-[#FF5F1F]">
                <YouTubeIcon className="w-7 h-7" />
              </div>

              <div className="space-y-1">
                <h4 className="text-base font-semibold text-[#F2F2F2]">
                  Connect Your Google Account
                </h4>
                <p className="text-xs text-[#A0A0A0] max-w-xs mx-auto leading-relaxed">
                  Sign in securely with Google to view your Subscriptions, Playlists, and Liked Videos directly in Yume.
                </p>
              </div>

              <div className="bg-[#222222] border border-[#2e2e2e] rounded-xl p-3.5 text-left space-y-2">
                <p className="text-[11px] font-semibold text-[#F2F2F2] uppercase tracking-wider">
                  Features Unlocked:
                </p>
                <ul className="text-xs text-[#A0A0A0] space-y-1.5">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                    <span>Personal Subscriptions feed</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                    <span>Browse and play your custom Playlists</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                    <span>Synchronized Liked Videos</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                    <span>Multi-account switching support</span>
                  </li>
                </ul>
              </div>

              <button
                onClick={handleSignIn}
                disabled={!isConfigured}
                className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold transition-all active:scale-[0.98] ${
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

              <p className="text-[11px] text-[#A0A0A0]/70 leading-relaxed">
                We request read-only access to your public YouTube profile. We never ask for or store your Google password.
              </p>
            </div>
          )}
        </div>

        {/* Confirmation Modal for Disconnecting */}
        {confirmDisconnect && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="bg-[#222222] border border-[#333333] rounded-2xl p-5 max-w-xs w-full shadow-2xl">
              <h4 className="text-sm font-semibold text-[#F2F2F2] mb-2">
                Disconnect Account?
              </h4>
              <p className="text-xs text-[#A0A0A0] leading-relaxed mb-4">
                This will revoke Google OAuth permissions and remove {user?.email} from Yume on this device.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setConfirmDisconnect(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#A0A0A0] hover:bg-[#292929]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDisconnect}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white"
                >
                  Disconnect
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
