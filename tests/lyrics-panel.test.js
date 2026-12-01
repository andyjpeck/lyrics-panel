import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { findMatchingLineIndex } from '../sidecars/lyrics/lib/lyrics.js';
import { createHistoryStore } from '../sidecars/lyrics/lib/history.js';
import { createCurrentSongStore } from '../sidecars/lyrics/lib/current.js';
import { createSettingsStore } from '../sidecars/lyrics/lib/settings.js';
import {
  resolveYouTubeMusicUrl,
  resolvePlaybackUrl,
  clearVideoIdCache,
} from '../sidecars/lyrics/lib/ytmusic.js';
import { createLyricsServer } from '../sidecars/lyrics/server.js';

test('findMatchingLineIndex matches punctuation-insensitive lyric snippets', () => {
  const lyrics = [
    'Is this the real life?',
    'Is this just fantasy?',
    'Caught in a landslide,',
    'No escape from reality.',
  ].join('\n');

  assert.equal(findMatchingLineIndex(lyrics, 'caught in a landslide'), 2);
  assert.equal(findMatchingLineIndex(lyrics, 'No escape from reality'), 3);
  assert.equal(findMatchingLineIndex(lyrics, 'completely unrelated words'), -1);
});

test('history store adds, deduplicates by song+artist, and clears entries', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lyrics-history-'));
  const store = createHistoryStore(path.join(tmpDir, 'history.json'));

  await store.add({ song: 'Hello', artist: 'Adele', lyric: 'Hello from the other side' });
  await store.add({ song: 'Yellow', artist: 'Coldplay', lyric: 'Look at the stars' });
  const afterDup = await store.add({ song: 'Hello', artist: 'Adele', lyric: 'I must have called' });

  assert.equal(afterDup.length, 2);
  assert.equal(afterDup[0].song, 'Hello');
  assert.equal(afterDup[0].lyric, 'I must have called');

  const cleared = await store.clear();
  assert.deepEqual(cleared, []);

  await fs.rm(tmpDir, { recursive: true, force: true });
});

test('resolveYouTubeMusicUrl extracts videoId and falls back to search URL on failure', async () => {
  clearVideoIdCache();

  const okFetch = async () =>
    new Response('<html>{"videoId":"dQw4w9WgXcQ"}</html>', { status: 200 });
  const resolved = await resolveYouTubeMusicUrl({
    song: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    fetchImpl: okFetch,
  });

  assert.equal(resolved.isDirectWatch, true);
  assert.equal(
    resolved.url,
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ&autoplay=1'
  );

  clearVideoIdCache();
  const failFetch = async () => {
    throw new Error('network down');
  };
  const fallback = await resolveYouTubeMusicUrl({
    song: 'Unknown Track',
    artist: 'Nobody',
    fetchImpl: failFetch,
  });

  assert.equal(fallback.isDirectWatch, false);
  assert.equal(
    fallback.url,
    'https://music.youtube.com/search?q=Unknown%20Track%20Nobody'
  );
});

test('HTTP server serves song lyrics, records history, and validates open-ytmusic URLs', async () => {
  clearVideoIdCache();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lyrics-server-'));
  const openedUrls = [];

  const mockFetch = async (url) => {
    if (String(url).startsWith('https://lrclib.net/api/get')) {
      return new Response(
        JSON.stringify({
          trackName: 'Imagine',
          artistName: 'John Lennon',
          albumName: 'Imagine',
          duration: 183,
          plainLyrics: 'Imagine all the people\nLiving life in peace',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (String(url).startsWith('https://www.youtube.com/results')) {
      return new Response('{"videoId":"YkgkThdzX-8"}', { status: 200 });
    }
    return new Response('', { status: 404 });
  };

  const server = createLyricsServer({
    dataDir: tmpDir,
    fetchImpl: mockFetch,
    openBrowserImpl: async (u) => {
      openedUrls.push(u);
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const songRes = await fetch(
      `${baseUrl}/api/song?song=Imagine&artist=John%20Lennon&lyric=Living%20life%20in%20peace`
    );
    assert.equal(songRes.status, 200);
    const songJson = await songRes.json();
    assert.equal(songJson.matchLineIndex, 1);
    assert.equal(
      songJson.youtubeMusicUrl,
      'https://music.youtube.com/watch?v=YkgkThdzX-8&autoplay=1'
    );

    const histRes = await fetch(`${baseUrl}/api/history`);
    const histJson = await histRes.json();
    assert.equal(histJson.items.length, 1);
    assert.equal(histJson.items[0].song, 'Imagine');

    const badOpen = await fetch(`${baseUrl}/api/open-ytmusic`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://evil.example.com' }),
    });
    assert.equal(badOpen.status, 400);

    const goodOpen = await fetch(`${baseUrl}/api/open-ytmusic`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: songJson.youtubeMusicUrl }),
    });
    assert.equal(goodOpen.status, 200);
    assert.deepEqual(openedUrls, [songJson.youtubeMusicUrl]);

    const currentStore = createCurrentSongStore(path.join(tmpDir, 'current.json'));
    await currentStore.set({
      song: 'Imagine',
      artist: 'John Lennon',
      lyric: 'Imagine all the people',
    });
    const latestRes = await fetch(`${baseUrl}/api/latest`);
    assert.equal(latestRes.status, 200);
    const latestJson = await latestRes.json();
    assert.equal(latestJson.song, 'Imagine');
    assert.equal(latestJson.matchLineIndex, 0);

    // Settings API: default -> switch to Spotify -> switch to YouTube Music with autoplay=false
    const initSettings = await (await fetch(`${baseUrl}/api/settings`)).json();
    assert.equal(initSettings.platform, 'youtube_music');
    assert.equal(initSettings.autoplay, true);
    assert.equal(initSettings.configured, false);

    const putSpotify = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'spotify', autoplay: false }),
    });
    assert.equal(putSpotify.status, 200);
    const spotifySettings = await putSpotify.json();
    assert.equal(spotifySettings.platform, 'spotify');
    assert.equal(spotifySettings.configured, true);

    const openSpotify = await fetch(`${baseUrl}/api/open-music`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://open.spotify.com/track/7pKfPomDEeI4TPT6EOYjn9' }),
    });
    assert.equal(openSpotify.status, 200);

    const putYtmNoAuto = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'youtube_music', autoplay: false }),
    });
    assert.equal(putYtmNoAuto.status, 200);
    const noAutoSong = await (
      await fetch(`${baseUrl}/api/song?song=Imagine&artist=John%20Lennon`)
    ).json();
    assert.equal(noAutoSong.playbackUrl, 'https://music.youtube.com/watch?v=YkgkThdzX-8');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('resolvePlaybackUrl supports YouTube Music autoplay toggle and Spotify Odesli resolution', async () => {
  clearVideoIdCache();

  const mockFetch = async (url) => {
    if (String(url).startsWith('https://www.youtube.com/results')) {
      return new Response('{"videoId":"dQw4w9WgXcQ"}', { status: 200 });
    }
    if (String(url).startsWith('https://api.song.link/v1-alpha.1/links')) {
      return new Response(
        JSON.stringify({
          linksByPlatform: {
            spotify: { url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('', { status: 404 });
  };

  const ytmNoAuto = await resolvePlaybackUrl({
    song: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    platform: 'youtube_music',
    autoplay: false,
    fetchImpl: mockFetch,
  });
  assert.equal(ytmNoAuto.url, 'https://music.youtube.com/watch?v=dQw4w9WgXcQ');

  const spotifyDirect = await resolvePlaybackUrl({
    song: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    platform: 'spotify',
    fetchImpl: mockFetch,
  });
  assert.equal(spotifyDirect.isDirectTrack, true);
  assert.equal(
    spotifyDirect.url,
    'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'
  );
});

test('settings store persists platform and autoplay and rejects invalid platforms', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lyrics-settings-'));
  const store = createSettingsStore(path.join(tmpDir, 'settings.json'));

  const initial = await store.get();
  assert.equal(initial.configured, false);

  await store.update({ platform: 'spotify', autoplay: false });
  const updated = await store.get();
  assert.deepEqual(updated, { platform: 'spotify', autoplay: false, configured: true });

  await assert.rejects(() => store.update({ platform: 'apple_music' }), /Invalid platform/);

  await fs.rm(tmpDir, { recursive: true, force: true });
});
