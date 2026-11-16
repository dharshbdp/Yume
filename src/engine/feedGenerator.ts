import { Video, WatchHistoryItem, Category } from '../types';
import {
  RecommendationSections,
  UserInterestProfile,
  VideoProvenance,
  PipelineStageMetrics,
} from './types';
import { filterAndDeduplicate } from './dedup';
import { rankVideos } from './scorer';
import { isEligibleHomeFeedVideo, classifyVideo } from './contentClassifier';
import { computeAggregateBehaviouralMetrics, loadBehaviouralEvents } from './telemetry';
import { calculateCategoryEntropy } from './analytics';
import { inferCategoryFromText } from './interestProfiler';
import {
  gatherCategoryPools,
  fetchSubscribedUploads,
  fetchDiscoverNewCandidates,
  fetchCategoryCandidates,
  fetchSimilarContentCandidates,
  fetchTopicDiscoveryCandidates,
  fetchSubscriptionRelatedCandidates,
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
  // 1. Fetch subscribed uploads first so we can extract topics and related creators
  const subscribedUploads = await fetchSubscribedUploads(isAuthenticated);

  // 2. Fetch independent candidate pools in parallel
  const [
    categoryPools,
    discoverPool,
    generalAllPool,
    similarPool,
    topicPool,
    subscriptionRelatedPool,
  ] = await Promise.all([
    gatherCategoryPools(topCategories, forceRefresh),
    fetchDiscoverNewCandidates(topCategories),
    fetchCategoryCandidates('All', forceRefresh),
    fetchSimilarContentCandidates(history, params.savedVideos),
    fetchTopicDiscoveryCandidates(profile.boostedKeywords),
    fetchSubscriptionRelatedCandidates(subscribedUploads),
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

  // Stream 7: Subscription-related discovery (videos related to subscribed creators and topics)
  const subscriptionRelatedCandidates = processCandidates(subscriptionRelatedPool);

  // 4. Multi-Stage Retrieval, Scoring & Re-ranking for SECTION 1: For You
  const rawRetrievedCount =
    interestCandidates.length +
    topicCandidates.length +
    similarCandidates.length +
    newCreatorCandidates.length +
    trendingCandidates.length +
    verifiedSubscribedUploads.length +
    subscriptionRelatedCandidates.length;

  // Target candidate assembly across balanced discovery streams
  // Subscription-related candidates bring related videos from similar creators based on user's actual subscriptions
  const forYouCandidates: Video[] = [
    ...subscriptionRelatedCandidates.slice(0, 30),
    ...interestCandidates.slice(0, 20),
    ...topicCandidates.slice(0, 15),
    ...similarCandidates.slice(0, 15),
    ...newCreatorCandidates.slice(0, 8),
    ...trendingCandidates.slice(0, 8),
    ...verifiedSubscribedUploads.slice(0, 8), // Supplementary signal, NOT dominating
  ];

  // If candidate streams were empty (e.g. cold start), backfill from generalAllPool and category pools
  if (forYouCandidates.length < 15) {
    forYouCandidates.push(...trendingCandidates);
    forYouCandidates.push(...interestCandidates);
  }

  // Stage 2: Hard Filtering (exclusion of marked not-interested, hidden channels, and watched items)
  const filteredCandidates = forYouCandidates.filter(
    (v) =>
      !profile.notInterestedVideoIds.has(v.id) &&
      (!v.channelId || !profile.hiddenChannelIds.has(v.channelId))
  );

  // Stage 3: Multi-Factor Scoring (content vector similarity, creator affinity, recency, evergreen)
  const scoredForYou = rankVideos(filteredCandidates, profile);

  // Stage 4: Multi-Factor Re-Ranking & Epsilon-Greedy Exploration Injection
  // Target: 10 videos (8 exploitation, 2 serendipitous exploration)
  const exploitationPool: typeof scoredForYou = [];
  const explorationPool: typeof scoredForYou = [];
  const topUserCategories = new Set(topCategories);

  for (const s of scoredForYou) {
    const cat = inferCategoryFromText(`${s.video.title} ${s.video.description || ''}`);
    const isNovelCategory = cat && cat !== 'All'
      ? !topUserCategories.has(cat) || (profile.categoryWeights[cat] || 1.0) <= 1.2
      : false;
    const isNewCreatorCandidate = newCreatorCandidates.some((nc) => nc.id === s.video.id);

    if (isNovelCategory || isNewCreatorCandidate) {
      explorationPool.push(s);
    } else {
      exploitationPool.push(s);
    }
  }

  const channelCountMap = new Map<string, number>();
  const selectedForYou: typeof scoredForYou = [];

  // Pick up to 8 exploitation videos
  for (const s of exploitationPool) {
    if (selectedForYou.length >= 8) break;
    const ch = s.video.channelId || 'unknown';
    const currentCount = channelCountMap.get(ch) || 0;
    if (currentCount < 2 && !seenIds.has(s.video.id)) {
      selectedForYou.push(s);
      channelCountMap.set(ch, currentCount + 1);
      seenIds.add(s.video.id);
    }
  }

  // Pick up to 2 exploration videos (epsilon-greedy ~20%)
  let explorationCount = 0;
  for (const s of explorationPool) {
    if (selectedForYou.length >= 10 || explorationCount >= 2) break;
    const ch = s.video.channelId || 'unknown';
    const currentCount = channelCountMap.get(ch) || 0;
    if (currentCount < 1 && !seenIds.has(s.video.id)) {
      s.isExploration = true;
      s.reasons.push('Serendipitous discovery (exploration)');
      selectedForYou.push(s);
      channelCountMap.set(ch, currentCount + 1);
      seenIds.add(s.video.id);
      explorationCount++;
    }
  }

  // If still under 10, backfill from remaining scored videos
  if (selectedForYou.length < 10) {
    for (const s of scoredForYou) {
      if (selectedForYou.length >= 10) break;
      const ch = s.video.channelId || 'unknown';
      const currentCount = channelCountMap.get(ch) || 0;
      if (currentCount < 2 && !seenIds.has(s.video.id)) {
        selectedForYou.push(s);
        channelCountMap.set(ch, currentCount + 1);
        seenIds.add(s.video.id);
      }
    }
  }

  // Measure Shannon Category Diversity Entropy H(X)
  let forYouVideos = selectedForYou.map((s) => s.video);
  let { entropy: shelfEntropy } = calculateCategoryEntropy(forYouVideos);

  // If shelf entropy < 1.8 bits (filter bubble risk), perform an entropy-raising swap
  if (shelfEntropy < 1.8 && scoredForYou.length > selectedForYou.length) {
    const presentCats = new Set(
      forYouVideos.map((v) => inferCategoryFromText(`${v.title} ${v.description || ''}`) || 'General')
    );
    const diversityAlternative = scoredForYou.find(
      (s) =>
        !seenIds.has(s.video.id) &&
        !presentCats.has(inferCategoryFromText(`${s.video.title} ${s.video.description || ''}`) || 'General') &&
        (channelCountMap.get(s.video.channelId || '') || 0) < 1
    );

    if (diversityAlternative && selectedForYou.length >= 3) {
      const removed = selectedForYou.pop()!;
      seenIds.delete(removed.video.id);

      diversityAlternative.isExploration = true;
      diversityAlternative.reasons.push('Category diversity re-balance (entropy optimization)');
      selectedForYou.push(diversityAlternative);
      seenIds.add(diversityAlternative.video.id);

      forYouVideos = selectedForYou.map((s) => s.video);
      shelfEntropy = calculateCategoryEntropy(forYouVideos).entropy;
      explorationCount++;
    }
  }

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
      contentSimilarityBoost: s.contentSimilarityBoost,
      evergreenBoost: s.evergreenBoost,
      isExploration: s.isExploration,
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

  const pipelineMetrics: PipelineStageMetrics = {
    retrievedCandidates: rawRetrievedCount,
    filteredCandidates: filteredCandidates.length,
    scoredCandidates: scoredForYou.length,
    rerankedCandidates: forYouVideos.length,
    explorationCandidatesCount: explorationCount,
    shelfEntropy,
    explorationRatio: Math.round((explorationCount / (forYouVideos.length || 1)) * 100) / 100,
  };

  const distributionDiagnostics = {
    interestDiscoveryCount: interestCandidates.length,
    topicDiscoveryCount: topicCandidates.length,
    similarContentDiscoveryCount: similarCandidates.length,
    newCreatorDiscoveryCount: newCreatorCandidates.length,
    popularTrendingDiscoveryCount: trendingCandidates.length,
    subscriptionCandidatesCount: verifiedSubscribedUploads.length,
    subscriptionRelatedDiscoveryCount: subscriptionRelatedCandidates.length,
    totalCandidatesCount: forYouCandidates.length,
    shortsFilteredOutCount: shortsFilteredOut,
    unknownClassificationsCount: unknownClassifications,
    pipelineMetrics,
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
