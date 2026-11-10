import { Video } from '../types';
import { ShortsInterestProfile } from './shortsProfiler';

export interface ScoredShort {
  video: Video;
  score: number;
  reasons: string[];
}

/**
 * Evaluates and scores an individual short candidate using the dedicated Shorts model.
 */
export function scoreShort(video: Video, profile: ShortsInterestProfile): ScoredShort {
  let score = 50.0;
  const reasons: string[] = [];

  // Channel affinity boost (derived purely from shorts interactions)
  const channelAffinity = video.channelId ? profile.channelAffinity[video.channelId] : 0;
  if (channelAffinity && channelAffinity > 0) {
    const boost = Math.min(25, channelAffinity * 3.5);
    score += boost;
    reasons.push(`Creator affinity: +${boost.toFixed(1)}`);
  } else if (channelAffinity && channelAffinity < 0) {
    const penalty = Math.max(-20, channelAffinity * 2.0);
    score += penalty;
    reasons.push(`Skipped creator penalty: ${penalty.toFixed(1)}`);
  }

  // Already liked boost
  if (profile.likedShortIds.has(video.id)) {
    score += 15.0;
    reasons.push('Favorited short: +15.0');
  }

  // Recently watched penalty (prioritizes fresh vertical discovery)
  if (profile.watchedShortIds.has(video.id)) {
    score -= 30.0;
    reasons.push('Previously watched: -30.0');
  }

  // Skipped short penalty
  if (profile.skippedShortIds.has(video.id)) {
    score -= 40.0;
    reasons.push('Quickly skipped: -40.0');
  }

  return {
    video,
    score: Math.max(0, Math.round(score * 10) / 10),
    reasons,
  };
}

/**
 * Filters and ranks candidate shorts according to the user's Shorts profile.
 */
export function rankShorts(candidates: Video[], profile: ShortsInterestProfile): Video[] {
  const scored = candidates.map((short) => scoreShort(short, profile));
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.video);
}

