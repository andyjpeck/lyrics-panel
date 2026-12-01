import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchLyrics, findMatchingLineIndex } from './lib/lyrics.js';
import { resolvePlaybackUrl } from './lib/ytmusic.js';
import { createHistoryStore } from './lib/history.js';
import { createCurrentSongStore } from './lib/current.js';
import { createSettingsStore } from './lib/settings.js';
import { openInBrowser } from './lib/open-browser.js';

const ALLOWED_MUSIC_HOSTS = new Set(['music.youtube.com', 'open.spotify.com']);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > 64 * 1024) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function serveStatic(reqPath, res) {
  const relative = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, relative);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const content = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': content.length,
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

/**
 * Create the Lyrics Panel HTTP server.
 * @param {{ dataDir?: string, fetchImpl?: typeof fetch, openBrowserImpl?: (url: string) => Promise<void> }} [options]
 */
export function createLyricsServer(options = {}) {
  const dataDir =
    options.dataDir ||
    process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR ||
    path.join(os.homedir(), '.gemini', 'config', 'lyrics-panel-data');
  const cacheFile = path.join(dataDir, 'lyrics-cache.json');
  const historyFile = path.join(dataDir, 'history.json');
  const currentFile = path.join(dataDir, 'current.json');
  const settingsFile = path.join(dataDir, 'settings.json');
  const history = createHistoryStore(historyFile);
  const currentStore = createCurrentSongStore(currentFile);
  const settingsStore = createSettingsStore(settingsFile);
  const fetchImpl = options.fetchImpl || fetch;
  const openBrowserImpl = options.openBrowserImpl || openInBrowser;

  async function resolveSongPayload({ song, artist = '', lyric = '' }) {
    const settings = await settingsStore.get();
    const [lyricsData, playbackData] = await Promise.all([
      fetchLyrics({ song, artist, cacheFile, fetchImpl }),
      resolvePlaybackUrl({
        song,
        artist,
        platform: settings.platform,
        autoplay: settings.autoplay,
        fetchImpl,
      }),
    ]);

    const matchLineIndex = findMatchingLineIndex(lyricsData.lyrics, lyric);

    await history.add({
      song: lyricsData.song || song,
      artist: lyricsData.artist || artist,
      lyric,
      youtubeMusicUrl: playbackData.url,
    });

    return {
      song: lyricsData.song || song,
      artist: lyricsData.artist || artist,
      album: lyricsData.album,
      durationSeconds: lyricsData.durationSeconds,
      lyric,
      matchLineIndex,
      lyrics: lyricsData.lyrics,
      source: lyricsData.source,
      cached: lyricsData.cached,
      platform: playbackData.platform,
      autoplay: settings.autoplay,
      playbackUrl: playbackData.url,
      isDirectTrack: playbackData.isDirectTrack,
      youtubeMusicUrl: playbackData.url,
      isDirectWatch: playbackData.isDirectTrack,
    };
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');

      if (req.method === 'GET' && url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/latest') {
        const current = await currentStore.get();
        if (current?.song) {
          sendJson(res, 200, await resolveSongPayload(current));
          return;
        }
        const items = await history.list();
        if (items.length > 0 && items[0].song) {
          sendJson(res, 200, await resolveSongPayload(items[0]));
          return;
        }
        sendJson(res, 200, { song: null });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(': connected\n\n');

        let lastUpdatedAt = (await currentStore.get())?.updatedAt || '';
        const timer = setInterval(async () => {
          try {
            const current = await currentStore.get();
            if (current?.song && current.updatedAt && current.updatedAt !== lastUpdatedAt) {
              lastUpdatedAt = current.updatedAt;
              res.write(`event: song-selected\ndata: ${JSON.stringify(current)}\n\n`);
            }
          } catch {
            // Ignore transient read errors
          }
        }, 600);

        req.on('close', () => clearInterval(timer));
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/song') {
        const song = (url.searchParams.get('song') || '').trim();
        const artist = (url.searchParams.get('artist') || '').trim();
        const lyric = (url.searchParams.get('lyric') || '').trim();

        if (!song) {
          sendJson(res, 400, { error: 'Missing required "song" query parameter' });
          return;
        }

        const payload = await resolveSongPayload({ song, artist, lyric });
        sendJson(res, 200, payload);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/history') {
        const items = await history.list();
        sendJson(res, 200, { items });
        return;
      }

      if (req.method === 'DELETE' && url.pathname === '/api/history') {
        await history.clear();
        sendJson(res, 200, { items: [] });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/settings') {
        const settings = await settingsStore.get();
        sendJson(res, 200, settings);
        return;
      }

      if (req.method === 'PUT' && url.pathname === '/api/settings') {
        const body = await readJsonBody(req);
        try {
          const updated = await settingsStore.update({
            platform: body?.platform,
            autoplay: body?.autoplay,
            configured: true,
          });
          sendJson(res, 200, updated);
        } catch (err) {
          sendJson(res, 400, { error: err?.message || 'Invalid settings' });
        }
        return;
      }

      if (
        req.method === 'POST' &&
        (url.pathname === '/api/open-music' || url.pathname === '/api/open-ytmusic')
      ) {
        const body = await readJsonBody(req);
        const targetUrl = String(body?.url || '');
        let parsed;
        try {
          parsed = new URL(targetUrl);
        } catch {
          sendJson(res, 400, { error: 'Invalid URL' });
          return;
        }

        if (
          parsed.protocol !== 'https:' ||
          !ALLOWED_MUSIC_HOSTS.has(parsed.hostname)
        ) {
          sendJson(res, 400, {
            error: 'Only https://music.youtube.com and https://open.spotify.com URLs are allowed',
          });
          return;
        }

        await openBrowserImpl(parsed.toString());
        sendJson(res, 200, { ok: true, opened: parsed.toString() });
        return;
      }

      if (req.method === 'GET') {
        await serveStatic(url.pathname, res);
        return;
      }

      sendJson(res, 405, { error: 'Method not allowed' });
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal server error' });
    }
  });
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number(
    process.env.ANTIGRAVITY_SIDECAR_WEB_PORT ||
      process.env.PORT ||
      process.env.SIDECAR_PORT ||
      3847
  );
  const server = createLyricsServer();
  server.listen(port, '127.0.0.1', () => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`Lyrics Panel listening on http://127.0.0.1:${activePort}`);
  });
}
