const videoIdCache = new Map();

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
 * Extract the first 11-character YouTube videoId from search HTML.
 * @param {string} html
 * @returns {string | null}
 */
export function extractFirstVideoId(html) {
  if (!html) return null;
  const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
  return match ? match[1] : null;
}

/**
 * Resolve a direct YouTube Music watch URL with autoplay, falling back to search.
 * @param {{ song: string, artist?: string, fetchImpl?: typeof fetch }} opts
 * @returns {Promise<{ url: string, videoId: string | null, isDirectWatch: boolean }>}
 */
export async function resolveYouTubeMusicUrl({
  song,
  artist = '',
  fetchImpl = fetch,
}) {
  const key = `${artist.toLowerCase()}::${song.toLowerCase()}`;
  if (videoIdCache.has(key)) {
    const cachedId = videoIdCache.get(key);
    return {
      url: `https://music.youtube.com/watch?v=${cachedId}&autoplay=1`,
      videoId: cachedId,
      isDirectWatch: true,
    };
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
        return {
          url: `https://music.youtube.com/watch?v=${videoId}&autoplay=1`,
          videoId,
          isDirectWatch: true,
        };
      }
    }
  } catch {
    // Fall back to search URL
  }

  return {
    url: buildYouTubeMusicSearchUrl(song, artist),
    videoId: null,
    isDirectWatch: false,
  };
}

export function clearVideoIdCache() {
  videoIdCache.clear();
}
