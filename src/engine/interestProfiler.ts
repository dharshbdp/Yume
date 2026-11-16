import { UserInterestProfile, RecommendationFeedback } from './types';
import { Video, WatchHistoryItem, Category } from '../types';
import {
  TelemetryEvent,
  loadTelemetryEvents,
  computeTelemetryAffinities,
  BehaviouralEvent,
  loadBehaviouralEvents,
  analyzeSession,
} from './telemetry';

export const CATEGORY_KEYWORDS: Record<Category, string[]> = {
  All: [],
  Design: ['design', 'typography', 'branding', 'minimalism', 'ui', 'ux', 'graphic', 'aesthetic', 'layout', 'bauhaus'],
  Cinema: ['cinema', 'film', 'movie', 'cinematography', 'director', 'scene', 'analysis', 'screenplay', 'actor', 'hollywood', 'shot'],
  Architecture: ['architecture', 'building', 'structure', 'interior', 'architect', 'concrete', 'brutalism', 'urban', 'modernist', 'facade'],
  Technology: ['technology', 'software', 'hardware', 'code', 'ai', 'computer', 'apple', 'linux', 'engineering', 'future', 'developer'],
  Music: ['music', 'synth', 'ambient', 'piano', 'soundtrack', 'lofi', 'composer', 'audio', 'sound design', 'acoustic'],
  Documentary: ['documentary', 'essay', 'nature', 'wildlife', 'expedition', 'history', 'investigation', 'human', 'planet', 'culture'],
  Philosophy: ['philosophy', 'stoicism', 'nietzsche', 'existentialism', 'ethics', 'mind', 'thought', 'logic', 'meaning', 'wisdom'],
  Photography: ['photography', 'camera', 'lens', '35mm', 'composition', 'exposure', 'portrait', 'film photography', 'leica', 'lighting'],
};

export function inferCategoryFromText(text: string): Category | null {
  const normalized = ` ${text.toLowerCase()} `;
  let bestCategory: Category | null = null;
  let maxMatches = 0;

  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (cat === 'All') continue;
    let matches = 0;
    for (const kw of keywords) {
      // For short abbreviations (<= 3 chars, e.g. 'ai', 'ui', 'ux'), enforce word boundaries
      if (kw.length <= 3) {
        const regex = new RegExp(`\\b${kw}\\b`, 'i');
        if (regex.test(text)) {
          matches += 1;
        }
      } else if (normalized.includes(kw)) {
        matches += 1;
      }
    }
    if (matches > maxMatches) {
      maxMatches = matches;
      bestCategory = cat as Category;
    }
  }

  return bestCategory;
}

export function buildUserProfile(params: {
  accountId?: string | null;
  history: WatchHistoryItem[];
  savedVideos: Video[];
  subscribedChannelIds?: string[];
  subscribedUploads?: Video[];
  feedback: RecommendationFeedback;
  telemetryEvents?: TelemetryEvent[];
  behaviouralEvents?: BehaviouralEvent[];
}): UserInterestProfile {
  const {
    accountId = 'guest',
    history = [],
    savedVideos = [],
    subscribedChannelIds = [],
    subscribedUploads = [],
    feedback,
    telemetryEvents,
    behaviouralEvents,
  } = params;

  const categoryScores: Record<string, number> = {
    Design: 1.0,
    Cinema: 1.0,
    Architecture: 1.0,
    Technology: 1.0,
    Music: 1.0,
    Documentary: 1.0,
    Philosophy: 1.0,
    Photography: 1.0,
  };

  const channelAffinity: Record<string, number> = {};
  const watchedVideoIds = new Set<string>();
  const savedVideoIds = new Set<string>();
  const subscribedSet = new Set<string>(subscribedChannelIds);

  console.log('[Interest Profiler Diagnostics]', {
    totalSubscriptionsReceived: subscribedChannelIds.length,
  });

  // 1. Subscription Channel Set & Topic Alignment
  // Subscriptions are strictly isolated in subscribedSet for exact channel ID matching.
  // We also extract latent topic and genre interest from subscribed uploads to warm the profile.
  if (subscribedUploads && subscribedUploads.length > 0) {
    for (const vid of subscribedUploads.slice(0, 30)) {
      const detected = inferCategoryFromText(`${vid.title} ${vid.description || ''}`);
      if (detected && detected !== 'All') {
        categoryScores[detected] = (categoryScores[detected] || 1.0) + 0.8;
      }
    }
  }

  // 2. Analyze Saved / Bookmarked Videos (+2.0 per video)
  for (const video of savedVideos) {
    savedVideoIds.add(video.id);
    if (video.channelId) {
      channelAffinity[video.channelId] = (channelAffinity[video.channelId] || 0) + 2.0;
    }
    const detected = inferCategoryFromText(`${video.title} ${video.description || ''}`);
    if (detected && detected !== 'All') {
      categoryScores[detected] = (categoryScores[detected] || 1.0) + 1.5;
    }
  }

  // 3. Analyze Watch History (Recent items have higher decay factor)
  const now = Date.now();
  history.forEach((item, index) => {
    watchedVideoIds.add(item.id);
    if (item.channelId) {
      // Recency weight: top 5 recent watch events get 1.5 multiplier
      const recencyMultiplier = index < 5 ? 1.5 : index < 15 ? 1.0 : 0.6;
      channelAffinity[item.channelId] = (channelAffinity[item.channelId] || 0) + (1.0 * recencyMultiplier);
    }

    const detected = inferCategoryFromText(`${item.title} ${item.description || ''}`);
    if (detected && detected !== 'All') {
      const recencyWeight = Math.max(0.3, 1.0 - ((now - item.watchedAt) / (1000 * 60 * 60 * 24 * 30))); // 30-day decay
      categoryScores[detected] = (categoryScores[detected] || 1.0) + (1.2 * recencyWeight);
    }
  });

  // 4. Incorporate user feedback boosts
  for (const kw of feedback.boostedKeywords) {
    const detected = inferCategoryFromText(kw);
    if (detected && detected !== 'All') {
      categoryScores[detected] = (categoryScores[detected] || 1.0) + 2.0;
    }
  }

  // 5. Incorporate behavioural learning telemetry & session intelligence
  const effectiveBehavioural = behaviouralEvents ?? loadBehaviouralEvents(accountId);
  const effectiveTelemetry = telemetryEvents ?? (effectiveBehavioural.length > 0 ? [] : loadTelemetryEvents(accountId));
  const combinedEvents: (TelemetryEvent | BehaviouralEvent)[] = [
    ...effectiveBehavioural,
    ...effectiveTelemetry,
  ];

  let completedVideoIds = new Set<string>();
  let abandonedVideoIds = new Set<string>();
  let replayedVideoIds = new Set<string>();
  const abandonedTimestamps: Record<string, number> = {};

  if (combinedEvents.length > 0) {
    const telemetryAffinities = computeTelemetryAffinities(combinedEvents, now);
    completedVideoIds = telemetryAffinities.completedVideoIds;
    abandonedVideoIds = telemetryAffinities.skippedVideoIds;
    replayedVideoIds = telemetryAffinities.replayedVideoIds;

    for (const ev of combinedEvents) {
      if ((ev.eventType === 'skip' || ev.eventType === 'VIDEO_ABANDONED') && ev.videoId) {
        abandonedTimestamps[ev.videoId] = Math.max(abandonedTimestamps[ev.videoId] || 0, ev.timestamp || now);
      }
    }

    for (const [chId, adj] of Object.entries(telemetryAffinities.channelAdjustments)) {
      channelAffinity[chId] = Math.max(0, (channelAffinity[chId] || 0) + adj);
    }
    for (const [cat, adj] of Object.entries(telemetryAffinities.categoryAdjustments)) {
      categoryScores[cat] = Math.max(0.2, (categoryScores[cat] || 1.0) + adj);
    }
  }

  // Reference videos for content vector similarity
  const referenceVideos: Video[] = [
    ...savedVideos.slice(0, 10),
    ...history.slice(0, 10),
  ].filter(Boolean);

  // Session intelligence analysis for current session
  const sessionSummary = analyzeSession(effectiveBehavioural);

  return {
    accountId: accountId || 'guest',
    categoryWeights: categoryScores,
    channelAffinity,
    watchedVideoIds,
    savedVideoIds,
    subscribedChannelIds: subscribedSet,
    notInterestedVideoIds: new Set(feedback.notInterestedVideos),
    hiddenChannelIds: new Set(feedback.hiddenChannels),
    boostedKeywords: new Set(feedback.boostedKeywords),
    abandonedVideoIds,
    replayedVideoIds,
    completedVideoIds,
    shortTermChannelAffinity: sessionSummary.shortTermChannelAffinities,
    shortTermCategoryAffinity: sessionSummary.shortTermCategoryAffinities,
    sessionSummary,
    referenceVideos,
    abandonedTimestamps,
    lastUpdated: Date.now(),
  };
}
