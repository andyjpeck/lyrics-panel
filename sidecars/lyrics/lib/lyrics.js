import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Normalize text for fuzzy lyric matching (lowercase, strip punctuation, collapse spaces).
 * @param {string} text
 * @returns {string}
 */
export function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find the 0-based line index in `lyrics` that best matches `snippet`, or -1 if none.
 * @param {string} lyrics
 * @param {string} snippet
 * @returns {number}
 */
export function findMatchingLineIndex(lyrics, snippet) {
  if (!lyrics || !snippet) return -1;
  const target = normalizeForMatch(snippet);
  if (!target) return -1;

  const lines = lyrics.split(/\r?\n/);

  // Pass 1: exact substring match on normalized line
  for (let i = 0; i < lines.length; i++) {
    const normLine = normalizeForMatch(lines[i]);
    if (!normLine) continue;
    if (normLine.includes(target) || (normLine.length >= 8 && target.includes(normLine))) {
      return i;
    }
  }

  // Pass 2: best token-overlap match if snippet spans or paraphrases a line
  const targetTokens = new Set(target.split(' ').filter((w) => w.length > 2));
  if (targetTokens.size === 0) return -1;

  let bestIndex = -1;
  let bestScore = 0;
  for (let i = 0; i < lines.length; i++) {
    const lineTokens = normalizeForMatch(lines[i]).split(' ').filter((w) => w.length > 2);
    if (lineTokens.length === 0) continue;
    let hits = 0;
    for (const token of lineTokens) {
      if (targetTokens.has(token)) hits++;
    }
    const score = hits / Math.max(targetTokens.size, lineTokens.length);
    if (score > bestScore && score >= 0.45) {
      bestScore = score;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function cacheKey(song, artist) {
  return `${normalizeForMatch(artist)}::${normalizeForMatch(song)}`;
}

async function readCache(cacheFile) {
  try {
    const raw = await fs.readFile(cacheFile, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeCache(cacheFile, data) {
  await fs.mkdir(path.dirname(cacheFile), { recursive: true });
  await fs.writeFile(cacheFile, JSON.stringify(data, null, 2), 'utf8');
}

async function fetchFromLrcLib(song, artist, fetchImpl) {
  const params = new URLSearchParams({ track_name: song });
  if (artist) params.set('artist_name', artist);

  const getUrl = `https://lrclib.net/api/get?${params.toString()}`;
  const res = await fetchImpl(getUrl, {
    headers: { 'User-Agent': 'AntigravityLyricsPanel/1.0' },
    signal: AbortSignal.timeout(8000),
  });

  if (res.ok) {
    const item = await res.json();
    if (item?.plainLyrics) {
      return {
        song: item.trackName || song,
        artist: item.artistName || artist,
        album: item.albumName || '',
        durationSeconds: item.duration || null,
        lyrics: item.plainLyrics,
        source: 'lrclib',
      };
    }
  }

  // Fallback to LRCLIB search endpoint for slight title/artist mismatches
  const searchQuery = [song, artist].filter(Boolean).join(' ');
  const searchRes = await fetchImpl(
    `https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`,
    {
      headers: { 'User-Agent': 'AntigravityLyricsPanel/1.0' },
      signal: AbortSignal.timeout(8000),
    }
  );

  if (searchRes.ok) {
    const results = await searchRes.json();
    const match = Array.isArray(results) ? results.find((r) => r?.plainLyrics) : null;
    if (match) {
      return {
        song: match.trackName || song,
        artist: match.artistName || artist,
        album: match.albumName || '',
        durationSeconds: match.duration || null,
        lyrics: match.plainLyrics,
        source: 'lrclib',
      };
    }
  }

  return null;
}

async function fetchFromLyricsOvh(song, artist, fetchImpl) {
  if (!artist) return null;
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(song)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;

  const data = await res.json();
  if (!data?.lyrics) return null;

  return {
    song,
    artist,
    album: '',
    durationSeconds: null,
    lyrics: data.lyrics.trim(),
    source: 'lyrics.ovh',
  };
}

/**
 * Fetch complete lyrics for a song, checking local cache first, then LRCLIB and lyrics.ovh.
 * @param {{ song: string, artist?: string, cacheFile?: string, fetchImpl?: typeof fetch }} opts
 */
export async function fetchLyrics({
  song,
  artist = '',
  cacheFile,
  fetchImpl = fetch,
}) {
  const key = cacheKey(song, artist);
  if (cacheFile) {
    const cache = await readCache(cacheFile);
    if (cache[key]) {
      return { ...cache[key], cached: true };
    }
  }

  let result = null;
  try {
    result = await fetchFromLrcLib(song, artist, fetchImpl);
  } catch {
    // Continue to fallback
  }

  if (!result) {
    try {
      result = await fetchFromLyricsOvh(song, artist, fetchImpl);
    } catch {
      // Handled below
    }
  }

  if (!result) {
    return {
      song,
      artist,
      album: '',
      durationSeconds: null,
      lyrics: null,
      source: null,
      cached: false,
    };
  }

  if (cacheFile) {
    try {
      const cache = await readCache(cacheFile);
      cache[key] = result;
      await writeCache(cacheFile, cache);
    } catch {
      // Non-fatal cache write failure
    }
  }

  return { ...result, cached: false };
}
