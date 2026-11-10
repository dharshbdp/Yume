// Node environment polyfill for browser globals
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    location: { origin: 'http://localhost:3000' },
  };
}
if (typeof (globalThis as any).localStorage === 'undefined') {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (key: string) => store.get(key) || null,
    setItem: (key: string, val: string) => store.set(key, val),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
  };
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  const sessionStore = new Map<string, string>();
  (globalThis as any).sessionStorage = {
    getItem: (key: string) => sessionStore.get(key) || null,
    setItem: (key: string, val: string) => sessionStore.set(key, val),
    removeItem: (key: string) => sessionStore.delete(key),
    clear: () => sessionStore.clear(),
  };
}

import { buildUserProfile } from '../../src/engine/interestProfiler';
import { scoreVideo, rankVideos } from '../../src/engine/scorer';
import { generateRecommendationFeed } from '../../src/engine/feedGenerator';
import { Video, WatchHistoryItem } from '../../src/types';
import { RecommendationFeedback } from '../../src/engine/types';

// Real YouTube Channel IDs
const CH_3BLUE1BROWN = 'UCYO_jab_esuFRV4b17AJtAw';
const CH_KURZGESAGT = 'UCsXVk37bltHxD1rDPwtNM8Q';
const CH_VERITASIUM = 'UCHnyfMqiRRG1u-2MsSQLbXA';
const CH_CGP_GREY = 'UC2C_jShtL725hvbm1arSV9w';

// Real YouTube Videos
const video3B1B: Video = {
  id: 'aircAruvnKk',
  title: 'But what is a neural network? | Deep learning chapter 1',
  description: 'What are the neurons, what are the layers, and how does the math actually work under the hood?',
  thumbnailUrl: 'https://i.ytimg.com/vi/aircAruvnKk/hqdefault.jpg',
  channelId: CH_3BLUE1BROWN,
  channelTitle: '3Blue1Brown',
  publishedAt: '2023-01-01T00:00:00Z',
};

const videoKurzgesagt: Video = {
  id: 'MBRqu0YOH14',
  title: 'Optimistic Nihilism',
  description: 'Human existence is a brief spark in the cosmic timescale.',
  thumbnailUrl: 'https://i.ytimg.com/vi/MBRqu0YOH14/hqdefault.jpg',
  channelId: CH_KURZGESAGT,
  channelTitle: 'Kurzgesagt – In a Nutshell',
  publishedAt: '2023-01-01T00:00:00Z',
};

const videoVeritasium: Video = {
  id: 'oI_X2cMHNe0',
  title: 'How Electricity Actually Works',
  description: 'The big misconception about electricity and energy transport.',
  thumbnailUrl: 'https://i.ytimg.com/vi/oI_X2cMHNe0/hqdefault.jpg',
  channelId: CH_VERITASIUM,
  channelTitle: 'Veritasium',
  publishedAt: '2023-01-01T00:00:00Z',
};

const defaultFeedback: RecommendationFeedback = {
  notInterestedVideos: [],
  hiddenChannels: [],
  boostedKeywords: [],
  moreLikeThisVideos: [],
};

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runSubscriptionMatchingTests() {
  console.log('================================================================================');
  console.log('       RUNNING REGRESSION TEST SUITE: STRICT SUBSCRIPTION MATCHING');
  console.log('================================================================================\n');

  // -------------------------------------------------------------------------
  // TEST 1: Unsubscribed creators receive ZERO subscription boost
  // -------------------------------------------------------------------------
  console.log('TEST 1: Unsubscribed creator receives zero subscription boost');
  {
    // Authenticated user subscribed ONLY to Veritasium
    const profile = buildUserProfile({
      accountId: 'google_user_primary',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [CH_VERITASIUM],
      feedback: defaultFeedback,
    });

    const scored3B1B = scoreVideo(video3B1B, profile);
    const scoredKurz = scoreVideo(videoKurzgesagt, profile);

    assert(scored3B1B.isSubscribed === false, '3Blue1Brown should have isSubscribed === false');
    assert(scored3B1B.subscriptionBoost === 0, '3Blue1Brown should have subscriptionBoost === 0');
    assert(
      !scored3B1B.reasons.includes('From your subscriptions'),
      '3Blue1Brown must NOT have "From your subscriptions" in reasons'
    );

    assert(scoredKurz.isSubscribed === false, 'Kurzgesagt should have isSubscribed === false');
    assert(scoredKurz.subscriptionBoost === 0, 'Kurzgesagt should have subscriptionBoost === 0');
    assert(
      !scoredKurz.reasons.includes('From your subscriptions'),
      'Kurzgesagt must NOT have "From your subscriptions" in reasons'
    );

    console.log('  ✔ 3Blue1Brown (UCYO_jab...): isSubscribed = false, boost = 0');
    console.log('  ✔ Kurzgesagt (UCsXVk3...): isSubscribed = false, boost = 0');
  }

  // -------------------------------------------------------------------------
  // TEST 2: Subscribed creator receives the exact +35 boost
  // -------------------------------------------------------------------------
  console.log('\nTEST 2: Subscribed creator receives the exact +35 boost');
  {
    const profile = buildUserProfile({
      accountId: 'google_user_primary',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [CH_VERITASIUM],
      feedback: defaultFeedback,
    });

    const scoredVeritasium = scoreVideo(videoVeritasium, profile);

    assert(scoredVeritasium.isSubscribed === true, 'Veritasium should have isSubscribed === true');
    assert(scoredVeritasium.subscriptionBoost === 35, 'Veritasium should have subscriptionBoost === 35');
    assert(
      scoredVeritasium.reasons.includes('From your subscriptions'),
      'Veritasium must have "From your subscriptions" in reasons'
    );

    console.log('  ✔ Veritasium (UCHnyfM...): isSubscribed = true, boost = +35');
  }

  // -------------------------------------------------------------------------
  // TEST 3: Similar channel names cannot cause false matches
  // -------------------------------------------------------------------------
  console.log('\nTEST 3: Similar channel names cannot cause false matches');
  {
    const profile = buildUserProfile({
      accountId: 'google_user_primary',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [CH_3BLUE1BROWN], // Subscribed to real 3Blue1Brown
      feedback: defaultFeedback,
    });

    const spoofedChannelVideo: Video = {
      id: 'fake_vid_123',
      title: 'Math Tricks and Animations',
      description: 'Clone channel reuploading math content',
      thumbnailUrl: 'https://i.ytimg.com/vi/fake_vid_123/hqdefault.jpg',
      channelId: 'UC_impostor_channel_xyz789', // Impostor channel ID
      channelTitle: '3Blue1Brown Official', // Exact or similar channel name
      publishedAt: '2023-01-01T00:00:00Z',
    };

    const scoredSpoof = scoreVideo(spoofedChannelVideo, profile);

    assert(scoredSpoof.isSubscribed === false, 'Spoofed channel must NOT match by channelTitle');
    assert(scoredSpoof.subscriptionBoost === 0, 'Spoofed channel must have subscriptionBoost === 0');
    assert(
      !scoredSpoof.reasons.includes('From your subscriptions'),
      'Spoofed channel must not receive subscription reasons'
    );

    console.log('  ✔ Impostor channel with name "3Blue1Brown Official" correctly rejected (isSubscribed = false)');
  }

  // -------------------------------------------------------------------------
  // TEST 4: Topic affinity does NOT imply subscription
  // -------------------------------------------------------------------------
  console.log('\nTEST 4: Topic affinity does NOT imply subscription');
  {
    // User has high Technology and Documentary category weights
    const profile = buildUserProfile({
      accountId: 'google_user_primary',
      history: [
        {
          id: 'hist_tech_1',
          title: 'Software Engineering Technology AI',
          description: 'Code and computer engineering',
          channelId: 'UC_some_tech_ch',
          channelTitle: 'Tech Channel',
          thumbnailUrl: 'https://i.ytimg.com/vi/hist_tech_1/hqdefault.jpg',
          watchedAt: Date.now() - 3600000,
        },
      ],
      savedVideos: [
        {
          id: 'save_doc_1',
          title: 'Nature Documentary History Investigation',
          description: 'Planet history culture documentary',
          channelId: 'UC_some_doc_ch',
          channelTitle: 'Doc Channel',
          thumbnailUrl: 'https://i.ytimg.com/vi/save_doc_1/hqdefault.jpg',
        },
      ],
      subscribedChannelIds: [], // ZERO subscriptions
      feedback: {
        ...defaultFeedback,
        boostedKeywords: ['technology', 'neural network'],
      },
    });

    // 3Blue1Brown video matches "neural network" and Technology category keywords
    const scored3B1B = scoreVideo(video3B1B, profile);

    assert(scored3B1B.isSubscribed === false, 'Topic affinity must not set isSubscribed');
    assert(scored3B1B.subscriptionBoost === 0, 'Topic affinity must not award subscriptionBoost');
    assert(
      !scored3B1B.reasons.includes('From your subscriptions'),
      'Topic affinity must not add "From your subscriptions"'
    );
    assert(
      scored3B1B.reasons.some((r) => r.includes('Matched topic') || r.includes('affinity for')),
      'Should receive legitimate topic/category affinity reason'
    );

    console.log(`  ✔ Topic-matched video scored ${scored3B1B.score} pts without subscription boost`);
    console.log(`    Reasons: ${scored3B1B.reasons.join(', ')}`);
  }

  // -------------------------------------------------------------------------
  // TEST 5: User viewing / saving interactions do NOT trigger subscription boost
  // -------------------------------------------------------------------------
  console.log('\nTEST 5: Viewing / saving interactions do NOT trigger subscription boost');
  {
    const profile = buildUserProfile({
      accountId: 'google_user_primary',
      history: [
        {
          ...video3B1B,
          watchedAt: Date.now() - 100000,
          progress: 50,
        },
      ],
      savedVideos: [videoKurzgesagt],
      subscribedChannelIds: [], // NOT subscribed to either
      feedback: defaultFeedback,
    });

    const scored3B1B = scoreVideo(video3B1B, profile);
    const scoredKurz = scoreVideo(videoKurzgesagt, profile);

    // Both should receive channelAffinityBoost because user watched/saved them, but ZERO subscriptionBoost
    assert(scored3B1B.isSubscribed === false, 'Watched creator must NOT be marked isSubscribed');
    assert(scored3B1B.subscriptionBoost === 0, 'Watched creator must receive subscriptionBoost === 0');
    assert(scored3B1B.channelAffinityBoost > 0, 'Watched creator should receive creator affinity boost');
    assert(
      !scored3B1B.reasons.includes('From your subscriptions'),
      'Watched creator must NOT have "From your subscriptions"'
    );

    assert(scoredKurz.isSubscribed === false, 'Saved creator must NOT be marked isSubscribed');
    assert(scoredKurz.subscriptionBoost === 0, 'Saved creator must receive subscriptionBoost === 0');
    assert(scoredKurz.channelAffinityBoost > 0, 'Saved creator should receive creator affinity boost');
    assert(
      !scoredKurz.reasons.includes('From your subscriptions'),
      'Saved creator must NOT have "From your subscriptions"'
    );

    console.log('  ✔ Watched 3Blue1Brown: channelAffinityBoost awarded, subscriptionBoost = 0');
    console.log('  ✔ Saved Kurzgesagt: channelAffinityBoost awarded, subscriptionBoost = 0');
  }

  // -------------------------------------------------------------------------
  // TEST 6: Account switching cannot leak subscription membership
  // -------------------------------------------------------------------------
  console.log('\nTEST 6: Account switching cannot leak subscription membership');
  {
    const profileAccountA = buildUserProfile({
      accountId: 'google_user_A',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [CH_VERITASIUM], // Account A is subscribed to Veritasium
      feedback: defaultFeedback,
    });

    const profileAccountB = buildUserProfile({
      accountId: 'google_user_B',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [CH_CGP_GREY], // Account B is subscribed to CGP Grey
      feedback: defaultFeedback,
    });

    const veritasiumUnderA = scoreVideo(videoVeritasium, profileAccountA);
    const veritasiumUnderB = scoreVideo(videoVeritasium, profileAccountB);

    assert(veritasiumUnderA.isSubscribed === true, 'Veritasium must be subscribed under Account A');
    assert(veritasiumUnderB.isSubscribed === false, 'Veritasium must NOT be subscribed under Account B');
    assert(veritasiumUnderA.subscriptionBoost === 35, 'Account A must receive +35 for Veritasium');
    assert(veritasiumUnderB.subscriptionBoost === 0, 'Account B must receive +0 for Veritasium');

    console.log('  ✔ Account A: Veritasium isSubscribed = true (+35)');
    console.log('  ✔ Account B: Veritasium isSubscribed = false (+0) - Zero leak');
  }

  // -------------------------------------------------------------------------
  // TEST 7: Guest accounts cannot receive authenticated subscription boosts
  // -------------------------------------------------------------------------
  console.log('\nTEST 7: Guest accounts cannot receive authenticated subscription boosts');
  {
    const profileGuest = buildUserProfile({
      accountId: 'guest',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [], // Guest has no subscriptions
      feedback: defaultFeedback,
    });

    const scored3B1B = scoreVideo(video3B1B, profileGuest);
    const scoredKurz = scoreVideo(videoKurzgesagt, profileGuest);
    const scoredVeritasium = scoreVideo(videoVeritasium, profileGuest);

    assert(scored3B1B.isSubscribed === false && scored3B1B.subscriptionBoost === 0, 'Guest 3B1B boost must be 0');
    assert(scoredKurz.isSubscribed === false && scoredKurz.subscriptionBoost === 0, 'Guest Kurzgesagt boost must be 0');
    assert(scoredVeritasium.isSubscribed === false && scoredVeritasium.subscriptionBoost === 0, 'Guest Veritasium boost must be 0');

    console.log('  ✔ Guest Account: all channels receive isSubscribed = false, boost = 0');
  }

  // -------------------------------------------------------------------------
  // TEST 8: Feed Generator Section 2 strict isolation
  // -------------------------------------------------------------------------
  console.log('\nTEST 8: Feed Generator Section 2 strict isolation');
  {
    // Authenticated user subscribed to Veritasium ONLY
    const profile = buildUserProfile({
      accountId: 'google_user_primary',
      history: [],
      savedVideos: [],
      subscribedChannelIds: [CH_VERITASIUM],
      feedback: defaultFeedback,
    });

    const feed = await generateRecommendationFeed({
      profile,
      history: [],
      savedVideos: [],
      isAuthenticated: true,
      forceRefresh: true,
    });

    // Check provenance for every video in the feed
    for (const video of feed.forYou) {
      const prov = feed.provenance?.[video.id];
      assert(prov !== undefined, `Provenance must exist for For You video ${video.id}`);
      if (video.channelId === CH_3BLUE1BROWN || video.channelId === CH_KURZGESAGT) {
        assert(prov.isSubscribed === false, `Unsubscribed creator ${video.channelTitle} must have isSubscribed === false`);
        assert(prov.subscriptionBoost === 0, `Unsubscribed creator ${video.channelTitle} must have subscriptionBoost === 0`);
        assert(
          !prov.reasons.includes('From your subscriptions'),
          `Unsubscribed creator ${video.channelTitle} must NOT have subscription reason`
        );
      }
    }

    // In From Subscriptions shelf:
    for (const video of feed.fromSubscriptions) {
      const prov = feed.provenance?.[video.id];
      assert(prov !== undefined, `Provenance must exist for From Subscriptions video ${video.id}`);
      assert(
        video.channelId === CH_VERITASIUM,
        `Only verified subscribed channels may appear in From Subscriptions when authenticated (got: ${video.channelTitle})`
      );
      assert(prov.isSubscribed === true, `Video in From Subscriptions must have isSubscribed === true`);
      assert(prov.subscriptionBoost === 35, `Video in From Subscriptions must have subscriptionBoost === 35`);
    }

    console.log('  ✔ Feed Generator verified: zero unsubscribed creators in From Subscriptions shelf');
    console.log('  ✔ Provenance map verified: 3Blue1Brown and Kurzgesagt are strictly marked isSubscribed = false, boost = 0');
  }

  console.log('\n================================================================================');
  console.log('                ALL 8 REGRESSION TESTS PASSED CLEANLY');
  console.log('================================================================================');
}

runSubscriptionMatchingTests().catch((err) => {
  console.error('\n❌ Test failure:', err);
  process.exit(1);
});
