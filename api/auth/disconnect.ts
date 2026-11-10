import type { IncomingMessage, ServerResponse } from 'http';
import { getSession, removeAccount, getActiveAccount } from '../_lib/session';
import { revokeGoogleToken } from '../_lib/google';

async function parseBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let targetId = url.searchParams.get('id');

  if (!targetId && (req.method === 'POST' || req.method === 'DELETE')) {
    const body = await parseBody(req);
    targetId = body.id || body.accountId;
  }

  const session = getSession(req);
  res.setHeader('Content-Type', 'application/json');

  if (!session) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'unauthenticated', message: 'No active session found.' }));
    return;
  }

  const accountId = targetId || session.activeAccountId;
  const targetRecord = session.accounts[accountId];

  if (!targetRecord) {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'account_not_found', message: 'Account not found in session.' }));
    return;
  }

  // Attempt token revocation with Google
  const tokenToRevoke = targetRecord.tokens.access_token || targetRecord.tokens.refresh_token;
  let revoked = false;
  if (tokenToRevoke) {
    revoked = await revokeGoogleToken(tokenToRevoke);
  }

  // Remove from session
  const { session: newSession } = removeAccount(req, res, accountId);
  const activeRecord = getActiveAccount(newSession);
  const remaining = newSession ? Object.values(newSession.accounts).map((a) => a.user) : [];

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      success: true,
      revoked,
      activeAccount: activeRecord?.user || null,
      accounts: remaining,
    })
  );
}

