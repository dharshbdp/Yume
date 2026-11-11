import { ScoredVideo, UserInterestProfile } from './types';
import { Video } from '../types';
import { inferCategoryFromText } from './interestProfiler';
import { computeCandidateSimilarity } from './contentSimilarity';

export function scoreVideo(video: Video, profile: UserInterestProfile): ScoredVideo {
  const reasons: string[] = [];

  // 1. Strict Exclusions
  if (profile.notInterestedVideoIds.has(video.id)) {
    return {
      video,
      score: -Infinity,
      isSubscribed: false,
      subscriptionBoost: 0,
      channelAffinityBoost: 0,
      categoryAffinityBoost: 0,
      sessionBoost: 0,
      reasons: ['Marked as not interested'],
    };
  }
  if (video.channelId && profile.hiddenChannelIds.has(video.channelId)) {
    return {
      video,
      score: -Infinity,
      isSubscribed: false,
      subscriptionBoost: 0,
      channelAffinityBoost: 0,
      categoryAffinityBoost: 0,
      sessionBoost: 0,
      reasons: ['Channel hidden by user'],
    };
  }

  let score = 50; // Neutral baseline

  // 2. Strict Exact Subscription Match
  // Exclusively verified against profile.subscribedChannelIds.
  // Never inferred from channel names, titles, categories, history, or catalog membership.
  const isSubscribed = Boolean(
    video.channelId &&
    profile.subscribedChannelIds &&
    profile.subscribedChannelIds.has(video.channelId)
  );

  let subscriptionBoost = 0;
  if (isSubscribed) {
    subscriptionBoost = 35;
    score += subscriptionBoost;
    reasons.push('From your subscriptions');
  }

  // 3. Creator Affinity (from user viewing/saving interactions ONLY, NOT subscriptions)
  let channelAffinityBoost = 0;
  if (video.channelId && profile.channelAffinity[video.channelId]) {
    const aff = profile.channelAffinity[video.channelId];
    channelAffinityBoost = Math.min(30, Math.round(aff * 6));
    score += channelAffinityBoost;
    reasons.push(`Frequent creator (${video.channelTitle || 'Saved/Watched'})`);
  }

  // 4. Category & Topic Alignment (Topic affinity NEVER implies subscription)
  let categoryAffinityBoost = 0;
  const detectedCategory = inferCategoryFromText(`${video.title} ${video.description || ''}`);
  if (detectedCategory && profile.categoryWeights[detectedCategory]) {
    const weight = profile.categoryWeights[detectedCategory];
    if (weight > 1.2) {
      categoryAffinityBoost = Math.min(30, Math.round((weight - 1.0) * 12));
      score += categoryAffinityBoost;
      reasons.push(`High affinity for ${detectedCategory}`);
    }
  }

  // 5. Boosted Keywords from "More like this" feedback
  if (profile.boostedKeywords.size > 0) {
    const lowerTitle = video.title.toLowerCase();
    for (const kw of profile.boostedKeywords) {
      if (lowerTitle.includes(kw)) {
        score += 25;
        reasons.push(`Matched topic "${kw}" from your feedback`);
        break;
      }
    }
  }

  // 5b. Content Vector Similarity (TF-IDF / Term Frequency)
  let contentSimilarityBoost = 0;
  if (profile.referenceVideos && profile.referenceVideos.length > 0) {
    const sim = computeCandidateSimilarity(video, profile.referenceVideos);
    if (sim.similarity >= 0.25) {
      contentSimilarityBoost = Math.min(20, Math.round(sim.similarity * 25));
      score += contentSimilarityBoost;
      const termsPreview = sim.matchedTokens.slice(0, 3).join(', ');
      reasons.push(`Topically aligned with your library (${termsPreview})`);
    }
  }

  // 6. Session Intelligence & Short-Term Adaptation
  let sessionBoost = 0;
  if (video.channelId && profile.shortTermChannelAffinity?.[video.channelId]) {
    const shortTermAff = profile.shortTermChannelAffinity[video.channelId];
    if (shortTermAff > 0) {
      sessionBoost += Math.min(15, Math.round(shortTermAff * 3));
      reasons.push('Active in current session');
    }
  }
  if (video.id && profile.replayedVideoIds?.has(video.id)) {
    sessionBoost += 12;
    reasons.push('Previously replayed');
  }
  if (sessionBoost > 0) {
    score += sessionBoost;
  }

  // 7. Negative Engagement Penalties with 7-Day Exponential Half-Life Damping
  if (video.id && profile.abandonedVideoIds?.has(video.id)) {
    const ageMs = Date.now() - (profile.abandonedTimestamps?.[video.id] || Date.now());
    const days = Math.max(0, ageMs / (1000 * 60 * 60 * 24));
    const decay = Math.pow(0.5, days / 7);
    const penalty = Math.max(5, Math.round(25 * decay));
    score -= penalty;
    reasons.push('Skipped or abandoned earlier');
  }

  // 8. Recency & Evergreen Preservation Balance
  let evergreenBoost = 0;
  if (video.publishedAt) {
    try {
      const pubTime = new Date(video.publishedAt).getTime();
      const ageHours = (Date.now() - pubTime) / (1000 * 60 * 60);
      if (ageHours < 48) {
        score += 18;
        reasons.push('Recently published (under 48h)');
      } else if (ageHours < 24 * 7) {
        score += 12;
        reasons.push('Published this week');
      } else if (ageHours < 24 * 30) {
        score += 6;
      } else if (ageHours >= 24 * 30) {
        // Evergreen Preservation: Prevent recency bias from starving timeless cultural/scientific essays
        const isEvergreenGenre = ['Philosophy', 'Documentary', 'Architecture', 'Design', 'Cinema'].includes(detectedCategory || '');
        if (isEvergreenGenre) {
          evergreenBoost = 10;
          score += evergreenBoost;
          reasons.push('Timeless essay (evergreen)');
        }
      }
    } catch {
      // Ignore date parsing failure
    }
  }

  // 9. Already Watched Penalty (downweight to encourage discovery of new gems)
  if (profile.watchedVideoIds.has(video.id)) {
    score -= 40;
    reasons.push('Previously watched');
  }

  // 10. Small deterministic hash jitter for tie-breaking
  let hash = 0;
  for (let i = 0; i < video.id.length; i++) {
    hash = (hash << 5) - hash + video.id.charCodeAt(i);
    hash |= 0;
  }
  const jitter = (Math.abs(hash) % 100) / 50; // 0.0 to 2.0
  score += jitter;

  return {
    video,
    score: Math.round(score * 10) / 10,
    isSubscribed,
    subscriptionBoost,
    channelAffinityBoost,
    categoryAffinityBoost,
    sessionBoost,
    contentSimilarityBoost,
    evergreenBoost,
    reasons,
  };
}

export function rankVideos(videos: Video[], profile: UserInterestProfile): ScoredVideo[] {
  return videos
    .map((v) => scoreVideo(v, profile))
    .filter((sv) => sv.score > -Infinity)
    .sort((a, b) => b.score - a.score);
}
