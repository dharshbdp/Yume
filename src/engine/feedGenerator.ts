import { Video, WatchHistoryItem, Category } from '../types';
import { RecommendationSections, UserInterestProfile, VideoProvenance } from './types';
import { filterAndDeduplicate } from './dedup';
import { rankVideos } from './scorer';
import {
  gatherCategoryPools,
  fetchSubscribedUploads,
  fetchDiscoverNewCandidates,
  fetchCategoryCandidates,
} from './discoveryEngine';

export interface GenerateFeedParams {
  profile: UserInterestProfile;
  history: WatchHistoryItem[];
  savedVideos: Video[];
  isAuthenticated: boolean;
  forceRefresh?: boolean;
}

// Strict content filter for the regular Home feed:
// Disallows Shorts, Live streams, upcoming premieres, channels, and playlists
export function isEligibleLongForm(v: Video): boolean {
  if (
    v.contentKind === 'short' ||
    v.contentKind === 'live' ||
    v.contentKind === 'upcoming' ||
    v.contentKind === 'playlist' ||
    v.contentKind === 'channel'
  ) {
    return false;
  }
  if (v.title && v.title.toLowerCase().includes('#shorts')) {
    return false;
  }
  if (typeof v.durationSeconds === 'number' && v.durationSeconds > 0 && v.durationSeconds <= 60) {
    return false;
  }
  return true;
}

export async function generateRecommendationFeed(
  params: GenerateFeedParams
): Promise<RecommendationSections> {
  const { profile, history, isAuthenticated, forceRefresh = false } = params;

  // Running set to guarantee zero cross-shelf duplicate videos
  const seenIds = new Set<string>();

  // 1. SECTION 4: Continue Watching (in-progress items)
  // We process this first so in-progress videos aren't duplicated in other shelves
  const inProgressItems = history
    .filter(isEligibleLongForm)
    .filter((item) => typeof item.progress === 'number' && item.progress > 5)
    .filter((item) => !profile.notInterestedVideoIds.has(item.id))
    .filter((item) => !item.channelId || !profile.hiddenChannelIds.has(item.channelId))
    .slice(0, 8);

  for (const item of inProgressItems) {
    seenIds.add(item.id);
  }

  // 2. Fetch subscription uploads & category pools in parallel
  // Identify top 3 user categories by weight
  const sortedCategories = (Object.keys(profile.categoryWeights) as Category[])
    .filter((c) => c !== 'All')
    .sort((a, b) => (profile.categoryWeights[b] || 1) - (profile.categoryWeights[a] || 1));

  const topCategories = sortedCategories.slice(0, 3);
  const primaryCategory = topCategories[0] || 'Design';

  const [subscribedUploads, categoryPools, discoverPool, generalAllPool] = await Promise.all([
    fetchSubscribedUploads(isAuthenticated),
    gatherCategoryPools(topCategories, forceRefresh),
    fetchDiscoverNewCandidates(topCategories),
    fetchCategoryCandidates('All', forceRefresh),
  ]);

  // 3. SECTION 1: For You (Personalized Top Affinity)
  // Candidate pool: verified subscribed uploads (filtered strictly by exact channel ID in profile.subscribedChannelIds)
  // + user top category pools + general catalog
  const verifiedSubscribedUploads = subscribedUploads
    .filter(isEligibleLongForm)
    .filter((v) => v.channelId && profile.subscribedChannelIds.has(v.channelId));

  const forYouCandidates: Video[] = [...verifiedSubscribedUploads];
  for (const list of Object.values(categoryPools)) {
    forYouCandidates.push(...list.filter(isEligibleLongForm));
  }
  forYouCandidates.push(...generalAllPool.filter(isEligibleLongForm));

  // Score candidate pool based on multi-factor interest profile
  // Only exact subscribedChannelIds matches receive the +35 subscription boost
  const scoredForYou = rankVideos(forYouCandidates, profile);

  // Filter and deduplicate with creator diversity limit (max 2 per creator)
  const { videos: forYouVideos } = filterAndDeduplicate(
    scoredForYou.map((s) => s.video),
    {
      maxPerChannel: 2,
      seenIds,
    }
  );

  // 4. SECTION 2: From Your Subscriptions
  // Allocate remaining uploads from strictly verified subscribed creators
  let fromSubscriptionsVideos: Video[] = [];
  if (verifiedSubscribedUploads.length > 0) {
    const { videos } = filterAndDeduplicate(verifiedSubscribedUploads, {
      maxPerChannel: 2,
      seenIds,
    });
    fromSubscriptionsVideos = videos.slice(0, 8);
  }
  
  // NEVER fall back to mock or spotlight candidates for authenticated accounts in From Your Subscriptions.
  // Only guest mode may display an editorial "Creator Spotlight".
  if (fromSubscriptionsVideos.length === 0 && !isAuthenticated) {
    const spotlightCandidates = (categoryPools[primaryCategory] || generalAllPool || [])
      .filter(isEligibleLongForm)
      .filter((v) => !profile.notInterestedVideoIds.has(v.id))
      .filter((v) => !v.channelId || !profile.hiddenChannelIds.has(v.channelId));

    const { videos } = filterAndDeduplicate(spotlightCandidates, {
      maxPerChannel: 1,
      seenIds,
    });
    fromSubscriptionsVideos = videos.slice(0, 6);
  }

  // 5. SECTION 3: Discover Something New (Independent & unexpected gems)
  // Prioritize novel categories outside top user categories, max 1 per channel
  const discoverCandidates = discoverPool
    .filter(isEligibleLongForm)
    .filter(
      (v) =>
        !profile.notInterestedVideoIds.has(v.id) &&
        (!v.channelId || !profile.hiddenChannelIds.has(v.channelId))
    );

  const { videos: discoverNewVideos } = filterAndDeduplicate(discoverCandidates, {
    maxPerChannel: 1, // Strict 1 per creator for maximum perspective diversity
    seenIds,
  });

  // 6. SECTION 5: Explore Topics
  // Create 2 curated topic shelves from distinct categories
  const exploreShelves: { category: Category; videos: Video[] }[] = [];
  const topicChoices: Category[] = [
    topCategories[1] || 'Cinema',
    topCategories[2] || 'Architecture',
  ];

  for (const cat of topicChoices) {
    const catCandidates = categoryPools[cat] || (await fetchCategoryCandidates(cat, forceRefresh));
    const validCandidates = catCandidates
      .filter(isEligibleLongForm)
      .filter(
        (v) =>
          !profile.notInterestedVideoIds.has(v.id) &&
          (!v.channelId || !profile.hiddenChannelIds.has(v.channelId))
      );

    const { videos: shelfVideos } = filterAndDeduplicate(validCandidates, {
      maxPerChannel: 2,
      seenIds,
    });

    if (shelfVideos.length > 0) {
      exploreShelves.push({
        category: cat,
        videos: shelfVideos.slice(0, 6),
      });
    }
  }

  // Provenance Map to trace exact score and reasons for any recommended video
  const provenanceMap: Record<string, VideoProvenance> = {};

  for (const s of scoredForYou) {
    provenanceMap[s.video.id] = {
      score: s.score,
      channelId: s.video.channelId,
      isSubscribed: s.isSubscribed,
      subscriptionBoost: s.subscriptionBoost,
      channelAffinityBoost: s.channelAffinityBoost,
      categoryAffinityBoost: s.categoryAffinityBoost,
      reasons: s.reasons.length > 0 ? s.reasons : ['Editorial baseline affinity'],
    };
  }

  for (const v of fromSubscriptionsVideos) {
    if (!provenanceMap[v.id]) {
      const isSub = Boolean(v.channelId && profile.subscribedChannelIds.has(v.channelId));
      provenanceMap[v.id] = {
        score: isSub ? 85 : 70,
        channelId: v.channelId,
        isSubscribed: isSub,
        subscriptionBoost: isSub ? 35 : 0,
        channelAffinityBoost: (v.channelId && profile.channelAffinity[v.channelId])
          ? Math.round(profile.channelAffinity[v.channelId] * 6)
          : 0,
        categoryAffinityBoost: 0,
        reasons: isSub
          ? ['From your subscribed channel', 'Recent creator dispatch']
          : ['Curated Creator Spotlight', 'Verified editorial auteur'],
      };
    }
  }

  for (const v of discoverNewVideos) {
    if (!provenanceMap[v.id]) {
      const isSub = Boolean(v.channelId && profile.subscribedChannelIds.has(v.channelId));
      provenanceMap[v.id] = {
        score: 75,
        channelId: v.channelId,
        isSubscribed: isSub,
        subscriptionBoost: isSub ? 35 : 0,
        channelAffinityBoost: (v.channelId && profile.channelAffinity[v.channelId])
          ? Math.round(profile.channelAffinity[v.channelId] * 6)
          : 0,
        categoryAffinityBoost: 0,
        reasons: ['Discover Something New', 'Diverse perspective outside top categories'],
      };
    }
  }

  for (const shelf of exploreShelves) {
    for (const v of shelf.videos) {
      if (!provenanceMap[v.id]) {
        const isSub = Boolean(v.channelId && profile.subscribedChannelIds.has(v.channelId));
        provenanceMap[v.id] = {
          score: 80,
          channelId: v.channelId,
          isSubscribed: isSub,
          subscriptionBoost: isSub ? 35 : 0,
          channelAffinityBoost: (v.channelId && profile.channelAffinity[v.channelId])
            ? Math.round(profile.channelAffinity[v.channelId] * 6)
            : 0,
          categoryAffinityBoost: 0,
          reasons: [`Explore Topics: ${shelf.category}`, 'Thematic discipline shelf'],
        };
      }
    }
  }

  return {
    forYou: forYouVideos.slice(0, 10),
    fromSubscriptions: fromSubscriptionsVideos,
    discoverNew: discoverNewVideos.slice(0, 6),
    continueWatching: inProgressItems,
    exploreTopics: exploreShelves,
    provenance: provenanceMap,
    subscriptionsCount: profile.subscribedChannelIds.size,
  };
}

