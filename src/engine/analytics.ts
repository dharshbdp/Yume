import { loadTelemetryEvents, TelemetryEvent } from './telemetry';
import { inferCategoryFromText } from './interestProfiler';
import { Video } from '../types';

export interface QuotaStatus {
  date: string;
  unitsUsed: number;
  budget: number;
  percentage: number;
  remaining: number;
}

const QUOTA_STORAGE_PREFIX = 'yume_quota_usage_';
const DAILY_QUOTA_BUDGET = 10000;

export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Records YouTube API quota consumption by endpoint.
 * search.list = 100 units
 * videos.list / subscriptions.list = 1 unit
 */
export function recordQuotaConsumption(units: number): void {
  try {
    const today = getTodayDateString();
    const key = `${QUOTA_STORAGE_PREFIX}${today}`;
    const current = parseInt(localStorage.getItem(key) || '0', 10);
    localStorage.setItem(key, String(current + units));
  } catch {
    // ignore
  }
}

export function getDailyQuotaStatus(): QuotaStatus {
  try {
    const today = getTodayDateString();
    const key = `${QUOTA_STORAGE_PREFIX}${today}`;
    const unitsUsed = parseInt(localStorage.getItem(key) || '0', 10);
    const percentage = Math.min(100, Math.round((unitsUsed / DAILY_QUOTA_BUDGET) * 100));
    return {
      date: today,
      unitsUsed,
      budget: DAILY_QUOTA_BUDGET,
      percentage,
      remaining: Math.max(0, DAILY_QUOTA_BUDGET - unitsUsed),
    };
  } catch {
    return {
      date: getTodayDateString(),
      unitsUsed: 0,
      budget: DAILY_QUOTA_BUDGET,
      percentage: 0,
      remaining: DAILY_QUOTA_BUDGET,
    };
  }
}

/**
 * Calculates Click-Through Rate (CTR) percentage (0.0% to 100.0%)
 */
export function calculateCTR(impressions: number, clicks: number): number {
  if (impressions <= 0) return 0;
  const ctr = (clicks / impressions) * 100;
  return Math.round(ctr * 10) / 10;
}

/**
 * Calculates mean dwell time in seconds across watched events
 */
export function calculateMeanDwell(dwellSecondsList: number[]): number {
  if (dwellSecondsList.length === 0) return 0;
  const sum = dwellSecondsList.reduce((acc, d) => acc + d, 0);
  return Math.round((sum / dwellSecondsList.length) * 10) / 10;
}

/**
 * Calculates Shannon Diversity Entropy across recommendation candidates.
 * H = - sum(p_i * ln(p_i))
 * Higher entropy signifies greater creator and topic variety.
 */
export function calculateDiversityEntropy(videos: { channelId?: string }[]): {
  entropy: number;
  uniqueChannels: number;
  totalVideos: number;
} {
  const total = videos.length;
  if (total === 0) {
    return { entropy: 0, uniqueChannels: 0, totalVideos: 0 };
  }

  const freq: Record<string, number> = {};
  for (const v of videos) {
    const key = v.channelId || 'unknown_channel';
    freq[key] = (freq[key] || 0) + 1;
  }

  const uniqueChannels = Object.keys(freq).length;
  let entropy = 0;

  for (const count of Object.values(freq)) {
    const p = count / total;
    if (p > 0) {
      entropy -= p * Math.log2(p);
    }
  }

  return {
    entropy: Math.round(entropy * 100) / 100,
    uniqueChannels,
    totalVideos: total,
  };
}

/**
 * Calculates Shannon Category Diversity Entropy across recommendation candidates:
 * H(X) = - sum(p_i * log2(p_i))
 * Measures how well balanced the candidate set is across intellectual disciplines.
 */
export function calculateCategoryEntropy(videos: Video[]): {
  entropy: number;
  categoryDistribution: Record<string, number>;
} {
  const total = videos.length;
  if (total === 0) {
    return { entropy: 0, categoryDistribution: {} };
  }

  const freq: Record<string, number> = {};
  for (const v of videos) {
    const cat = inferCategoryFromText(`${v.title} ${v.description || ''}`) || 'General';
    freq[cat] = (freq[cat] || 0) + 1;
  }

  let entropy = 0;
  for (const count of Object.values(freq)) {
    const p = count / total;
    if (p > 0) {
      entropy -= p * Math.log2(p);
    }
  }

  return {
    entropy: Math.round(entropy * 100) / 100,
    categoryDistribution: freq,
  };
}

export interface RecommendationAnalyticsSummary {
  impressions: number;
  clicks: number;
  ctr: number;
  meanDwellSeconds: number;
  completions: number;
  skips: number;
  skipRate: number;
  quota: QuotaStatus;
}

export function getRecommendationAnalytics(accountId?: string | null): RecommendationAnalyticsSummary {
  const events = loadTelemetryEvents(accountId);
  let impressions = 0;
  let clicks = 0;
  let completions = 0;
  let skips = 0;
  const dwells: number[] = [];

  for (const event of events) {
    if (event.eventType === 'impression' || event.eventType === 'VIDEO_IMPRESSION') impressions++;
    if (
      event.eventType === 'click' ||
      event.eventType === 'watch_start' ||
      event.eventType === 'VIDEO_CLICK' ||
      event.eventType === 'VIDEO_PLAY'
    ) {
      clicks++;
    }
    if (
      event.eventType === 'watch_complete' ||
      event.eventType === 'VIDEO_COMPLETED' ||
      event.eventType === 'SHORTS_COMPLETED'
    ) {
      completions++;
    }
    if (
      event.eventType === 'skip' ||
      event.eventType === 'VIDEO_ABANDONED' ||
      event.eventType === 'SHORTS_SWIPE_AWAY'
    ) {
      skips++;
    }
    if (typeof event.dwellSeconds === 'number' && event.dwellSeconds > 0) {
      dwells.push(event.dwellSeconds);
    }
  }

  const totalActions = completions + skips;
  const skipRate = totalActions > 0 ? Math.round((skips / totalActions) * 100) : 0;

  return {
    impressions,
    clicks,
    ctr: calculateCTR(impressions, clicks),
    meanDwellSeconds: calculateMeanDwell(dwells),
    completions,
    skips,
    skipRate,
    quota: getDailyQuotaStatus(),
  };
}

