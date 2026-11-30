export const CAPTIONS_PREF_KEY = 'yume_player_captions';

export interface YouTubeCaptionTrack {
  languageCode?: string;
  languageName?: string;
  displayName?: string;
  kind?: string;
  name?: string;
  [key: string]: unknown;
}

/**
 * Loads the persisted player captions preference, defaulting to `false` (off)
 * so YouTube embeds do not enable captions automatically unless requested.
 */
export function loadCaptionsPreference(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(CAPTIONS_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveCaptionsPreference(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CAPTIONS_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage failures
  }
}

/**
 * Chooses the best caption track when enabling subtitles:
 * prefers human-authored English, then auto English, then the first available track.
 */
export function pickCaptionTrack(tracklist: unknown): YouTubeCaptionTrack {
  if (!Array.isArray(tracklist) || tracklist.length === 0) {
    return { languageCode: 'en' };
  }

  const tracks = tracklist.filter((t): t is YouTubeCaptionTrack => Boolean(t && typeof t === 'object'));
  const manualEnglish = tracks.find(
    (t) => typeof t.languageCode === 'string' && t.languageCode.toLowerCase().startsWith('en') && t.kind !== 'asr'
  );
  if (manualEnglish) return manualEnglish;

  const anyEnglish = tracks.find(
    (t) => typeof t.languageCode === 'string' && t.languageCode.toLowerCase().startsWith('en')
  );
  if (anyEnglish) return anyEnglish;

  return tracks[0] || { languageCode: 'en' };
}

/**
 * Applies the user's caption preference directly on a YT.Player instance.
 * Clearing both `captions` and `cc` tracks prevents cached YouTube preferences
 * from keeping captions turned on automatically.
 */
export function applyIframeCaptions(
  player: any,
  enabled: boolean
): { applied: boolean; trackCount: number | null } {
  if (!player) return { applied: false, trackCount: null };

  let trackCount: number | null = null;
  let tracklist: unknown;

  if (typeof player.getOption === 'function') {
    try {
      tracklist = player.getOption('captions', 'tracklist');
      if (!Array.isArray(tracklist)) {
        tracklist = player.getOption('cc', 'tracklist');
      }
      if (Array.isArray(tracklist)) {
        trackCount = tracklist.length;
      }
    } catch {
      // option may not be initialized yet
    }
  }

  if (typeof player.setOption !== 'function') {
    return { applied: false, trackCount };
  }

  let applied = false;
  if (!enabled) {
    try {
      player.setOption('captions', 'track', {});
      applied = true;
    } catch {
      // ignore if captions module not loaded
    }
    try {
      player.setOption('cc', 'track', {});
      applied = true;
    } catch {
      // ignore legacy cc fallback failure
    }
    return { applied, trackCount };
  }

  try {
    if (typeof player.loadModule === 'function') {
      player.loadModule('captions');
    }
  } catch {
    // ignore loadModule errors
  }

  const targetTrack = pickCaptionTrack(tracklist);
  try {
    player.setOption('captions', 'track', targetTrack);
    applied = true;
  } catch {
    // ignore if captions module not loaded
  }
  try {
    player.setOption('cc', 'track', targetTrack);
    applied = true;
  } catch {
    // ignore legacy cc fallback failure
  }

  return { applied, trackCount };
}

/**
 * Sends a caption enable/disable command to an embedded YouTube iframe via postMessage.
 */
export function postIframeCaptionsCommand(iframe: HTMLIFrameElement | null, enabled: boolean): void {
  const win = iframe?.contentWindow;
  if (!win) return;

  const send = (func: string, args: unknown[]) => {
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // ignore cross-origin postMessage errors
    }
  };

  if (enabled) {
    send('loadModule', ['captions']);
    send('setOption', ['captions', 'track', { languageCode: 'en' }]);
  } else {
    send('setOption', ['captions', 'track', {}]);
    send('setOption', ['cc', 'track', {}]);
  }
}
