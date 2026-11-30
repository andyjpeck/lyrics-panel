import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Create a store for the most recently selected song/lyric (`current.json`).
 * @param {string} currentFile
 */
export function createCurrentSongStore(currentFile) {
  return {
    async get() {
      try {
        const raw = await fs.readFile(currentFile, 'utf8');
        const parsed = JSON.parse(raw);
        return parsed && parsed.song ? parsed : null;
      } catch {
        return null;
      }
    },

    async set({ song, artist = '', lyric = '' }) {
      const payload = {
        song: String(song || '').trim(),
        artist: String(artist || '').trim(),
        lyric: String(lyric || '').trim(),
        updatedAt: new Date().toISOString(),
      };
      await fs.mkdir(path.dirname(currentFile), { recursive: true });
      await fs.writeFile(currentFile, JSON.stringify(payload, null, 2), 'utf8');
      return payload;
    },
  };
}
