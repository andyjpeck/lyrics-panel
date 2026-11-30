import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_HISTORY_ITEMS = 50;

/**
 * Create a persistent song history store backed by a JSON file.
 * @param {string} historyFile
 */
export function createHistoryStore(historyFile) {
  async function readAll() {
    try {
      const raw = await fs.readFile(historyFile, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async function writeAll(items) {
    await fs.mkdir(path.dirname(historyFile), { recursive: true });
    await fs.writeFile(historyFile, JSON.stringify(items, null, 2), 'utf8');
  }

  return {
    async list() {
      return readAll();
    },

    async add({ song, artist = '', lyric = '', youtubeMusicUrl = '' }) {
      if (!song) return readAll();
      const items = await readAll();
      const normKey = `${artist.toLowerCase().trim()}::${song.toLowerCase().trim()}`;

      const filtered = items.filter(
        (item) =>
          `${(item.artist || '').toLowerCase().trim()}::${(item.song || '').toLowerCase().trim()}` !==
          normKey
      );

      const entry = {
        song,
        artist,
        lyric,
        youtubeMusicUrl,
        viewedAt: new Date().toISOString(),
      };

      const next = [entry, ...filtered].slice(0, MAX_HISTORY_ITEMS);
      await writeAll(next);
      return next;
    },

    async clear() {
      await writeAll([]);
      return [];
    },
  };
}
