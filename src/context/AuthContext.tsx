import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { GoogleUser } from '../types';
import {
  fetchSession,
  startGoogleLogin,
  switchActiveAccountApi,
  logoutAccountApi,
  disconnectAccountApi,
} from '../api/authApi';

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  missingConfig: string[];
  user: GoogleUser | null;
  accounts: GoogleUser[];
  signIn: (prompt?: 'consent' | 'select_account') => void;
  signOut: (accountId?: string, all?: boolean) => Promise<void>;
  switchAccount: (accountId: string) => Promise<void>;
  disconnect: (accountId?: string) => Promise<void>;
  refreshSession: () => Promise<void>;
}

const CACHED_AUTH_KEY = 'yume_cached_auth';

function getStoredAuth(): { user: GoogleUser | null; accounts: GoogleUser[]; isAuthenticated: boolean } {
  try {
    const raw = localStorage.getItem(CACHED_AUTH_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.activeAccount) {
        return {
          user: parsed.activeAccount,
          accounts: parsed.accounts || [parsed.activeAccount],
          isAuthenticated: true,
        };
      }
    }
  } catch {}
  return { user: null, accounts: [], isAuthenticated: false };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode; onAuthToast?: (message: string) => void }> = ({
  children,
  onAuthToast,
}) => {
  const initialAuth = getStoredAuth();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(initialAuth.isAuthenticated);
  const [isLoading, setIsLoading] = useState<boolean>(!initialAuth.isAuthenticated);
  const [isConfigured, setIsConfigured] = useState<boolean>(true);
  const [missingConfig, setMissingConfig] = useState<string[]>([]);
  const [user, setUser] = useState<GoogleUser | null>(initialAuth.user);
  const [accounts, setAccounts] = useState<GoogleUser[]>(initialAuth.accounts);

  const refreshSession = useCallback(async () => {
    try {
      const data = await fetchSession();
      setIsConfigured(data.configured);
      setMissingConfig(data.missingConfig || []);
      setIsAuthenticated(data.isAuthenticated);
      setUser(data.activeAccount);
      setAccounts(data.accounts || []);

      if (data.isAuthenticated && data.activeAccount) {
        try {
          localStorage.setItem(
            CACHED_AUTH_KEY,
            JSON.stringify({
              activeAccount: data.activeAccount,
              accounts: data.accounts || [],
              timestamp: Date.now(),
            })
          );
        } catch {}
      } else {
        try {
          localStorage.removeItem(CACHED_AUTH_KEY);
        } catch {}
      }
    } catch (err) {
      console.warn('[AuthContext] Session load error:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial session check & URL parameter detection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authStatus = params.get('auth');
    const authReason = params.get('reason');

    if (authStatus === 'success') {
      onAuthToast?.('Google account connected');
      // Clean query string from URL without refreshing
      params.delete('auth');
      params.delete('reason');
      const newQuery = params.toString();
      const newUrl = window.location.pathname + (newQuery ? `?${newQuery}` : '');
      window.history.replaceState({}, document.title, newUrl);
    } else if (authStatus === 'error') {
      onAuthToast?.(`Sign-in failed: ${authReason || 'Could not complete authorization'}`);
      params.delete('auth');
      params.delete('reason');
      const newQuery = params.toString();
      const newUrl = window.location.pathname + (newQuery ? `?${newQuery}` : '');
      window.history.replaceState({}, document.title, newUrl);
    } else if (authStatus === 'cancelled') {
      onAuthToast?.('Google sign-in cancelled');
      params.delete('auth');
      const newQuery = params.toString();
      const newUrl = window.location.pathname + (newQuery ? `?${newQuery}` : '');
      window.history.replaceState({}, document.title, newUrl);
    }

    refreshSession();
  }, [refreshSession, onAuthToast]);

  const signIn = (prompt: 'consent' | 'select_account' = 'consent') => {
    startGoogleLogin({ prompt });
  };

  const signOut = async (accountId?: string, all = false) => {
    setIsLoading(true);
    try {
      try {
        localStorage.removeItem(CACHED_AUTH_KEY);
      } catch {}
      await logoutAccountApi(accountId, all);
      await refreshSession();
      onAuthToast?.('Signed out successfully');
    } finally {
      setIsLoading(false);
    }
  };

  const switchAccount = async (accountId: string) => {
    setIsLoading(true);
    try {
      const updated = await switchActiveAccountApi(accountId);
      if (updated) {
        setUser(updated.activeAccount);
        setAccounts(updated.accounts);
        setIsAuthenticated(updated.isAuthenticated);
        try {
          localStorage.setItem(
            CACHED_AUTH_KEY,
            JSON.stringify({
              activeAccount: updated.activeAccount,
              accounts: updated.accounts || [],
              timestamp: Date.now(),
            })
          );
        } catch {}
        onAuthToast?.(`Switched to ${updated.activeAccount?.name || 'account'}`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const disconnect = async (accountId?: string) => {
    setIsLoading(true);
    try {
      try {
        localStorage.removeItem(CACHED_AUTH_KEY);
      } catch {}
      await disconnectAccountApi(accountId);
      await refreshSession();
      onAuthToast?.('Account disconnected and permissions revoked');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        isConfigured,
        missingConfig,
        user,
        accounts,
        signIn,
        signOut,
        switchAccount,
        disconnect,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

