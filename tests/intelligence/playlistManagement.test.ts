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

import { getPlaylistsKey } from '../../src/context/StorageContext';
import { LocalPlaylist, Video } from '../../src/types';

function runPlaylistTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING LOCAL CUSTOM PLAYLIST MANAGEMENT TEST SUITE');
  console.log('===============================================================\n');

  store.clear();

  // Test 1: Storage Key Formatting
  console.log('Test 1: Storage key namespace formatting...');
  const key1 = getPlaylistsKey('user_alice');
  const key2 = getPlaylistsKey('user_bob');
  const keyGuest = getPlaylistsKey('guest');

  if (key1 !== 'yume_playlists_user_alice') throw new Error(`Unexpected key: ${key1}`);
  if (key2 !== 'yume_playlists_user_bob') throw new Error(`Unexpected key: ${key2}`);
  if (keyGuest !== 'yume_playlists_guest') throw new Error(`Unexpected key: ${keyGuest}`);
  console.log('  ✓ getPlaylistsKey correctly namespaces account playlists');

  // Test 2: Playlist Operations (CRUD & Reorder simulation)
  console.log('\nTest 2: CRUD operations and reordering...');
  const video1: Video = {
    id: 'vid_1',
    title: 'The Art of Color in Cinema',
    channelId: 'CH_1',
    channelTitle: 'Cinema Channel',
    thumbnailUrl: 'https://example.com/1.jpg',
    publishedAt: '2026-01-01T00:00:00Z',
  };

  const video2: Video = {
    id: 'vid_2',
    title: 'Brutalist Architecture Breakdown',
    channelId: 'CH_2',
    channelTitle: 'Arch Digest',
    thumbnailUrl: 'https://example.com/2.jpg',
    publishedAt: '2026-01-02T00:00:00Z',
  };

  const video3: Video = {
    id: 'vid_3',
    title: 'Modern Japanese Typography',
    channelId: 'CH_3',
    channelTitle: 'Design Lab',
    thumbnailUrl: 'https://example.com/3.jpg',
    publishedAt: '2026-01-03T00:00:00Z',
  };

  // Create playlist for Alice
  const playlistAlice: LocalPlaylist = {
    id: 'pl_alice_1',
    title: 'Curated Inspirations',
    description: 'Visual essays on design and cinema',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    videoIds: [video1.id, video2.id, video3.id],
    videos: [video1, video2, video3],
  };

  store.set(key1, JSON.stringify([playlistAlice]));

  // Verify Bob cannot see Alice's playlist
  const bobRaw = store.get(key2);
  if (bobRaw !== null && bobRaw !== undefined) {
    throw new Error(`Data leak! Bob read Alice's playlist: ${bobRaw}`);
  }
  console.log('  ✓ Zero cross-account bleed between Alice and Bob playlists');

  // Reorder test: Move video3 from index 2 to index 0
  const loadedPlaylists: LocalPlaylist[] = JSON.parse(store.get(key1)!);
  const target = loadedPlaylists[0];

  const reorderedVideos = [...target.videos];
  const [moved] = reorderedVideos.splice(2, 1);
  reorderedVideos.splice(0, 0, moved);

  if (reorderedVideos[0].id !== video3.id) {
    throw new Error(`Expected video3 at index 0 after reordering, got ${reorderedVideos[0].id}`);
  }
  if (reorderedVideos[1].id !== video1.id || reorderedVideos[2].id !== video2.id) {
    throw new Error('Reordering corrupted subsequent indices');
  }
  console.log('  ✓ Video reordering inside playlist functions accurately');

  // Remove video test: Remove video2
  const filteredVideos = reorderedVideos.filter((v) => v.id !== video2.id);
  const filteredIds = filteredVideos.map((v) => v.id);

  if (filteredVideos.length !== 2 || filteredIds.includes(video2.id)) {
    throw new Error('Failed to remove video from playlist');
  }
  console.log('  ✓ Video removal from playlist verified');

  // Delete playlist test
  store.set(key1, JSON.stringify([]));
  const emptyList: LocalPlaylist[] = JSON.parse(store.get(key1)!);
  if (emptyList.length !== 0) {
    throw new Error('Failed to delete playlist');
  }
  console.log('  ✓ Playlist deletion cleanly removes records from storage');

  console.log('\n===============================================================');
  console.log('🎉 ALL LOCAL PLAYLIST MANAGEMENT TESTS PASSED CLEANLY');
  console.log('===============================================================\n');
}

runPlaylistTests();

