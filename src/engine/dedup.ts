import { Video } from '../types';

export interface DeduplicationOptions {
  maxPerChannel?: number;
  seenIds?: Set<string>;
}

/**
 * Filter and deduplicate a list of videos against already seen video IDs,
 * while enforcing creator diversity (max videos per channel in a single shelf).
 */
export function filterAndDeduplicate(
  candidates: Video[],
  options: DeduplicationOptions = {}
): { videos: Video[]; updatedSeenIds: Set<string> } {
  const { maxPerChannel = 2, seenIds = new Set<string>() } = options;
  const channelCount: Record<string, number> = {};
  const result: Video[] = [];

  for (const video of candidates) {
    if (!video || !video.id) continue;

    // 1. Skip if already shown in this or any previous section
    if (seenIds.has(video.id)) {
      continue;
    }

    // 2. Enforce channel diversity
    const chId = video.channelId || video.channelTitle || 'unknown_channel';
    const currentChCount = channelCount[chId] || 0;
    if (currentChCount >= maxPerChannel) {
      continue;
    }

    // Accept video
    seenIds.add(video.id);
    channelCount[chId] = currentChCount + 1;
    result.push(video);
  }

  return {
    videos: result,
    updatedSeenIds: seenIds,
  };
}

/**
 * Convenience helper to deduplicate an array of videos among themselves.
 */
export function deduplicateVideos(videos: Video[]): Video[] {
  const seen = new Set<string>();
  const out: Video[] = [];
  for (const v of videos) {
    if (!seen.has(v.id)) {
      seen.add(v.id);
      out.push(v);
    }
  }
  return out;
}

