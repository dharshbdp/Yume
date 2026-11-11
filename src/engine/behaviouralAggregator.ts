import { BehaviouralEvent } from './behaviouralEvents';
import { Category } from '../types';
import { inferCategoryFromText } from './interestProfiler';
import { computeExponentialDecay } from './telemetry';

export interface CreatorEngagement {
  channelId: string;
  channelTitle?: string;
  engagementScore: number;
  totalPlays: number;
  completedCount: number;
  abandonedCount: number;
  watchTimeSeconds: number;
}

export interface CategoryEngagement {
  category: Category;
  weight: number;
  eventCount: number;
}

export interface ShortsAnalytics {
  totalPlays: number;
  completions: number;
  completionRate: number; // 0 to 100%
  replays: number;
  replayRate: number; // 0 to 100%
  swipesAway: number;
  swipeAwayRate: number; // 0 to 100%
}

export interface LongFormAnalytics {
  totalPlays: number;
  completions: number;
  completionRate: number; // 0 to 100%
  abandoned: number;
  abandonRate: number; // 0 to 100%
  averageDwellSeconds: number;
}

export interface InterestDrift {
  recentCategories: Record<string, number>; // last 48h
  historicalCategories: Record<string, number>; // older than 48h
  risingTopics: string[];
  coolingTopics: string[];
}

export interface AggregatedBehaviouralProfile {
  totalEvents: number;
  averageWatchPercentage: number;
  overallCompletionRate: number;
  overallReplayRate: number;
  overallSkipRate: number;
  topCreators: CreatorEngagement[];
  topCategories: CategoryEngagement[];
  topicAffinities: Record<string, number>;
  shorts: ShortsAnalytics;
  longForm: LongFormAnalytics;
  drift: InterestDrift;
  interestDrift: InterestDrift;
  lastCalculated: number;
}

/**
 * Aggregates raw behavioural events into structured analytical models.
 * Applies exponential decay weighting to historical signals.
 */
export function aggregateBehaviouralProfile(
  eventsOrAccount: BehaviouralEvent[] | string,
  eventsOrNow?: BehaviouralEvent[] | number,
  maybeNow?: number
): AggregatedBehaviouralProfile {
  let events: BehaviouralEvent[] = [];
  let now: number = Date.now();

  if (typeof eventsOrAccount === 'string') {
    if (Array.isArray(eventsOrNow)) {
      events = eventsOrNow;
    }
    if (typeof maybeNow === 'number') {
      now = maybeNow;
    }
  } else if (Array.isArray(eventsOrAccount)) {
    events = eventsOrAccount;
    if (typeof eventsOrNow === 'number') {
      now = eventsOrNow;
    }
  }

  const MS_48_HOURS = 48 * 60 * 60 * 1000;

  let totalPlays = 0;
  let totalCompletions = 0;
  let totalReplays = 0;
  let totalSkips = 0;

  // Shorts metrics
  let shortsPlays = 0;
  let shortsCompletions = 0;
  let shortsReplays = 0;
  let shortsSwipes = 0;

  // Long-form metrics
  let lfPlays = 0;
  let lfCompletions = 0;
  let lfAbandoned = 0;
  const lfDwells: number[] = [];
  const allWatchPcts: number[] = [];

  const creatorMap = new Map<string, CreatorEngagement>();
  const categoryScores: Record<string, { weight: number; count: number }> = {};
  const topicScores: Record<string, number> = {};

  const recentCategories: Record<string, number> = {};
  const historicalCategories: Record<string, number> = {};

  for (const e of events) {
    if (!e) continue;
    const eventType = typeof e.eventType === 'string' ? e.eventType : '';
    const isShort = e.contentType === 'SHORT' || eventType.startsWith('SHORTS_');
    const decay = computeExponentialDecay(e.timestamp, 7, now);
    const isRecent = now - e.timestamp <= MS_48_HOURS;

    // Track creators
    if (e.channelId) {
      let cr = creatorMap.get(e.channelId);
      if (!cr) {
        cr = {
          channelId: e.channelId,
          channelTitle: e.channelTitle,
          engagementScore: 0,
          totalPlays: 0,
          completedCount: 0,
          abandonedCount: 0,
          watchTimeSeconds: 0,
        };
        creatorMap.set(e.channelId, cr);
      }
      if (e.watchedDuration) {
        cr.watchTimeSeconds += e.watchedDuration;
      }
    }

    // Track Categories & Drift
    if (e.category && e.category !== 'All') {
      const cat = e.category;
      if (!categoryScores[cat]) categoryScores[cat] = { weight: 0, count: 0 };
      categoryScores[cat].count += 1;

      if (isRecent) {
        recentCategories[cat] = (recentCategories[cat] || 0) + 1;
      } else {
        historicalCategories[cat] = (historicalCategories[cat] || 0) + 1;
      }
    }

    // Track Search Topics
    if (e.eventType === 'SEARCH_PERFORMED' && e.metadata?.query) {
      const q = String(e.metadata.query).trim().toLowerCase();
      if (q.length > 2) {
        topicScores[q] = (topicScores[q] || 0) + 2.0 * decay;
        const inferred = inferCategoryFromText(q);
        if (inferred && inferred !== 'All') {
          if (!categoryScores[inferred]) categoryScores[inferred] = { weight: 0, count: 0 };
          categoryScores[inferred].weight += 1.5 * decay;
        }
      }
    }

    // Event-specific metrics
    switch (e.eventType) {
      case 'VIDEO_PLAY': {
        totalPlays += 1;
        if (isShort) shortsPlays += 1;
        else lfPlays += 1;
        if (e.channelId) {
          const cr = creatorMap.get(e.channelId)!;
          cr.totalPlays += 1;
          cr.engagementScore += 1.0 * decay;
        }
        break;
      }
      case 'VIDEO_PROGRESS': {
        if (typeof e.playbackPercentage === 'number') {
          allWatchPcts.push(e.playbackPercentage);
        }
        if (!isShort && typeof e.watchedDuration === 'number' && e.watchedDuration > 0) {
          lfDwells.push(e.watchedDuration);
        }
        break;
      }
      case 'VIDEO_COMPLETED':
      case 'SHORTS_COMPLETED': {
        totalCompletions += 1;
        if (isShort) shortsCompletions += 1;
        else lfCompletions += 1;

        if (e.channelId) {
          const cr = creatorMap.get(e.channelId)!;
          cr.completedCount += 1;
          cr.engagementScore += 3.5 * decay;
        }
        if (e.category && e.category !== 'All') {
          categoryScores[e.category].weight += 3.0 * decay;
        }
        break;
      }
      case 'VIDEO_ABANDONED':
      case 'SHORTS_SWIPE_AWAY': {
        totalSkips += 1;
        if (isShort) shortsSwipes += 1;
        else lfAbandoned += 1;

        if (e.channelId) {
          const cr = creatorMap.get(e.channelId)!;
          cr.abandonedCount += 1;
          cr.engagementScore = Math.max(0, cr.engagementScore - 1.5 * decay);
        }
        if (e.category && e.category !== 'All') {
          categoryScores[e.category].weight = Math.max(0, categoryScores[e.category].weight - 1.0 * decay);
        }
        break;
      }
      case 'VIDEO_REPLAYED':
      case 'SHORTS_REPLAYED': {
        totalReplays += 1;
        if (isShort) shortsReplays += 1;

        if (e.channelId) {
          const cr = creatorMap.get(e.channelId)!;
          cr.engagementScore += 4.5 * decay;
        }
        if (e.category && e.category !== 'All') {
          categoryScores[e.category].weight += 3.5 * decay;
        }
        break;
      }
      case 'VIDEO_LIKED': {
        if (e.channelId) {
          const cr = creatorMap.get(e.channelId)!;
          cr.engagementScore += 2.5 * decay;
        }
        break;
      }
      case 'VIDEO_DISLIKED': {
        if (e.channelId) {
          const cr = creatorMap.get(e.channelId)!;
          cr.engagementScore = Math.max(0, cr.engagementScore - 3.5 * decay);
        }
        break;
      }
      default:
        break;
    }
  }

  // Calculate overall metrics
  const avgWatchPct =
    allWatchPcts.length > 0
      ? Math.round(allWatchPcts.reduce((a, b) => a + b, 0) / allWatchPcts.length)
      : totalCompletions > 0
      ? 88
      : totalPlays > 0
      ? 35
      : 0;

  const totalActions = totalPlays > 0 ? totalPlays : totalCompletions + totalSkips;
  const overallCompRate = totalActions > 0 ? Math.round((totalCompletions / totalActions) * 100) : 0;
  const overallReplayRate = totalPlays > 0 ? Math.round((totalReplays / totalPlays) * 100) : 0;
  const overallSkipRate = totalActions > 0 ? Math.round((totalSkips / totalActions) * 100) : 0;

  // Shorts summary
  const shortsCompRate = shortsPlays > 0 ? Math.round((shortsCompletions / shortsPlays) * 100) : 0;
  const shortsReplayRate = shortsPlays > 0 ? Math.round((shortsReplays / shortsPlays) * 100) : 0;
  const shortsSwipeRate = shortsPlays > 0 ? Math.round((shortsSwipes / shortsPlays) * 100) : 0;

  // Long-form summary
  const lfCompRate = lfPlays > 0 ? Math.round((lfCompletions / lfPlays) * 100) : 0;
  const lfAbandonRate = lfPlays > 0 ? Math.round((lfAbandoned / lfPlays) * 100) : 0;
  const avgLfDwell =
    lfDwells.length > 0
      ? Math.round(lfDwells.reduce((a, b) => a + b, 0) / lfDwells.length)
      : 0;

  // Sorted Creators & Categories
  const topCreators = Array.from(creatorMap.values())
    .sort((a, b) => b.engagementScore - a.engagementScore)
    .slice(0, 10);

  const topCategories = Object.entries(categoryScores)
    .map(([cat, val]) => ({ category: cat as Category, weight: Math.round(val.weight * 10) / 10, eventCount: val.count }))
    .sort((a, b) => b.weight - a.weight);

  // Analyze Drift: Categories active recently but low historically
  const risingTopics: string[] = [];
  const coolingTopics: string[] = [];

  for (const [cat, count] of Object.entries(recentCategories)) {
    const hist = historicalCategories[cat] || 0;
    if (count >= 1 && (hist === 0 || count >= hist * 2)) {
      risingTopics.push(cat);
    }
  }

  for (const [cat, count] of Object.entries(historicalCategories)) {
    const rec = recentCategories[cat] || 0;
    if (count >= 1 && rec === 0) {
      coolingTopics.push(cat);
    }
  }

  return {
    totalEvents: events.length,
    averageWatchPercentage: avgWatchPct,
    overallCompletionRate: overallCompRate,
    overallReplayRate: overallReplayRate,
    overallSkipRate: overallSkipRate,
    topCreators,
    topCategories,
    topicAffinities: topicScores,
    shorts: {
      totalPlays: shortsPlays,
      completions: shortsCompletions,
      completionRate: shortsCompRate,
      replays: shortsReplays,
      replayRate: shortsReplayRate,
      swipesAway: shortsSwipes,
      swipeAwayRate: shortsSwipeRate,
    },
    longForm: {
      totalPlays: lfPlays,
      completions: lfCompletions,
      completionRate: lfCompRate,
      abandoned: lfAbandoned,
      abandonRate: lfAbandonRate,
      averageDwellSeconds: avgLfDwell,
    },
    drift: {
      recentCategories,
      historicalCategories,
      risingTopics,
      coolingTopics,
    },
    interestDrift: {
      recentCategories,
      historicalCategories,
      risingTopics,
      coolingTopics,
    },
    lastCalculated: now,
  };
}
