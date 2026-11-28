import type { IncomingMessage, ServerResponse } from 'http';
import { getConfig, resolveRequestOrigin } from '../../_lib/config.js';
import { parseCookies, clearCookie } from '../../_lib/cookies.js';
import {
  OAUTH_STATE_COOKIE_NAME,
  addOrUpdateAccount,
  GoogleUserInfo,
} from '../../_lib/session.js';
import {
  exchangeCodeForTokens,
  fetchGoogleUserInfo,
  fetchUserChannelInfo,
} from '../../_lib/google.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { host, proto } = resolveRequestOrigin(req);
  const url = new URL(req.url || '/', `${proto}://${host}`);
  const config = getConfig(host, proto);

  const errorParam = url.searchParams.get('error');
  if (errorParam) {
    console.warn(`[OAuth Callback] Google returned error: ${errorParam}`);
    res.statusCode = 302;
    res.setHeader('Location', `/?auth=error&reason=${encodeURIComponent(errorParam)}`);
    res.end();
    return;
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (!code || !state) {
    res.statusCode = 302;
    res.setHeader('Location', '/?auth=error&reason=missing_code_or_state');
    res.end();
    return;
  }

  // Retrieve stored PKCE verifier and state from HttpOnly cookie
  const cookies = parseCookies(req);
  const stateCookie = cookies[OAUTH_STATE_COOKIE_NAME];

  if (!stateCookie) {
    console.error('[OAuth Callback] Missing oauth state cookie');
    res.statusCode = 302;
    res.setHeader('Location', '/?auth=error&reason=session_expired');
    res.end();
    return;
  }

  let storedState: string | undefined;
  let codeVerifier: string | undefined;
  let returnTo = '/';

  try {
    const parsed = JSON.parse(stateCookie);
    storedState = parsed.state;
    codeVerifier = parsed.verifier;
    returnTo = parsed.returnTo || '/';
  } catch (err) {
    console.error('[OAuth Callback] Malformed oauth state cookie:', err);
    res.statusCode = 302;
    res.setHeader('Location', '/?auth=error&reason=invalid_cookie');
    res.end();
    return;
  }

  // Clear state cookie
  clearCookie(res, OAUTH_STATE_COOKIE_NAME, '/');

  // Verify anti-CSRF state
  if (storedState !== state) {
    console.error('[OAuth Callback] State mismatch error (CSRF protection)');
    res.statusCode = 302;
    res.setHeader('Location', '/?auth=error&reason=invalid_state');
    res.end();
    return;
  }

  if (!codeVerifier) {
    console.error('[OAuth Callback] Missing code verifier');
    res.statusCode = 302;
    res.setHeader('Location', '/?auth=error&reason=missing_verifier');
    res.end();
    return;
  }

  try {
    const redirectUri = `${config.appUrl}/api/auth/callback`;
    const tokens = await exchangeCodeForTokens(code, codeVerifier, redirectUri, config);

    // Fetch Google profile
    const googleUser = await fetchGoogleUserInfo(tokens.access_token);

    // Fetch YouTube channel info if available
    const channelInfo = await fetchUserChannelInfo(tokens.access_token);

    const fullUser: GoogleUserInfo = {
      ...googleUser,
      ...channelInfo,
    };

    // Store in encrypted multi-account session cookie
    addOrUpdateAccount(req, res, fullUser, tokens);

    // Clean destination URL
    const destination = returnTo.includes('?') ? `${returnTo}&auth=success` : `${returnTo}?auth=success`;
    res.statusCode = 302;
    res.setHeader('Location', destination);
    res.end();
  } catch (err: any) {
    console.error('[OAuth Callback] Token exchange or profile retrieval failed:', err);
    res.statusCode = 302;
    res.setHeader('Location', `/?auth=error&reason=${encodeURIComponent(err?.message || 'exchange_failed')}`);
    res.end();
  }
}

