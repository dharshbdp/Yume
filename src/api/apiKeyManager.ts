const LOCAL_STORAGE_KEY = 'yume_youtube_api_key';

export function getApiKey(): string {
  // First check LocalStorage for user-provided key if running in a browser context
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const userKey = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (userKey && userKey.trim().length > 0) {
        return userKey.trim();
      }
    } catch {
      // In restricted sandbox, iframe, or SSR environments
    }
  }
  
  // Fallback to Vite environment variable
  const envKey = import.meta?.env?.VITE_YOUTUBE_API_KEY;
  if (envKey && envKey.trim().length > 0 && envKey !== 'your_youtube_api_key_here') {
    return envKey.trim();
  }

  return '';
}

export function setApiKey(key: string): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    if (key && key.trim().length > 0) {
      localStorage.setItem(LOCAL_STORAGE_KEY, key.trim());
    } else {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function clearApiKey(): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function hasApiKey(): boolean {
  return getApiKey().length > 0;
}

export async function validateApiKey(key: string): Promise<boolean> {
  if (!key || key.trim().length === 0) return false;
  try {
    const url = `https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&key=${encodeURIComponent(key.trim())}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data.items);
    }
    return false;
  } catch (err) {
    console.warn('API key validation error:', err);
    return false;
  }
}

