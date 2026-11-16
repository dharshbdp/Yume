import type { IncomingMessage, ServerResponse } from 'http';

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const list: Record<string, string> = {};
  const pairs = header.split(';');

  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const key = pair.substring(0, idx).trim();
    const rawVal = pair.substring(idx + 1).trim();
    try {
      list[key] = decodeURIComponent(rawVal);
    } catch {
      list[key] = rawVal;
    }
  }

  return list;
}

export interface CookieOptions {
  maxAge?: number; // seconds
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  path?: string;
  domain?: string;
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  let cookie = `${name}=${encodeURIComponent(value)}`;
  if (options.maxAge !== undefined) {
    cookie += `; Max-Age=${options.maxAge}`;
    // Explicit Expires attribute ensures persistence across browser restarts
    const expiresDate = new Date(Date.now() + options.maxAge * 1000);
    cookie += `; Expires=${expiresDate.toUTCString()}`;
  }
  cookie += `; Path=${options.path || '/'}`;
  if (options.domain) {
    cookie += `; Domain=${options.domain}`;
  }
  if (options.httpOnly !== false) {
    cookie += '; HttpOnly';
  }
  if (options.secure) {
    cookie += '; Secure';
  }
  if (options.sameSite) {
    cookie += `; SameSite=${options.sameSite}`;
  } else {
    cookie += '; SameSite=Lax';
  }

  return cookie;
}

export function setCookie(res: ServerResponse, name: string, value: string, options: CookieOptions = {}): void {
  const cookieStr = serializeCookie(name, value, options);
  const existing = res.getHeader('Set-Cookie');

  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    // Replace if name matches, or append
    const filtered = existing.filter((c) => !c.startsWith(`${name}=`));
    res.setHeader('Set-Cookie', [...filtered, cookieStr]);
  } else if (typeof existing === 'string') {
    if (existing.startsWith(`${name}=`)) {
      res.setHeader('Set-Cookie', cookieStr);
    } else {
      res.setHeader('Set-Cookie', [existing, cookieStr]);
    }
  }
}

export function clearCookie(res: ServerResponse, name: string, path = '/'): void {
  setCookie(res, name, '', {
    path,
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
  });
}

