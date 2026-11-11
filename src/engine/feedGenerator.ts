import { Video, WatchHistoryItem, Category } from '../types';
import { RecommendationSections, UserInterestProfile, VideoProvenance } from './types';
import { filterAndDeduplicate } from './dedup';
import { rankVideos } from './scorer';
import { isEligibleHomeFeedVideo, classifyVideo } from './contentClassifier';
import { computeAggregateBehaviouralMetrics, loadBehaviouralEvents } from './telemetry';
import {
  gatherCategoryPools,
  fetchSubscribedUploads,
  fetchDiscoverNewCandidates,
  fetchCategoryCandidates,
  fetchSimilarContentCandidates,
  fetchTopicDiscoveryCandidates,
} from './discoveryEngine';

export interface GenerateFeedParams {
  profile: UserInterestProfile;
  history: WatchHistoryItem[];
  savedVideos: Video[];
  isAuthenticated: boolean;
  forceRefresh?: boolean;
}

// Retain alias for existing callers and tests
export const isEligibleLongForm = isEligibleHomeFeedVideo;

export async function generateRecommendationFeed(
  params: GenerateFeedParams
): Promise<RecommendationSections> {
  const { profile, history, isAuthenticated, forceRefresh = false } = params;

  // Running set to guarantee zero cross-shelf duplicate videos
  const seenIds = new Set<string>();

  // 1. SECTION 4: Continue Watching (in-progress items)
  // We process this first so in-progress videos aren't duplicated in other shelves
  const inProgressItems = history
    .filter(isEligibleHomeFeedVideo)
    .filter((item) => typeof item.progress === 'number' && item.progress > 5)
    .filter((item) => !profile.notInterestedVideoIds.has(item.id))
    .filter((item) => !item.channelId || !profile.hiddenChannelIds.has(item.channelId))
    .slice(0, 8);

  for (const item of inProgressItems) {
    seenIds.add(item.id);
  }

  // 2. Multi-Stream Discovery Gathering
  // Identify top 3 user categories by weight
  const sortedCategories = (Object.keys(profile.categoryWeights) as Category[])
    .filter((c) => c !== 'All')
    .sort((a, b) => (profile.categoryWeights[b] || 1) - (profile.categoryWeights[a] || 1));

  const topCategories = sortedCategories.slice(0, 3);
  const primaryCategory = topCategories[0] || 'Design';

  // Fetch all 6 candidate streams concurrently
  const [
    subscribedUploads,
    categoryPools,
    discoverPool,
    generalAllPool,
    similarPool,
    topicPool,
  ] = await Promise.all([
    fetchSubscribedUploads(isAuthenticated),
    gatherCategoryPools(topCategories, forceRefresh),
    fetchDiscoverNewCandidates(topCategories),
    fetchCategoryCandidates('All', forceRefresh),
    fetchSimilarContentCandidates(history, params.savedVideos),
    fetchTopicDiscoveryCandidates(profile.boostedKeywords),
  ]);

  // Track raw counts and filter metrics
  let shortsFilteredOut = 0;
  let unknownClassifications = 0;

  function processCandidates(list: Video[]): Video[] {
    const valid: Video[] = [];
    for (const v of list) {
      const cls = classifyVideo(v);
      if (cls.kind === 'SHORT') {
        shortsFilteredOut++;
      } else if (cls.kind === 'UNKNOWN') {
        unknownClassifications++;
      }
      if (isEligibleHomeFeedVideo(v)) {
        valid.push(v);
      }
    }
    return valid;
  }

  // 3. Independent Candidate Streams
  // Stream 1: Interest-based discovery (top user categories)
  const interestCandidates: Video[] = [];
  for (const list of Object.values(categoryPools)) {
    interestCandidates.push(...processCandidates(list));
  }

  // Stream 2: Topic-based discovery (feedback keywords)
  const topicCandidates = processCandidates(topicPool);

  // Stream 3: Similar-content discovery (watched & saved similarity)
  const similarCandidates = processCandidates(similarPool);

  // Stream 4: New creator discovery (niche editorial categories)
  const newCreatorCandidates = processCandidates(discoverPool);

  // Stream 5: Popular/trending discovery
  const trendingCandidates = processCandidates(generalAllPool);

  // Stream 6: Subscribed uploads (strictly isolated by channel ID in profile.subscribedChannelIds)
  const verifiedSubscribedUploads = processCandidates(
    subscribedUploads.filter((v) => v.channelId && profile.subscribedChannelIds.has(v.channelId))
  );

  // 4. Balanced Candidate Pool Assembly for SECTION 1: For You
  // Target distribution: 35% interest, 20% topic, 15% similar, 10% new creator, 10% trending, 10% subscription
  const forYouCandidates: Video[] = [
    ...interestCandidates.slice(0, 25),
    ...topicCandidates.slice(0, 15),
    ...similarCandidates.slice(0, 10),
    ...newCreatorCandidates.slice(0, 8),
    ...trendingCandidates.slice(0, 8),
    ...verifiedSubscribedUploads.slice(0, 8), // Supplementary signal, NOT dominating
  ];

  // If candidate streams were empty (e.g. cold start), backfill from generalAllPool and category pools
  if (forYouCandidates.length < 15) {
    forYouCandidates.push(...trendingCandidates);
    forYouCandidates.push(...interestCandidates);
  }

  // Score candidate pool based on multi-factor interest profile
  // Subscribed channels receive exact subscription boost (+35) without dominating candidate pool
  const scoredForYou = rankVideos(forYouCandidates, profile);

  // Filter and deduplicate with creator diversity limit (max 2 per creator)
  const { videos: forYouVideos } = filterAndDeduplicate(
    scoredForYou.map((s) => s.video),
    {
      maxPerChannel: 2,
      seenIds,
    }
  );

  // 5. SECTION 2: From Your Subscriptions
  // Allocate remaining uploads from strictly verified subscribed creators
  let fromSubscriptionsVideos: Video[] = [];
  if (verifiedSubscribedUploads.length > 0) {
    const { videos } = filterAndDeduplicate(verifiedSubscribedUploads, {
      maxPerChannel: 2,
      seenIds,
    });
    fromSubscriptionsVideos = videos.slice(0, 8);
  }

  // Guest mode fallback: display editorial "Creator Spotlight" if no subscriptions
  if (fromSubscriptionsVideos.length === 0 && !isAuthenticated) {
    const spotlightCandidates = processCandidates(
      categoryPools[primaryCategory] || generalAllPool || []
    ).filter(
      (v) =>
        !profile.notInterestedVideoIds.has(v.id) &&
        (!v.channelId || !profile.hiddenChannelIds.has(v.channelId))
    );

    const { videos } = filterAndDeduplicate(spotlightCandidates, {
      maxPerChannel: 1,
      seenIds,
    });
    fromSubscriptionsVideos = videos.slice(0, 6);
  }

  // 6. SECTION 3: Discover Something New (Independent & unexpected gems)
  // Prioritize novel categories outside top user categories, max 1 per channel
  const discoverCandidates = newCreatorCandidates.filter(
    (v) =>
      !profile.notInterestedVideoIds.has(v.id) &&
      (!v.channelId || !profile.hiddenChannelIds.has(v.channelId))
  );

  const { videos: discoverNewVideos } = filterAndDeduplicate(discoverCandidates, {
    maxPerChannel: 1, // Strict 1 per creator for maximum perspective diversity
    seenIds,
  });

  // 7. SECTION 5: Explore Topics
  // Create 2 curated topic shelves from distinct categories
  const exploreShelves: { category: Category; videos: Video[] }[] = [];
  const topicChoices: Category[] = [
    topCategories[1] || 'Cinema',
    topCategories[2] || 'Architecture',
  ];

  for (const cat of topicChoices) {
    const catCandidates = processCandidates(
      categoryPools[cat] || (await fetchCategoryCandidates(cat, forceRefresh))
    ).filter(
      (v) =>
        !profile.notInterestedVideoIds.has(v.id) &&
        (!v.channelId || !profile.hiddenChannelIds.has(v.channelId))
    );

    const { videos: shelfVideos } = filterAndDeduplicate(catCandidates, {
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

  // 8. Provenance Map to trace exact score and reasons for any recommended video
  const provenanceMap: Record<string, VideoProvenance> = {};

  for (const s of scoredForYou) {
    provenanceMap[s.video.id] = {
      score: s.score,
      channelId: s.video.channelId,
      isSubscribed: s.isSubscribed,
      subscriptionBoost: s.subscriptionBoost,
      channelAffinityBoost: s.channelAffinityBoost,
      categoryAffinityBoost: s.categoryAffinityBoost,
      sessionBoost: s.sessionBoost,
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
        channelAffinityBoost:
          v.channelId && profile.channelAffinity[v.channelId]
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
        channelAffinityBoost:
          v.channelId && profile.channelAffinity[v.channelId]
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
          channelAffinityBoost:
            v.channelId && profile.channelAffinity[v.channelId]
              ? Math.round(profile.channelAffinity[v.channelId] * 6)
              : 0,
          categoryAffinityBoost: 0,
          reasons: [`Explore Topics: ${shelf.category}`, 'Thematic discipline shelf'],
        };
      }
    }
  }

  const distributionDiagnostics = {
    interestDiscoveryCount: interestCandidates.length,
    topicDiscoveryCount: topicCandidates.length,
    similarContentDiscoveryCount: similarCandidates.length,
    newCreatorDiscoveryCount: newCreatorCandidates.length,
    popularTrendingDiscoveryCount: trendingCandidates.length,
    subscriptionCandidatesCount: verifiedSubscribedUploads.length,
    totalCandidatesCount: forYouCandidates.length,
    shortsFilteredOutCount: shortsFilteredOut,
    unknownClassificationsCount: unknownClassifications,
  };

  const behaviouralMetrics = computeAggregateBehaviouralMetrics(
    loadBehaviouralEvents(profile.accountId)
  );

  return {
    forYou: forYouVideos.slice(0, 10),
    fromSubscriptions: fromSubscriptionsVideos,
    discoverNew: discoverNewVideos.slice(0, 6),
    continueWatching: inProgressItems,
    exploreTopics: exploreShelves,
    provenance: provenanceMap,
    subscriptionsCount: profile.subscribedChannelIds.size,
    distribution: distributionDiagnostics,
    sessionSummary: profile.sessionSummary,
    behaviouralMetrics,
  };
}
