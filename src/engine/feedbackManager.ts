import { RecommendationFeedback, FeedbackAction } from './types';
import { Video } from '../types';

const FEEDBACK_STORAGE_PREFIX = 'yume_rec_feedback_';

export function getFeedbackStorageKey(accountId?: string | null): string {
  const sanitized = (accountId && accountId.trim()) ? accountId.trim() : 'guest';
  return `${FEEDBACK_STORAGE_PREFIX}${sanitized}`;
}

export function loadFeedback(accountId?: string | null): RecommendationFeedback {
  try {
    const key = getFeedbackStorageKey(accountId);
    const raw = localStorage.getItem(key);
    if (!raw) {
      return {
        notInterestedVideos: [],
        hiddenChannels: [],
        boostedKeywords: [],
        moreLikeThisVideos: [],
      };
    }
    const parsed = JSON.parse(raw);
    return {
      notInterestedVideos: Array.isArray(parsed.notInterestedVideos) ? parsed.notInterestedVideos : [],
      hiddenChannels: Array.isArray(parsed.hiddenChannels) ? parsed.hiddenChannels : [],
      boostedKeywords: Array.isArray(parsed.boostedKeywords) ? parsed.boostedKeywords : [],
      moreLikeThisVideos: Array.isArray(parsed.moreLikeThisVideos) ? parsed.moreLikeThisVideos : [],
    };
  } catch (err) {
    console.warn('[FeedbackManager] Failed to load feedback, using empty default:', err);
    return {
      notInterestedVideos: [],
      hiddenChannels: [],
      boostedKeywords: [],
      moreLikeThisVideos: [],
    };
  }
}

export function saveFeedback(accountId: string | null | undefined, feedback: RecommendationFeedback): void {
  try {
    const key = getFeedbackStorageKey(accountId);
    localStorage.setItem(key, JSON.stringify(feedback));
  } catch (err) {
    console.warn('[FeedbackManager] Failed to save feedback:', err);
  }
}

export function recordFeedback(
  accountId: string | null | undefined,
  action: FeedbackAction,
  video: Video
): RecommendationFeedback {
  const current = loadFeedback(accountId);

  switch (action) {
    case 'not_interested': {
      if (!current.notInterestedVideos.includes(video.id)) {
        current.notInterestedVideos.push(video.id);
      }
      break;
    }
    case 'hide_channel': {
      if (video.channelId && !current.hiddenChannels.includes(video.channelId)) {
        current.hiddenChannels.push(video.channelId);
      }
      break;
    }
    case 'more_like_this': {
      if (!current.moreLikeThisVideos.includes(video.id)) {
        current.moreLikeThisVideos.push(video.id);
      }
      // Extract keywords from title and channel for boosting
      const words = video.title
        .toLowerCase()
        .replace(/[^\w\s]/g, '')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !COMMON_STOP_WORDS.has(w));
      
      for (const w of words.slice(0, 3)) {
        if (!current.boostedKeywords.includes(w)) {
          current.boostedKeywords.push(w);
        }
      }
      break;
    }
  }

  saveFeedback(accountId, current);
  return current;
}

export function clearFeedback(accountId?: string | null): void {
  try {
    const key = getFeedbackStorageKey(accountId);
    localStorage.removeItem(key);
  } catch (err) {
    console.warn('[FeedbackManager] Failed to clear feedback:', err);
  }
}

export function isVideoExcluded(video: Video, feedback: RecommendationFeedback): boolean {
  if (feedback.notInterestedVideos.includes(video.id)) return true;
  if (video.channelId && feedback.hiddenChannels.includes(video.channelId)) return true;
  return false;
}

const COMMON_STOP_WORDS = new Set([
  'with', 'from', 'this', 'that', 'about', 'your', 'video', 'watch', 'official',
  'video', 'trailer', 'episode', 'series', 'full', 'part', 'music', 'soundtrack',
  'best', 'good', 'great', 'more', 'what', 'when', 'where', 'which', 'their', 'there'
]);

