import crypto from 'crypto';

/**
 * Generates a cryptographically secure random string suitable for PKCE code_verifier
 * (RFC 7636: 43 to 128 characters, unreserved URL-safe characters).
 */
export function generatePkceVerifier(): string {
  return crypto.randomBytes(48).toString('base64url');
}

/**
 * Computes the S256 code_challenge from a code_verifier
 * code_challenge = BASE64URL-ENCODE(SHA256(ASCII(code_verifier)))
 */
export function generatePkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

/**
 * Generates a random state string for anti-CSRF protection during OAuth flow.
 */
export function generateRandomState(extraData?: Record<string, string>): string {
  const nonce = crypto.randomBytes(24).toString('base64url');
  if (!extraData || Object.keys(extraData).length === 0) {
    return nonce;
  }
  const payload = JSON.stringify({ n: nonce, ...extraData });
  return Buffer.from(payload).toString('base64url');
}

/**
 * Parses optional metadata encoded inside state parameter.
 */
export function parseStatePayload(state: string): { nonce: string; prompt?: string; returnTo?: string } | null {
  try {
    const raw = Buffer.from(state, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return { nonce: parsed.n || '', prompt: parsed.prompt, returnTo: parsed.returnTo };
  } catch {
    return { nonce: state };
  }
}

/**
 * Encrypts an object into a compact, tamper-proof AES-256-GCM string.
 */
export function encryptData(data: unknown, secret: string): string {
  const key = crypto.createHash('sha256').update(secret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const json = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts and verifies an AES-256-GCM string created with encryptData.
 * Returns null if data has been tampered with or key is invalid.
 */
export function decryptData<T = unknown>(ciphertext: string, secret: string): T | null {
  try {
    if (!ciphertext || typeof ciphertext !== 'string') return null;
    const parts = ciphertext.split('.');
    if (parts.length !== 3) return null;

    const [ivB64, authTagB64, encB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const authTag = Buffer.from(authTagB64, 'base64url');
    const encrypted = Buffer.from(encB64, 'base64url');

    const key = crypto.createHash('sha256').update(secret).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

