import { ScoredVideo, UserInterestProfile } from './types';
import { Video } from '../types';
import { inferCategoryFromText } from './interestProfiler';

export function scoreVideo(video: Video, profile: UserInterestProfile): ScoredVideo {
  const reasons: string[] = [];

  // 1. Strict Exclusions
  if (profile.notInterestedVideoIds.has(video.id)) {
    return { video, score: -Infinity, reasons: ['Marked as not interested'] };
  }
  if (video.channelId && profile.hiddenChannelIds.has(video.channelId)) {
    return { video, score: -Infinity, reasons: ['Channel hidden by user'] };
  }

  let score = 50; // Neutral baseline

  // 2. Subscribed Channel Boost
  if (video.channelId && profile.subscribedChannelIds.has(video.channelId)) {
    score += 35;
    reasons.push('From your subscriptions');
  } else if (video.channelId && profile.channelAffinity[video.channelId]) {
    const aff = profile.channelAffinity[video.channelId];
    const affBoost = Math.min(30, Math.round(aff * 6));
    score += affBoost;
    reasons.push(`Frequent creator (${video.channelTitle})`);
  }

  // 3. Category & Topic Alignment
  const detectedCategory = inferCategoryFromText(`${video.title} ${video.description || ''}`);
  if (detectedCategory && profile.categoryWeights[detectedCategory]) {
    const weight = profile.categoryWeights[detectedCategory];
    if (weight > 1.2) {
      const catBoost = Math.min(30, Math.round((weight - 1.0) * 12));
      score += catBoost;
      reasons.push(`High affinity for ${detectedCategory}`);
    }
  }

  // 4. Boosted Keywords from "More like this" feedback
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

  // 5. Recency Boost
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
      }
    } catch {
      // Ignore date parsing failure
    }
  }

  // 6. Already Watched Penalty (downweight to encourage discovery of new gems)
  if (profile.watchedVideoIds.has(video.id)) {
    score -= 40;
    reasons.push('Previously watched');
  }

  // 7. Small deterministic hash jitter for tie-breaking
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
    reasons,
  };
}

export function rankVideos(videos: Video[], profile: UserInterestProfile): ScoredVideo[] {
  return videos
    .map((v) => scoreVideo(v, profile))
    .filter((sv) => sv.score > -Infinity)
    .sort((a, b) => b.score - a.score);
}

