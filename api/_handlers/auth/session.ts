import type { IncomingMessage, ServerResponse } from 'http';
import { getConfig, resolveRequestOrigin } from '../../_lib/config.js';
import { getSession, getActiveAccount } from '../../_lib/session.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { host, proto } = resolveRequestOrigin(req);
  const config = getConfig(host, proto);
  const session = getSession(req);
  const activeRecord = getActiveAccount(session);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  if (!session || !activeRecord) {
    res.end(
      JSON.stringify({
        configured: config.isConfigured,
        missingConfig: config.missingConfig,
        isAuthenticated: false,
        activeAccount: null,
        accounts: [],
      })
    );
    return;
  }

  const allAccounts = Object.values(session.accounts).map((acc) => acc.user);

  res.end(
    JSON.stringify({
      configured: config.isConfigured,
      missingConfig: config.missingConfig,
      isAuthenticated: true,
      activeAccount: activeRecord.user,
      accounts: allAccounts,
    })
  );
}

