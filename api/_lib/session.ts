import type { IncomingMessage, ServerResponse } from 'http';
import { parseCookies, setCookie, clearCookie } from './cookies';
import { encryptData, decryptData } from './crypto';
import { getConfig } from './config';

export const SESSION_COOKIE_NAME = 'yume_session';
export const OAUTH_STATE_COOKIE_NAME = 'yume_oauth_state';
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days in seconds

export interface GoogleUserInfo {
  id: string; // Google sub
  name: string;
  email: string;
  avatarUrl: string;
  channelId?: string;
  channelTitle?: string;
  channelAvatar?: string;
  subscriberCount?: string;
  videoCount?: string;
}

export interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  expires_at: number; // ms timestamp
  scope: string;
  token_type?: string;
  id_token?: string;
}

export interface ConnectedAccountRecord {
  user: GoogleUserInfo;
  tokens: GoogleTokens;
  addedAt: number;
  updatedAt: number;
}

export interface YumeSessionData {
  activeAccountId: string;
  accounts: Record<string, ConnectedAccountRecord>;
  version: number;
}

export function getSession(req: IncomingMessage): YumeSessionData | null {
  const cookies = parseCookies(req);
  const cookieVal = cookies[SESSION_COOKIE_NAME];
  if (!cookieVal) return null;

  const config = getConfig(req.headers.host);
  const session = decryptData<YumeSessionData>(cookieVal, config.sessionSecret);

  if (!session || !session.accounts || typeof session.accounts !== 'object') {
    return null;
  }

  return session;
}

export function saveSession(
  req: IncomingMessage,
  res: ServerResponse,
  session: YumeSessionData
): void {
  const config = getConfig(req.headers.host);
  const encrypted = encryptData(session, config.sessionSecret);
  const host = req.headers.host || '';
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || (req.socket as any)?.encrypted === true;
  const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1');
  const isSecure = isHttps && !isLocalhost;

  setCookie(res, SESSION_COOKIE_NAME, encrypted, {
    maxAge: SESSION_MAX_AGE,
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure,
    path: '/',
  });
}

export function clearSession(res: ServerResponse): void {
  clearCookie(res, SESSION_COOKIE_NAME, '/');
}

/**
 * Returns the currently active account from session, or null if unauthenticated.
 */
export function getActiveAccount(session: YumeSessionData | null): ConnectedAccountRecord | null {
  if (!session || !session.activeAccountId) return null;
  return session.accounts[session.activeAccountId] || null;
}

/**
 * Adds or updates an account in the session.
 */
export function addOrUpdateAccount(
  req: IncomingMessage,
  res: ServerResponse,
  user: GoogleUserInfo,
  tokens: GoogleTokens
): YumeSessionData {
  let session = getSession(req);
  if (!session) {
    session = {
      activeAccountId: user.id,
      accounts: {},
      version: 1,
    };
  }

  const existing = session.accounts[user.id];
  const mergedTokens: GoogleTokens = {
    ...tokens,
    // Preserve existing refresh token if Google didn't issue a new one on this consent
    refresh_token: tokens.refresh_token || existing?.tokens?.refresh_token,
  };

  session.accounts[user.id] = {
    user,
    tokens: mergedTokens,
    addedAt: existing ? existing.addedAt : Date.now(),
    updatedAt: Date.now(),
  };

  // Set as active account
  session.activeAccountId = user.id;

  saveSession(req, res, session);
  return session;
}

/**
 * Switches the active account in the session.
 */
export function switchActiveAccount(
  req: IncomingMessage,
  res: ServerResponse,
  accountId: string
): YumeSessionData | null {
  const session = getSession(req);
  if (!session || !session.accounts[accountId]) {
    return null;
  }

  session.activeAccountId = accountId;
  saveSession(req, res, session);
  return session;
}

/**
 * Removes a specific account from session.
 */
export function removeAccount(
  req: IncomingMessage,
  res: ServerResponse,
  accountId: string
): { session: YumeSessionData | null; removedAccount: ConnectedAccountRecord | null } {
  const session = getSession(req);
  if (!session) return { session: null, removedAccount: null };

  const removed = session.accounts[accountId] || null;
  delete session.accounts[accountId];

  const remainingIds = Object.keys(session.accounts);
  if (remainingIds.length === 0) {
    clearSession(res);
    return { session: null, removedAccount: removed };
  }

  if (session.activeAccountId === accountId) {
    session.activeAccountId = remainingIds[0];
  }

  saveSession(req, res, session);
  return { session, removedAccount: removed };
}

/**
 * Ensures the active account's access token is valid. If it's near expiration,
 * refreshes it with Google using the refresh token and saves the updated session.
 */
export async function getValidAccessToken(
  req: IncomingMessage,
  res: ServerResponse
): Promise<{ accessToken: string; account: ConnectedAccountRecord } | null> {
  const session = getSession(req);
  if (!session) return null;

  const account = getActiveAccount(session);
  if (!account) return null;

  const now = Date.now();
  // If access token has at least 60 seconds of validity left, use it
  if (account.tokens.expires_at > now + 60_000) {
    return { accessToken: account.tokens.access_token, account };
  }

  // Token is expired or expiring; attempt refresh
  if (!account.tokens.refresh_token) {
    console.warn(`[Session] Account ${account.user.email} token expired and no refresh token available`);
    return null;
  }

  const config = getConfig(req.headers.host);
  try {
    const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        refresh_token: account.tokens.refresh_token,
        grant_type: 'refresh_token',
      }),
    });

    if (!refreshRes.ok) {
      console.error(`[Session] Token refresh failed with status ${refreshRes.status}`);
      return null;
    }

    const data = await refreshRes.json();
    account.tokens.access_token = data.access_token;
    account.tokens.expires_at = Date.now() + (data.expires_in * 1000);
    if (data.refresh_token) {
      account.tokens.refresh_token = data.refresh_token;
    }
    account.updatedAt = Date.now();

    session.accounts[account.user.id] = account;
    saveSession(req, res, session);

    return { accessToken: account.tokens.access_token, account };
  } catch (err) {
    console.error('[Session] Error during token refresh:', err);
    return null;
  }
}

