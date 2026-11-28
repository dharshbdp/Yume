import type { IncomingMessage, ServerResponse } from 'http';
import { getConfig, resolveRequestOrigin } from '../../_lib/config.js';
import { generatePkceVerifier, generatePkceChallenge, generateRandomState } from '../../_lib/crypto.js';
import { setCookie } from '../../_lib/cookies.js';
import { OAUTH_STATE_COOKIE_NAME } from '../../_lib/session.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { host, proto, isHttps, isLocalhost } = resolveRequestOrigin(req);
  const url = new URL(req.url || '/', `${proto}://${host}`);
  const config = getConfig(host, proto);

  if (!config.isConfigured) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: 'configuration_missing',
        message: 'Google OAuth credentials are not configured.',
        missingConfig: config.missingConfig,
      })
    );
    return;
  }

  const prompt = url.searchParams.get('prompt') || 'consent';
  const returnTo = url.searchParams.get('returnTo') || '/';

  const codeVerifier = generatePkceVerifier();
  const codeChallenge = generatePkceChallenge(codeVerifier);
  const stateNonce = generateRandomState({ prompt, returnTo });

  // Store state and verifier in temporary HttpOnly cookie (valid for 10 minutes)
  const stateCookiePayload = JSON.stringify({
    state: stateNonce,
    verifier: codeVerifier,
    returnTo,
  });

  setCookie(res, OAUTH_STATE_COOKIE_NAME, stateCookiePayload, {
    maxAge: 600, // 10 minutes
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps && !isLocalhost,
    path: '/',
  });

  const redirectUri = `${config.appUrl}/api/auth/callback`;
  const scopes = [
    'openid',
    'email',
    'profile',
    'https://www.googleapis.com/auth/youtube.readonly',
  ].join(' ');

  const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  googleAuthUrl.searchParams.set('client_id', config.googleClientId);
  googleAuthUrl.searchParams.set('redirect_uri', redirectUri);
  googleAuthUrl.searchParams.set('response_type', 'code');
  googleAuthUrl.searchParams.set('scope', scopes);
  googleAuthUrl.searchParams.set('code_challenge', codeChallenge);
  googleAuthUrl.searchParams.set('code_challenge_method', 'S256');
  googleAuthUrl.searchParams.set('state', stateNonce);
  googleAuthUrl.searchParams.set('access_type', 'offline');
  googleAuthUrl.searchParams.set('prompt', prompt);
  googleAuthUrl.searchParams.set('include_granted_scopes', 'true');

  // If client requested JSON, return the auth URL
  if (url.searchParams.get('format') === 'json' || req.headers.accept?.includes('application/json')) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ authUrl: googleAuthUrl.toString() }));
    return;
  }

  // Otherwise perform standard 302 redirect
  res.statusCode = 302;
  res.setHeader('Location', googleAuthUrl.toString());
  res.end();
}

