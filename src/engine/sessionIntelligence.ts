import { BehaviouralEvent, getActiveSessionId } from './behaviouralEvents';
import { Category } from '../types';
import { inferCategoryFromText } from './interestProfiler';

export interface SessionMetrics {
  totalEvents: number;
  totalImpressions: number;
  actualPlays: number;
  completedVideos: number;
  abandonedVideos: number;
  replayedVideos: number;
  averageWatchPercentage: number;
  shortsCompletionRate: number; // 0.0 to 100.0%
  replayRate: number; // 0.0 to 100.0%
  sessionDurationMinutes: number;
}

export interface SessionInterestSummary {
  sessionId: string;
  sessionStartTime: number;
  lastActiveTime: number;
  metrics: SessionMetrics;
  activeCategories: Record<string, number>; // Recency & frequency weighted category affinity in this session
  recentTopics: string[]; // Keywords / search queries explored in this session
  repeatedCreators: string[]; // Channel IDs engaged >= 2 times in this session
  shortTermChannelAffinities: Record<string, number>;
  shortTermCategoryAffinities: Record<string, number>;
}

export interface AggregateBehaviouralMetrics {
  totalEvents: number;
  totalImpressions: number;
  actualPlays: number;
  completedVideos: number;
  abandonedVideos: number;
  averageWatchPercentage: number;
  shortsCompletionRate: number;
  replayRate: number;
  activeSessionId: string;
}

/**
 * Extracts session-level intelligence, distinguishing short-term session signals
 * from decayed long-term preferences.
 */
export function analyzeSession(
  events: BehaviouralEvent[],
  targetSessionId?: string
): SessionInterestSummary {
  const effectiveSessionId = targetSessionId || getActiveSessionId();
  const sessionEvents = events.filter((e) => e.sessionId === effectiveSessionId);

  const now = Date.now();
  const sessionStartTime = sessionEvents.length > 0 ? sessionEvents[0].timestamp : now;
  const lastActiveTime = sessionEvents.length > 0 ? sessionEvents[sessionEvents.length - 1].timestamp : now;
  const sessionDurationMinutes = Math.max(0, Math.round(((lastActiveTime - sessionStartTime) / 60000) * 10) / 10);

  let totalImpressions = 0;
  let actualPlays = 0;
  let completedVideos = 0;
  let abandonedVideos = 0;
  let replayedVideos = 0;
  let shortsPlays = 0;
  let shortsCompletions = 0;

  const watchPercentages: number[] = [];
  const channelFrequency: Record<string, number> = {};
  const activeCategories: Record<string, number> = {};
  const shortTermChannelAffinities: Record<string, number> = {};
  const shortTermCategoryAffinities: Record<string, number> = {};
  const recentTopicsSet = new Set<string>();

  for (const event of sessionEvents) {
    const isShort = event.contentType === 'SHORT' || event.eventType.startsWith('SHORTS_');

    // Creator frequency
    if (event.channelId) {
      channelFrequency[event.channelId] = (channelFrequency[event.channelId] || 0) + 1;
    }

    // Category discovery
    if (event.category && event.category !== 'All') {
      activeCategories[event.category] = (activeCategories[event.category] || 0) + 1;
    }

    // Search query or title topic extraction
    if (event.eventType === 'SEARCH_PERFORMED' && event.metadata?.query) {
      const q = String(event.metadata.query).trim().toLowerCase();
      if (q.length > 2) recentTopicsSet.add(q);
      const inferred = inferCategoryFromText(q);
      if (inferred && inferred !== 'All') {
        activeCategories[inferred] = (activeCategories[inferred] || 0) + 2;
      }
    }

    switch (event.eventType) {
      case 'VIDEO_IMPRESSION': {
        totalImpressions += 1;
        break;
      }
      case 'VIDEO_PLAY': {
        actualPlays += 1;
        if (isShort) shortsPlays += 1;
        if (event.channelId) {
          shortTermChannelAffinities[event.channelId] = (shortTermChannelAffinities[event.channelId] || 0) + 1.0;
        }
        break;
      }
      case 'VIDEO_PROGRESS': {
        if (typeof event.playbackPercentage === 'number') {
          watchPercentages.push(event.playbackPercentage);
        }
        break;
      }
      case 'VIDEO_COMPLETED':
      case 'SHORTS_COMPLETED': {
        completedVideos += 1;
        if (isShort) shortsCompletions += 1;
        if (event.channelId) {
          shortTermChannelAffinities[event.channelId] = (shortTermChannelAffinities[event.channelId] || 0) + 3.0;
        }
        if (event.category && event.category !== 'All') {
          shortTermCategoryAffinities[event.category] = (shortTermCategoryAffinities[event.category] || 0) + 2.0;
        }
        break;
      }
      case 'VIDEO_ABANDONED':
      case 'SHORTS_SWIPE_AWAY': {
        abandonedVideos += 1;
        if (event.channelId) {
          // Negative short-term modifier
          shortTermChannelAffinities[event.channelId] = (shortTermChannelAffinities[event.channelId] || 0) - 1.5;
        }
        break;
      }
      case 'VIDEO_REPLAYED':
      case 'SHORTS_REPLAYED': {
        replayedVideos += 1;
        if (event.channelId) {
          shortTermChannelAffinities[event.channelId] = (shortTermChannelAffinities[event.channelId] || 0) + 4.0;
        }
        if (event.category && event.category !== 'All') {
          shortTermCategoryAffinities[event.category] = (shortTermCategoryAffinities[event.category] || 0) + 2.5;
        }
        break;
      }
      case 'VIDEO_LIKED': {
        if (event.channelId) {
          shortTermChannelAffinities[event.channelId] = (shortTermChannelAffinities[event.channelId] || 0) + 2.5;
        }
        break;
      }
      case 'VIDEO_DISLIKED': {
        if (event.channelId) {
          shortTermChannelAffinities[event.channelId] = (shortTermChannelAffinities[event.channelId] || 0) - 4.0;
        }
        break;
      }
      default:
        break;
    }
  }

  // Calculate average watch percentage
  const avgWatch =
    watchPercentages.length > 0
      ? Math.round(watchPercentages.reduce((a, b) => a + b, 0) / watchPercentages.length)
      : completedVideos > 0
      ? 88
      : actualPlays > 0
      ? 35
      : 0;

  // Shorts completion rate
  const shortsCompRate =
    shortsPlays > 0 ? Math.round((shortsCompletions / shortsPlays) * 100) : 0;

  // Replay rate
  const replayRate =
    actualPlays > 0 ? Math.round((replayedVideos / actualPlays) * 100) : 0;

  // Identify repeated creator consumption (viewed/engaged >= 2 times in session)
  const repeatedCreators = Object.entries(channelFrequency)
    .filter(([_, count]) => count >= 2)
    .map(([chId]) => chId);

  return {
    sessionId: effectiveSessionId,
    sessionStartTime,
    lastActiveTime,
    metrics: {
      totalEvents: sessionEvents.length,
      totalImpressions,
      actualPlays,
      completedVideos,
      abandonedVideos,
      replayedVideos,
      averageWatchPercentage: avgWatch,
      shortsCompletionRate: shortsCompRate,
      replayRate,
      sessionDurationMinutes,
    },
    activeCategories,
    recentTopics: Array.from(recentTopicsSet),
    repeatedCreators,
    shortTermChannelAffinities,
    shortTermCategoryAffinities,
  };
}

/**
 * Computes aggregate behavioural metrics across lifetime/buffered events for diagnostics
 */
export function computeAggregateBehaviouralMetrics(
  events: BehaviouralEvent[]
): AggregateBehaviouralMetrics {
  let totalImpressions = 0;
  let actualPlays = 0;
  let completedVideos = 0;
  let abandonedVideos = 0;
  let replayedVideos = 0;
  let shortsPlays = 0;
  let shortsCompletions = 0;
  const watchPercentages: number[] = [];

  for (const event of events) {
    const isShort = event.contentType === 'SHORT' || event.eventType.startsWith('SHORTS_');
    if (event.eventType === 'VIDEO_IMPRESSION') totalImpressions += 1;
    if (event.eventType === 'VIDEO_PLAY') {
      actualPlays += 1;
      if (isShort) shortsPlays += 1;
    }
    if (event.eventType === 'VIDEO_PROGRESS' && typeof event.playbackPercentage === 'number') {
      watchPercentages.push(event.playbackPercentage);
    }
    if (event.eventType === 'VIDEO_COMPLETED' || event.eventType === 'SHORTS_COMPLETED') {
      completedVideos += 1;
      if (isShort) shortsCompletions += 1;
    }
    if (event.eventType === 'VIDEO_ABANDONED' || event.eventType === 'SHORTS_SWIPE_AWAY') {
      abandonedVideos += 1;
    }
    if (event.eventType === 'VIDEO_REPLAYED' || event.eventType === 'SHORTS_REPLAYED') {
      replayedVideos += 1;
    }
  }

  const averageWatchPercentage =
    watchPercentages.length > 0
      ? Math.round(watchPercentages.reduce((a, b) => a + b, 0) / watchPercentages.length)
      : completedVideos > 0
      ? 85
      : 0;

  const shortsCompletionRate =
    shortsPlays > 0 ? Math.round((shortsCompletions / shortsPlays) * 100) : 0;

  const replayRate =
    actualPlays > 0 ? Math.round((replayedVideos / actualPlays) * 100) : 0;

  return {
    totalEvents: events.length,
    totalImpressions,
    actualPlays,
    completedVideos,
    abandonedVideos,
    averageWatchPercentage,
    shortsCompletionRate,
    replayRate,
    activeSessionId: getActiveSessionId(),
  };
}

