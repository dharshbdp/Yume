import { GoogleUser } from '../types';

export interface SessionResponse {
  configured: boolean;
  missingConfig: string[];
  isAuthenticated: boolean;
  activeAccount: GoogleUser | null;
  accounts: GoogleUser[];
}

export async function fetchSession(): Promise<SessionResponse> {
  try {
    const res = await fetch('/api/auth/session', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    if (!res.ok) {
      return {
        configured: false,
        missingConfig: ['SERVER_ERROR'],
        isAuthenticated: false,
        activeAccount: null,
        accounts: [],
      };
    }
    return res.json();
  } catch (err) {
    console.warn('[AuthApi] Failed to check session:', err);
    return {
      configured: false,
      missingConfig: ['NETWORK_ERROR'],
      isAuthenticated: false,
      activeAccount: null,
      accounts: [],
    };
  }
}

export function startGoogleLogin(options: { prompt?: 'consent' | 'select_account'; returnTo?: string } = {}): void {
  const prompt = options.prompt || 'consent';
  const returnTo = options.returnTo || window.location.pathname + window.location.search;
  const loginUrl = `/api/auth/login?prompt=${prompt}&returnTo=${encodeURIComponent(returnTo)}`;
  window.location.href = loginUrl;
}

export async function switchActiveAccountApi(accountId: string): Promise<SessionResponse | null> {
  try {
    const res = await fetch('/api/auth/switch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify({ id: accountId }),
    });
    if (!res.ok) return null;
    return res.json();
  } catch (err) {
    console.error('[AuthApi] Switch account error:', err);
    return null;
  }
}

export async function logoutAccountApi(accountId?: string, all = false): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify({ id: accountId, all }),
    });
    return res.ok;
  } catch (err) {
    console.error('[AuthApi] Logout error:', err);
    return false;
  }
}

export async function disconnectAccountApi(accountId?: string): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/disconnect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify({ id: accountId }),
    });
    return res.ok;
  } catch (err) {
    console.error('[AuthApi] Disconnect error:', err);
    return false;
  }
}

