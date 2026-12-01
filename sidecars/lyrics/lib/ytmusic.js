const videoIdCache = new Map();
const spotifyUrlCache = new Map();

/**
 * Build a YouTube Music search URL fallback.
 * @param {string} song
 * @param {string} artist
 * @returns {string}
 */
export function buildYouTubeMusicSearchUrl(song, artist = '') {
  const query = [song, artist].filter(Boolean).join(' ').trim();
  return `https://music.youtube.com/search?q=${encodeURIComponent(query)}`;
}

/**
 * Build a Spotify search URL fallback.
 * @param {string} song
 * @param {string} artist
 * @returns {string}
 */
export function buildSpotifySearchUrl(song, artist = '') {
  const query = [song, artist].filter(Boolean).join(' ').trim();
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`;
}

/**
 * Extract the first 11-character YouTube videoId from search HTML.
 * @param {string} html
 * @returns {string | null}
 */
export function extractFirstVideoId(html) {
  if (!html) return null;
  const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
  return match ? match[1] : null;
}

async function resolveVideoId({ song, artist = '', fetchImpl = fetch }) {
  const key = `${artist.toLowerCase()}::${song.toLowerCase()}`;
  if (videoIdCache.has(key)) {
    return videoIdCache.get(key);
  }

  const query = [song, artist, 'official audio'].filter(Boolean).join(' ').trim();
  try {
    const res = await fetchImpl(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (res.ok) {
      const html = await res.text();
      const videoId = extractFirstVideoId(html);
      if (videoId) {
        videoIdCache.set(key, videoId);
        return videoId;
      }
    }
  } catch {
    // Caller handles null fallback
  }

  return null;
}

/**
 * Resolve a direct YouTube Music watch URL (optionally with autoplay), falling back to search.
 * @param {{ song: string, artist?: string, autoplay?: boolean, fetchImpl?: typeof fetch }} opts
 * @returns {Promise<{ url: string, videoId: string | null, isDirectWatch: boolean }>}
 */
export async function resolveYouTubeMusicUrl({
  song,
  artist = '',
  autoplay = true,
  fetchImpl = fetch,
}) {
  const videoId = await resolveVideoId({ song, artist, fetchImpl });
  if (videoId) {
    const suffix = autoplay ? '&autoplay=1' : '';
    return {
      url: `https://music.youtube.com/watch?v=${videoId}${suffix}`,
      videoId,
      isDirectWatch: true,
    };
  }

  return {
    url: buildYouTubeMusicSearchUrl(song, artist),
    videoId: null,
    isDirectWatch: false,
  };
}

/**
 * Resolve a direct Spotify track URL via Odesli (song.link), falling back to Spotify search.
 * @param {{ song: string, artist?: string, fetchImpl?: typeof fetch }} opts
 * @returns {Promise<{ url: string, isDirectTrack: boolean }>}
 */
export async function resolveSpotifyUrl({ song, artist = '', fetchImpl = fetch }) {
  const key = `${artist.toLowerCase()}::${song.toLowerCase()}`;
  if (spotifyUrlCache.has(key)) {
    return { url: spotifyUrlCache.get(key), isDirectTrack: true };
  }

  const videoId = await resolveVideoId({ song, artist, fetchImpl });
  if (videoId) {
    try {
      const ytmUrl = `https://music.youtube.com/watch?v=${videoId}`;
      const res = await fetchImpl(
        `https://api.song.link/v1-alpha.1/links?url=${encodeURIComponent(ytmUrl)}`,
        {
          headers: { 'User-Agent': 'AntigravityLyricsPanel/1.0' },
          signal: AbortSignal.timeout(8000),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const spotifyUrl = data?.linksByPlatform?.spotify?.url;
        if (typeof spotifyUrl === 'string' && spotifyUrl.startsWith('https://open.spotify.com/')) {
          spotifyUrlCache.set(key, spotifyUrl);
          return { url: spotifyUrl, isDirectTrack: true };
        }
      }
    } catch {
      // Fall back to Spotify search URL
    }
  }

  return {
    url: buildSpotifySearchUrl(song, artist),
    isDirectTrack: false,
  };
}

/**
 * Resolve the playback URL for the user's chosen streaming platform.
 * @param {{ song: string, artist?: string, platform?: string, autoplay?: boolean, fetchImpl?: typeof fetch }} opts
 */
export async function resolvePlaybackUrl({
  song,
  artist = '',
  platform = 'youtube_music',
  autoplay = true,
  fetchImpl = fetch,
}) {
  if (platform === 'spotify') {
    const res = await resolveSpotifyUrl({ song, artist, fetchImpl });
    return {
      platform: 'spotify',
      url: res.url,
      isDirectTrack: res.isDirectTrack,
    };
  }

  const res = await resolveYouTubeMusicUrl({ song, artist, autoplay, fetchImpl });
  return {
    platform: 'youtube_music',
    url: res.url,
    isDirectTrack: res.isDirectWatch,
  };
}

export function clearVideoIdCache() {
  videoIdCache.clear();
  spotifyUrlCache.clear();
}
