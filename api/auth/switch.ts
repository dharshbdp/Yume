import type { IncomingMessage, ServerResponse } from 'http';
import { switchActiveAccount, getActiveAccount } from '../_lib/session';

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

  if (!targetId && (req.method === 'POST' || req.method === 'PUT')) {
    const body = await parseBody(req);
    targetId = body.id || body.accountId;
  }

  res.setHeader('Content-Type', 'application/json');

  if (!targetId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'missing_account_id', message: 'Target account ID is required.' }));
    return;
  }

  const updatedSession = switchActiveAccount(req, res, targetId);
  if (!updatedSession) {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'account_not_found', message: 'Account not found in active session.' }));
    return;
  }

  const activeRecord = getActiveAccount(updatedSession);
  const allAccounts = Object.values(updatedSession.accounts).map((acc) => acc.user);

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      success: true,
      activeAccount: activeRecord?.user || null,
      accounts: allAccounts,
    })
  );
}

