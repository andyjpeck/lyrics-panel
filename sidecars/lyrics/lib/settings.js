import fs from 'node:fs/promises';
import path from 'node:path';

export const VALID_PLATFORMS = ['youtube_music', 'spotify'];

export const DEFAULT_SETTINGS = {
  platform: 'youtube_music',
  autoplay: true,
  configured: false,
};

/**
 * Normalize and validate partial settings input.
 * @param {Record<string, unknown>} input
 * @param {typeof DEFAULT_SETTINGS} [base]
 */
export function normalizeSettings(input = {}, base = DEFAULT_SETTINGS) {
  const platform = VALID_PLATFORMS.includes(input.platform)
    ? input.platform
    : base.platform;
  const autoplay =
    typeof input.autoplay === 'boolean' ? input.autoplay : base.autoplay;
  const configured =
    typeof input.configured === 'boolean' ? input.configured : base.configured;

  return { platform, autoplay, configured };
}

/**
 * Create a persistent settings store backed by `settings.json`.
 * @param {string} settingsFile
 */
export function createSettingsStore(settingsFile) {
  return {
    async get() {
      try {
        const raw = await fs.readFile(settingsFile, 'utf8');
        const parsed = JSON.parse(raw);
        return normalizeSettings(parsed, DEFAULT_SETTINGS);
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    },

    async update(patch = {}) {
      if (patch.platform !== undefined && !VALID_PLATFORMS.includes(patch.platform)) {
        throw new Error(`Invalid platform: ${patch.platform}`);
      }
      if (patch.autoplay !== undefined && typeof patch.autoplay !== 'boolean') {
        throw new Error('autoplay must be a boolean');
      }

      const current = await this.get();
      const next = normalizeSettings(
        { ...patch, configured: patch.configured ?? true },
        current
      );
      await fs.mkdir(path.dirname(settingsFile), { recursive: true });
      await fs.writeFile(settingsFile, JSON.stringify(next, null, 2) + '\n', 'utf8');
      return next;
    },
  };
}
