import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createSettingsStore, VALID_PLATFORMS } from './sidecars/lyrics/lib/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginTargetDir = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'lyrics-panel');
const sidecarDataDir = path.join(
  os.homedir(),
  '.gemini',
  'antigravity',
  'sidecar_data',
  'lyrics-panel',
  'lyrics',
  'data'
);

async function copyRecursive(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyRecursive(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

function parseCliFlags(argv) {
  let platform;
  let autoplay;
  for (const arg of argv) {
    if (arg.startsWith('--platform=')) {
      const val = arg.slice('--platform='.length).trim().toLowerCase();
      if (VALID_PLATFORMS.includes(val)) platform = val;
    } else if (arg.startsWith('--autoplay=')) {
      const val = arg.slice('--autoplay='.length).trim().toLowerCase();
      if (val === 'true' || val === '1' || val === 'yes') autoplay = true;
      if (val === 'false' || val === '0' || val === 'no') autoplay = false;
    }
  }
  return { platform, autoplay };
}

async function runOneTimeSetup(cliFlags) {
  const settingsStore = createSettingsStore(path.join(sidecarDataDir, 'settings.json'));
  const existing = await settingsStore.get();

  if (cliFlags.platform !== undefined || cliFlags.autoplay !== undefined) {
    const saved = await settingsStore.update({
      platform: cliFlags.platform ?? existing.platform,
      autoplay: cliFlags.autoplay ?? existing.autoplay,
      configured: true,
    });
    console.log(
      `Saved music preference: ${saved.platform}` +
        (saved.platform === 'youtube_music' ? ` (autoplay: ${saved.autoplay ? 'on' : 'off'})` : '')
    );
    return;
  }

  if (existing.configured || !process.stdin.isTTY) {
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\nOne-time Music Player Setup:');
    console.log('  1. YouTube Music');
    console.log('  2. Spotify');
    const choice = (await rl.question('Choose your streaming service [1]: ')).trim().toLowerCase();
    const platform = choice === '2' || choice === 'spotify' ? 'spotify' : 'youtube_music';

    let autoplay = true;
    if (platform === 'youtube_music') {
      const autoAnswer = (
        await rl.question('Autoplay songs when opening YouTube Music? (Y/n): ')
      )
        .trim()
        .toLowerCase();
      autoplay = !(autoAnswer === 'n' || autoAnswer === 'no');
    }

    const saved = await settingsStore.update({ platform, autoplay, configured: true });
    console.log(
      `Saved music preference: ${saved.platform === 'spotify' ? 'Spotify' : 'YouTube Music'}` +
        (saved.platform === 'youtube_music' ? ` (autoplay: ${saved.autoplay ? 'on' : 'off'})` : '')
    );
  } finally {
    rl.close();
  }
}

async function install() {
  await fs.mkdir(pluginTargetDir, { recursive: true });
  await fs.copyFile(path.join(__dirname, 'plugin.json'), path.join(pluginTargetDir, 'plugin.json'));
  await copyRecursive(path.join(__dirname, 'rules'), path.join(pluginTargetDir, 'rules'));
  await copyRecursive(path.join(__dirname, 'sidecars'), path.join(pluginTargetDir, 'sidecars'));
  await copyRecursive(path.join(__dirname, 'mcp'), path.join(pluginTargetDir, 'mcp'));

  const installedSidecarJson = path.join(pluginTargetDir, 'sidecars', 'lyrics', 'sidecar.json');
  const installedServerJs = path.join(pluginTargetDir, 'sidecars', 'lyrics', 'server.js');
  const sidecarConfig = JSON.parse(await fs.readFile(installedSidecarJson, 'utf8'));

  sidecarConfig.command = process.execPath;
  sidecarConfig.args = [installedServerJs];
  await fs.writeFile(installedSidecarJson, JSON.stringify(sidecarConfig, null, 2) + '\n', 'utf8');

  const installedMcpJson = path.join(pluginTargetDir, 'mcp_config.json');
  const installedMcpServerJs = path.join(pluginTargetDir, 'mcp', 'server.js');
  const mcpConfig = JSON.parse(await fs.readFile(path.join(__dirname, 'mcp_config.json'), 'utf8'));

  mcpConfig.mcpServers['lyrics-panel'].command = process.execPath;
  mcpConfig.mcpServers['lyrics-panel'].args = [installedMcpServerJs];
  await fs.writeFile(installedMcpJson, JSON.stringify(mcpConfig, null, 2) + '\n', 'utf8');

  const cliFlags = parseCliFlags(process.argv.slice(2));
  await runOneTimeSetup(cliFlags);

  console.log(`Installed Lyrics Panel plugin to: ${pluginTargetDir}`);
  console.log('Restart Antigravity to discover and enable the plugin.');
}

install().catch((err) => {
  console.error('Installation failed:', err);
  process.exit(1);
});
