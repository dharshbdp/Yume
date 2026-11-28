import type { IncomingMessage, ServerResponse } from 'http';
import { clearSession, removeAccount, getSession, getActiveAccount } from '../../_lib/session.js';
import { parseJsonBody } from '../../_lib/body.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let targetId = url.searchParams.get('id');
  const logoutAll = url.searchParams.get('all') === 'true';

  if (!targetId && !logoutAll && (req.method === 'POST' || req.method === 'DELETE')) {
    const body = await parseJsonBody(req).catch((): Record<string, any> => ({}));
    targetId = body.id || body.accountId;
  }

  res.setHeader('Content-Type', 'application/json');

  if (logoutAll || !targetId) {
    const session = getSession(req);
    if (session && !logoutAll && session.activeAccountId) {
      // Remove only current active account
      const { session: newSession } = removeAccount(req, res, session.activeAccountId);
      const activeRecord = getActiveAccount(newSession);
      const remaining = newSession ? Object.values(newSession.accounts).map((a) => a.user) : [];

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          success: true,
          activeAccount: activeRecord?.user || null,
          accounts: remaining,
        })
      );
      return;
    }

    clearSession(res);
    res.statusCode = 200;
    res.end(JSON.stringify({ success: true, activeAccount: null, accounts: [] }));
    return;
  }

  const { session: newSession } = removeAccount(req, res, targetId);
  const activeRecord = getActiveAccount(newSession);
  const remaining = newSession ? Object.values(newSession.accounts).map((a) => a.user) : [];

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      success: true,
      activeAccount: activeRecord?.user || null,
      accounts: remaining,
    })
  );
}

