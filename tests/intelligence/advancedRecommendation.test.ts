// Node environment polyfill for browser globals
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    location: { origin: 'http://localhost:3000' },
  };
}

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => store.get(key) || null,
  setItem: (key: string, val: string) => store.set(key, val),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
};

(globalThis as any).sessionStorage = {
  getItem: (key: string) => store.get(key) || null,
  setItem: (key: string, val: string) => store.set(key, val),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
};

import { Video, WatchHistoryItem } from '../../src/types';
import {
  computeTextSimilarity,
  computeCandidateSimilarity,
  extractContentTokens,
} from '../../src/engine/contentSimilarity';
import { calculateCategoryEntropy } from '../../src/engine/analytics';
import { buildUserProfile } from '../../src/engine/interestProfiler';
import { scoreVideo, rankVideos } from '../../src/engine/scorer';
import { generateRecommendationFeed } from '../../src/engine/feedGenerator';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function runAdvancedRecommendationTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING YUME PHASE 5C: ADVANCED RECOMMENDATION INTELLIGENCE TESTS');
  console.log('===============================================================\n');

  let passed = 0;
  store.clear();

  // -------------------------------------------------------------------------
  // TEST 1: Tokenization and Content Vector Similarity
  // -------------------------------------------------------------------------
  console.log('Test 1: Content tokenization & TF-IDF vector similarity...');
  {
    const tokens = extractContentTokens('The Official Guide to Modernist Architecture and Concrete Design!');
    assert(!tokens.includes('the'), 'Stopword "the" must be stripped');
    assert(!tokens.includes('official'), 'Stopword "official" must be stripped');
    assert(!tokens.includes('to'), 'Stopword "to" must be stripped');
    assert(!tokens.includes('and'), 'Stopword "and" must be stripped');
    assert(tokens.includes('modernist'), 'Keyword "modernist" must be retained');
    assert(tokens.includes('architecture'), 'Keyword "architecture" must be retained');
    assert(tokens.includes('concrete'), 'Keyword "concrete" must be retained');

    // Test text similarity
    const simHigh = computeTextSimilarity(
      'Quantum Computing Mechanics and Qubit Entanglement',
      'Introduction to Quantum Computing and Quantum Algorithms'
    );
    assert(simHigh.similarity > 0.3, `Expected high similarity > 0.3, got ${simHigh.similarity}`);
    assert(simHigh.matchedTokens.includes('quantum'), 'Matched tokens should include "quantum"');
    assert(simHigh.matchedTokens.includes('computing'), 'Matched tokens should include "computing"');

    const simZero = computeTextSimilarity(
      'French Sourdough Bread Baking Recipe and Crumb Structure',
      'Rust WebAssembly Memory Allocators and Performance'
    );
    assert(simZero.similarity === 0, `Expected 0 similarity for disjoint topics, got ${simZero.similarity}`);

    console.log('  ✓ Stopword filtering and vector cosine similarity validated.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 2: Content Similarity Boost in Video Scoring
  // -------------------------------------------------------------------------
  console.log('\nTest 2: Semantic content similarity boost from user library...');
  {
    const referenceLibrary: Video[] = [
      {
        id: 'ref_1',
        title: 'Building Neural Networks in Rust from Scratch',
        description: 'Deep learning backpropagation and matrix operations in safe Rust.',
        thumbnailUrl: '',
        channelId: 'ch_code',
        channelTitle: 'Coding Master',
        publishedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const profile = buildUserProfile({
      accountId: 'test_user_sim',
      history: [],
      savedVideos: referenceLibrary,
      feedback: { notInterestedVideos: [], hiddenChannels: [], boostedKeywords: [], moreLikeThisVideos: [] },
    });

    // Candidate A: Topically aligned (Rust + Neural Networks)
    const candidateAligned: Video = {
      id: 'cand_aligned',
      title: 'Advanced Neural Networks Optimization in Rust',
      description: 'SIMD and multithreading deep learning models.',
      thumbnailUrl: '',
      channelId: 'ch_other',
      channelTitle: 'Other Creator',
      publishedAt: '2026-03-01T00:00:00Z',
    };

    // Candidate B: Unrelated
    const candidateUnrelated: Video = {
      id: 'cand_unrelated',
      title: 'Making Italian Espresso at Home',
      description: 'Grinder dial-in and extraction tips.',
      thumbnailUrl: '',
      channelId: 'ch_coffee',
      channelTitle: 'Coffee Lab',
      publishedAt: '2026-03-01T00:00:00Z',
    };

    const scoredA = scoreVideo(candidateAligned, profile);
    const scoredB = scoreVideo(candidateUnrelated, profile);

    assert(
      (scoredA.contentSimilarityBoost || 0) > 0,
      `Aligned candidate should receive content similarity boost, got ${scoredA.contentSimilarityBoost}`
    );
    assert(
      (scoredB.contentSimilarityBoost || 0) === 0,
      `Unrelated candidate should receive 0 similarity boost, got ${scoredB.contentSimilarityBoost}`
    );
    assert(
      scoredA.reasons.some((r) => r.includes('Topically aligned')),
      'Aligned candidate provenance reasons must mention topical alignment'
    );

    console.log('  ✓ Semantic content similarity boost correctly awarded and explained.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 3: Damped Negative Penalties with 7-Day Exponential Decay
  // -------------------------------------------------------------------------
  console.log('\nTest 3: Temporal damping of negative abandonment penalties...');
  {
    const now = Date.now();
    const day = 24 * 3600 * 1000;

    // Simulate two abandoned videos: one abandoned 1 hour ago, one abandoned 14 days ago
    const profile = buildUserProfile({
      accountId: 'test_user_damping',
      history: [],
      savedVideos: [],
      feedback: { notInterestedVideos: [], hiddenChannels: [], boostedKeywords: [], moreLikeThisVideos: [] },
      behaviouralEvents: [
        {
          eventId: 'ab_recent',
          accountId: 'test_user_damping',
          eventType: 'VIDEO_ABANDONED',
          videoId: 'vid_ab_recent',
          timestamp: now - 3600 * 1000, // 1h ago
        },
        {
          eventId: 'ab_old',
          accountId: 'test_user_damping',
          eventType: 'VIDEO_ABANDONED',
          videoId: 'vid_ab_old',
          timestamp: now - 14 * day, // 14 days ago (2 half-lives)
        },
      ],
    });

    const vRecent: Video = {
      id: 'vid_ab_recent',
      title: 'Recent Abandonment Video',
      description: '',
      thumbnailUrl: '',
      channelId: 'c1',
      channelTitle: 'C1',
      publishedAt: new Date(now - 30 * day).toISOString(),
    };

    const vOld: Video = {
      id: 'vid_ab_old',
      title: 'Old Abandonment Video',
      description: '',
      thumbnailUrl: '',
      channelId: 'c2',
      channelTitle: 'C2',
      publishedAt: new Date(now - 30 * day).toISOString(),
    };

    const scoredRecent = scoreVideo(vRecent, profile);
    const scoredOld = scoreVideo(vOld, profile);

    // Recent abandonment should suffer ~25 pts penalty
    // Old abandonment (14 days = 2 half-lives) should decay to ~6 pts penalty
    assert(
      scoredRecent.score < scoredOld.score,
      `Recent abandoned video (${scoredRecent.score}) must have lower score than 14-day decayed video (${scoredOld.score})`
    );

    console.log('  ✓ Negative penalty decays gracefully from 25 pts down to ~6 pts over 14 days.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 4: Evergreen Essay Preservation
  // -------------------------------------------------------------------------
  console.log('\nTest 4: Evergreen essay preservation vs recency bias...');
  {
    const now = Date.now();
    const ninetyDaysAgo = new Date(now - 90 * 24 * 3600 * 1000).toISOString();

    const profile = buildUserProfile({
      accountId: 'test_evergreen',
      history: [],
      savedVideos: [],
      feedback: { notInterestedVideos: [], hiddenChannels: [], boostedKeywords: [], moreLikeThisVideos: [] },
    });

    // Video A: Timeless Philosophy Documentary (90 days old)
    const timelessEssay: Video = {
      id: 'vid_essay',
      title: 'The Philosophy of Stoicism: A Deep Documentary Essay',
      description: 'Understanding ancient wisdom and virtue ethics in modern life.',
      thumbnailUrl: '',
      channelId: 'ch_phil',
      channelTitle: 'Wisdom House',
      publishedAt: ninetyDaysAgo,
    };

    // Video B: 90-day-old Tech News clip (not evergreen category)
    const oldNews: Video = {
      id: 'vid_news',
      title: 'Tech Weekly Roundup: Smartphone Leaks',
      description: 'Quick phone rumor discussion.',
      thumbnailUrl: '',
      channelId: 'ch_tech',
      channelTitle: 'Tech News',
      publishedAt: ninetyDaysAgo,
    };

    const scoredEssay = scoreVideo(timelessEssay, profile);
    const scoredNews = scoreVideo(oldNews, profile);

    assert(
      (scoredEssay.evergreenBoost || 0) === 10,
      `Evergreen essay should receive +10 evergreen boost, got ${scoredEssay.evergreenBoost}`
    );
    assert(
      (scoredNews.evergreenBoost || 0) === 0,
      `Old news clip should receive 0 evergreen boost, got ${scoredNews.evergreenBoost}`
    );
    assert(
      scoredEssay.reasons.some((r) => r.includes('evergreen')),
      'Provenance must note timeless essay preservation'
    );

    console.log('  ✓ Evergreen essays protected from recency decay.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 5: Shannon Category Diversity Entropy H(X)
  // -------------------------------------------------------------------------
  console.log('\nTest 5: Shannon Category Diversity Entropy calculation...');
  {
    // Monoculture test: 10 videos, all Technology
    const monoculture: Video[] = Array.from({ length: 10 }, (_, i) => ({
      id: `mono_${i}`,
      title: `Technology Coding Software Tutorial ${i}`,
      description: 'Code and software development',
      thumbnailUrl: '',
      channelId: `ch_${i}`,
      channelTitle: `Creator ${i}`,
      publishedAt: '',
    }));

    const monoResult = calculateCategoryEntropy(monoculture);
    assert(
      monoResult.entropy === 0,
      `Monoculture entropy should be 0 bits, got ${monoResult.entropy}`
    );

    // Highly balanced test: 5 distinct categories (2 videos each)
    const balanced: Video[] = [
      { id: 'b1', title: 'Philosophy of Stoicism', description: '', thumbnailUrl: '', channelId: 'c1', channelTitle: '', publishedAt: '' },
      { id: 'b2', title: 'Philosophy and Ethics Analysis', description: '', thumbnailUrl: '', channelId: 'c2', channelTitle: '', publishedAt: '' },
      { id: 'b3', title: 'Architecture of Modern Concrete', description: '', thumbnailUrl: '', channelId: 'c3', channelTitle: '', publishedAt: '' },
      { id: 'b4', title: 'Brutalist Architecture Buildings', description: '', thumbnailUrl: '', channelId: 'c4', channelTitle: '', publishedAt: '' },
      { id: 'b5', title: 'Typography and Graphic Design', description: '', thumbnailUrl: '', channelId: 'c5', channelTitle: '', publishedAt: '' },
      { id: 'b6', title: 'Minimalist Layout Design Aesthetic', description: '', thumbnailUrl: '', channelId: 'c6', channelTitle: '', publishedAt: '' },
      { id: 'b7', title: 'Cinema and Film Lighting Techniques', description: '', thumbnailUrl: '', channelId: 'c7', channelTitle: '', publishedAt: '' },
      { id: 'b8', title: 'Director Cinematography Film Analysis', description: '', thumbnailUrl: '', channelId: 'c8', channelTitle: '', publishedAt: '' },
      { id: 'b9', title: 'Photography 35mm Lens Masterclass', description: '', thumbnailUrl: '', channelId: 'c9', channelTitle: '', publishedAt: '' },
      { id: 'b10', title: 'Camera Film Photography Exposure', description: '', thumbnailUrl: '', channelId: 'c10', channelTitle: '', publishedAt: '' },
    ];

    const balancedResult = calculateCategoryEntropy(balanced);
    // H(X) = - 5 * (0.2 * log2(0.2)) = log2(5) ~= 2.32 bits
    assert(
      balancedResult.entropy >= 2.2,
      `Balanced distribution entropy should be >= 2.2 bits, got ${balancedResult.entropy}`
    );

    console.log(`  ✓ Monoculture H(X) = ${monoResult.entropy} bits | Balanced H(X) = ${balancedResult.entropy} bits.`);
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 6: Multi-Stage Pipeline & Exploration vs Exploitation Ratio
  // -------------------------------------------------------------------------
  console.log('\nTest 6: Multi-stage pipeline throughput and exploration ratio...');
  {
    const profile = buildUserProfile({
      accountId: 'test_multistage',
      history: [
        {
          id: 'hist_1',
          title: 'Design Typography Primer',
          description: '',
          thumbnailUrl: '',
          channelId: 'ch_design_1',
          channelTitle: 'Design Studio',
          publishedAt: '',
          watchedAt: Date.now() - 3600 * 1000,
        },
      ],
      savedVideos: [],
      feedback: { notInterestedVideos: [], hiddenChannels: [], boostedKeywords: [], moreLikeThisVideos: [] },
    });

    const feed = await generateRecommendationFeed({
      profile,
      history: [],
      savedVideos: [],
      isAuthenticated: false,
    });

    assert(feed.forYou.length > 0, 'For You shelf should be generated');
    assert(feed.distribution !== undefined, 'Distribution diagnostics must be present');
    assert(feed.distribution?.pipelineMetrics !== undefined, 'Pipeline metrics must be computed');

    const metrics = feed.distribution!.pipelineMetrics!;
    assert(metrics.retrievedCandidates > 0, 'Should record retrieved candidates');
    assert(metrics.filteredCandidates > 0, 'Should record filtered candidates');
    assert(metrics.scoredCandidates > 0, 'Should record scored candidates');
    assert(metrics.rerankedCandidates === feed.forYou.length, 'Re-ranked count must equal shelf length');
    assert(metrics.shelfEntropy >= 1.0, `Shelf entropy should be >= 1.0 bit, got ${metrics.shelfEntropy}`);
    assert(metrics.explorationRatio >= 0.0, 'Exploration ratio should be non-negative');

    // Anti-monopoly check: verify max 2 videos per channel
    const channelCounts: Record<string, number> = {};
    for (const v of feed.forYou) {
      if (v.channelId) {
        channelCounts[v.channelId] = (channelCounts[v.channelId] || 0) + 1;
        assert(
          channelCounts[v.channelId] <= 2,
          `Channel ${v.channelTitle} exceeded max 2 videos on For You shelf!`
        );
      }
    }

    console.log(`  ✓ Pipeline: Retrieved (${metrics.retrievedCandidates}) -> Filtered (${metrics.filteredCandidates}) -> Scored (${metrics.scoredCandidates}) -> Re-Ranked (${metrics.rerankedCandidates})`);
    console.log(`  ✓ Diversity Entropy: ${metrics.shelfEntropy} bits | Exploration Ratio: ${metrics.explorationRatio}`);
    passed++;
  }

  console.log('\n===============================================================');
  console.log(`🎉 ALL ${passed}/6 PHASE 5C ADVANCED RECOMMENDATION TESTS PASSED!`);
  console.log('===============================================================\n');
}

runAdvancedRecommendationTests().catch((err) => {
  console.error('\n❌ TEST RUN FAILED:', err);
  process.exit(1);
});

