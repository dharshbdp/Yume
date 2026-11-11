import { Video, ContentKind } from '../types';

export type ClassifiedKind = 'SHORT' | 'REGULAR' | 'UNKNOWN';

export interface ClassificationResult {
  kind: ClassifiedKind;
  confidence: number; // 0.0 to 1.0
  reasons: string[];
  durationSeconds?: number;
}

// In-memory LRU-like cache to avoid recomputing classification across screens
const classificationCache = new Map<string, ClassificationResult>();
const MAX_CACHE_SIZE = 2000;

/**
 * Regex patterns for detecting Shorts in text (title, description, tags).
 * Matches #shorts, #short, #youtubeshorts, #ytshorts with word boundaries.
 */
const SHORTS_HASHTAG_REGEX = /(?:^|\s)(?:#shorts?|#youtubeshorts|#ytshorts)(?:$|\s|[.,!?;:])/i;
const SHORTS_KEYWORD_REGEX = /\b(?:shorts?|youtube shorts|vertical video)\b/i;

/**
 * Multi-factor YouTube content classification engine.
 * Combines duration (including extended 180s limit), title/description hashtags,
 * upstream Innertube models, and aspect ratio signals to accurately classify videos.
 */
export function classifyVideo(video: Video): ClassificationResult {
  if (!video || !video.id) {
    return {
      kind: 'UNKNOWN',
      confidence: 0,
      reasons: ['Missing video metadata'],
    };
  }

  // Check in-memory cache
  if (classificationCache.has(video.id)) {
    return classificationCache.get(video.id)!;
  }

  const reasons: string[] = [];
  let shortScore = 0;
  let regularScore = 0;

  const durationSec = video.durationSeconds;
  const title = video.title || '';
  const description = video.description || '';
  const contentKind = video.contentKind;

  // 1. HARD DISQUALIFIERS FOR SHORTS:
  // YouTube strictly limits Shorts to a maximum of 3 minutes (180 seconds).
  // Any video > 180 seconds CANNOT be a Short.
  if (typeof durationSec === 'number' && durationSec > 180) {
    regularScore += 100;
    reasons.push(`Duration (${durationSec}s) exceeds maximum 3-minute Shorts limit`);
    
    const result: ClassificationResult = {
      kind: 'REGULAR',
      confidence: 1.0,
      reasons,
      durationSeconds: durationSec,
    };
    cacheResult(video.id, result);
    return result;
  }

  // Live broadcasts, channels, and playlists are non-Short regular content
  if (video.liveBroadcastContent === 'live' || video.liveBroadcastContent === 'upcoming' || contentKind === 'live' || contentKind === 'upcoming') {
    const result: ClassificationResult = {
      kind: 'REGULAR',
      confidence: 0.99,
      reasons: ['Live broadcast or upcoming premiere'],
      durationSeconds: durationSec,
    };
    cacheResult(video.id, result);
    return result;
  }

  if (contentKind === 'channel' || contentKind === 'playlist') {
    const result: ClassificationResult = {
      kind: 'REGULAR',
      confidence: 1.0,
      reasons: ['Container content (channel/playlist)'],
    };
    cacheResult(video.id, result);
    return result;
  }

  // 2. HASHTAG SIGNALS (#shorts in title or description)
  const titleHashtag = SHORTS_HASHTAG_REGEX.test(title);
  const descHashtag = SHORTS_HASHTAG_REGEX.test(description);

  if (titleHashtag) {
    shortScore += 50;
    reasons.push('Title contains #shorts hashtag');
  }

  if (descHashtag) {
    shortScore += 30;
    reasons.push('Description contains #shorts hashtag');
  }

  // 3. UPSTREAM INNERTUBE / REEL MODEL SIGNALS
  // If the video was parsed from a reelShelfRenderer or shortsLockupViewModel
  if (contentKind === 'short') {
    shortScore += 45;
    reasons.push('Parsed from YouTube Shorts reel lockup model');
  }

  // 4. DURATION SIGNALS (0 to 180 seconds)
  if (typeof durationSec === 'number' && durationSec > 0) {
    if (durationSec <= 60) {
      // Classic 60-second Short range
      shortScore += 35;
      reasons.push(`Duration (${durationSec}s) is within classic 60s Short range`);
    } else if (durationSec <= 180) {
      // Extended 60s - 180s Shorts range (e.g. 1:06, 1:09 videos)
      if (titleHashtag || descHashtag || contentKind === 'short') {
        shortScore += 40;
        reasons.push(`Duration (${durationSec}s) is in extended 3-minute Shorts range with #shorts evidence`);
      } else {
        // Between 60s and 180s with NO #shorts hashtag: likely a regular short video (teaser, clip, trailer)
        regularScore += 35;
        reasons.push(`Duration (${durationSec}s) between 60s-180s without Shorts metadata suggests regular video`);
      }
    }
  }

  // 5. THUMBNAIL ASPECT RATIO & METADATA SIGNALS
  // Shorts frequently use square or 9:16 portrait previews
  if (video.thumbnailUrl) {
    if (video.thumbnailUrl.includes('shorts-shelf') || video.thumbnailUrl.includes('reelItemRenderer')) {
      shortScore += 30;
      reasons.push('Thumbnail metadata indicates vertical reel');
    }
  }

  // 6. SYNTHESIZE DECISION & CONFIDENCE
  let kind: ClassifiedKind = 'UNKNOWN';
  let confidence = 0.5;

  if (shortScore >= 60 && shortScore > regularScore + 20) {
    kind = 'SHORT';
    confidence = Math.min(1.0, Number((shortScore / 90).toFixed(2)));
  } else if (regularScore >= 50 && regularScore > shortScore + 20) {
    kind = 'REGULAR';
    confidence = Math.min(1.0, Number((regularScore / 80).toFixed(2)));
  } else if (typeof durationSec === 'number' && durationSec > 0) {
    // Weak duration heuristics when no explicit hashtag is present
    if (durationSec <= 45 && contentKind === 'short') {
      kind = 'SHORT';
      confidence = 0.75;
      reasons.push('Under 45s with upstream short flag');
    } else if (durationSec > 120 && !titleHashtag) {
      kind = 'REGULAR';
      confidence = 0.8;
      reasons.push('Over 2 minutes without Shorts indicator');
    } else {
      kind = 'UNKNOWN';
      confidence = 0.4;
      reasons.push('Ambiguous duration without definitive vertical evidence');
    }
  } else {
    kind = 'UNKNOWN';
    confidence = 0.2;
    reasons.push('Insufficient metadata to determine content format');
  }

  const result: ClassificationResult = {
    kind,
    confidence,
    reasons,
    durationSeconds: durationSec,
  };

  cacheResult(video.id, result);
  return result;
}

function cacheResult(id: string, result: ClassificationResult) {
  if (classificationCache.size >= MAX_CACHE_SIZE) {
    // Evict oldest 200 entries
    const iter = classificationCache.keys();
    for (let i = 0; i < 200; i++) {
      const k = iter.next().value;
      if (k) classificationCache.delete(k);
    }
  }
  classificationCache.set(id, result);
}

/**
 * Returns true if video is verified as a vertical Short with high confidence.
 */
export function isVerifiedShort(video: Video): boolean {
  const result = classifyVideo(video);
  return result.kind === 'SHORT' && result.confidence >= 0.65;
}

/**
 * Returns true if video is verified as a standard horizontal long-form video.
 */
export function isVerifiedRegular(video: Video): boolean {
  const result = classifyVideo(video);
  return result.kind === 'REGULAR' && result.confidence >= 0.65;
}

/**
 * Strict content filter for the regular Home feed:
 * Excludes verified Shorts, live broadcasts, upcoming premieres, channels, and playlists.
 * UNKNOWN videos are treated conservatively:
 * - If duration is under 75s without proof of horizontal format, it is withheld from Home.
 */
export function isEligibleHomeFeedVideo(video: Video): boolean {
  if (!video || !video.id) return false;

  const result = classifyVideo(video);

  // Reject all verified Shorts
  if (result.kind === 'SHORT') {
    return false;
  }

  // Reject live, upcoming, channel, and playlist
  if (
    video.contentKind === 'live' ||
    video.contentKind === 'upcoming' ||
    video.contentKind === 'channel' ||
    video.contentKind === 'playlist'
  ) {
    return false;
  }

  // Reject titles with #shorts
  if (video.title && SHORTS_HASHTAG_REGEX.test(video.title)) {
    return false;
  }

  // Conservative handling for UNKNOWN videos:
  // If duration is <= 70s and kind is UNKNOWN, withhold from regular Home feed
  if (result.kind === 'UNKNOWN' && typeof video.durationSeconds === 'number' && video.durationSeconds <= 70) {
    return false;
  }

  return true;
}

/**
 * Filter for dedicated Shorts feed:
 * Must be verified as a Short or have strong vertical Short indicators.
 */
export function isEligibleShortsFeedVideo(video: Video): boolean {
  if (!video || !video.id) return false;

  const result = classifyVideo(video);
  if (result.kind === 'SHORT') return true;

  // Disallow any video over 180 seconds under any circumstance
  if (typeof video.durationSeconds === 'number' && video.durationSeconds > 180) {
    return false;
  }

  // If title has #shorts and duration <= 180s, eligible
  if (video.title && SHORTS_HASHTAG_REGEX.test(video.title)) {
    return true;
  }

  return false;
}

