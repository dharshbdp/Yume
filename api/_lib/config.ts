import fs from 'fs';
import path from 'path';

export function loadEnvFiles(): void {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = path.resolve(process.cwd(), file);
    if (fs.existsSync(fullPath)) {
      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        const lines = content.split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx > 0) {
            const key = trimmed.slice(0, eqIdx).trim();
            let val = trimmed.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      } catch (err) {
        console.warn(`[Config] Failed reading ${file}:`, err);
      }
    }
  }

  // Also check for Google Cloud client_secret_*.json downloaded into root
  try {
    const rootFiles = fs.readdirSync(process.cwd());
    const secretFile = rootFiles.find((f) => f.startsWith('client_secret_') && f.endsWith('.json'));
    if (secretFile) {
      const fullPath = path.resolve(process.cwd(), secretFile);
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      const webConfig = parsed.web || parsed.installed;
      if (webConfig) {
        if (!process.env.GOOGLE_CLIENT_ID && webConfig.client_id) {
          process.env.GOOGLE_CLIENT_ID = webConfig.client_id;
        }
        if (!process.env.GOOGLE_CLIENT_SECRET && webConfig.client_secret) {
          process.env.GOOGLE_CLIENT_SECRET = webConfig.client_secret;
        }
      }
    }
  } catch (err) {
    console.warn('[Config] Error auto-detecting client_secret JSON:', err);
  }
}

export interface AppConfig {
  googleClientId: string;
  googleClientSecret: string;
  sessionSecret: string;
  appUrl: string;
  youtubeApiKey: string;
  isConfigured: boolean;
  missingConfig: string[];
}

export function getConfig(reqHost?: string, reqProto = 'http'): AppConfig {
  loadEnvFiles();

  const googleClientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const sessionSecret = (process.env.SESSION_SECRET || 'yume_default_secret_key_change_in_production_32chars').trim();
  const youtubeApiKey = (process.env.VITE_YOUTUBE_API_KEY || process.env.YOUTUBE_API_KEY || '').trim();

  let appUrl = (process.env.APP_URL || '').trim();
  if (!appUrl) {
    if (process.env.VERCEL_URL) {
      appUrl = `https://${process.env.VERCEL_URL}`;
    } else if (reqHost) {
      appUrl = `${reqProto}://${reqHost}`;
    } else {
      appUrl = 'http://localhost:3000';
    }
  }

  // Remove trailing slashes
  appUrl = appUrl.replace(/\/+$/, '');

  const missingConfig: string[] = [];
  if (!googleClientId || googleClientId === 'your_google_client_id_here') {
    missingConfig.push('GOOGLE_CLIENT_ID');
  }
  if (!googleClientSecret || googleClientSecret === 'your_google_client_secret_here') {
    missingConfig.push('GOOGLE_CLIENT_SECRET');
  }

  return {
    googleClientId,
    googleClientSecret,
    sessionSecret,
    appUrl,
    youtubeApiKey,
    isConfigured: missingConfig.length === 0,
    missingConfig,
  };
}
