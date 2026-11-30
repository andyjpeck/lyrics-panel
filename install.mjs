import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginTargetDir = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'lyrics-panel');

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

  console.log(`Installed Lyrics Panel plugin to: ${pluginTargetDir}`);
  console.log('Restart Antigravity to discover and enable the plugin.');
}

install().catch((err) => {
  console.error('Installation failed:', err);
  process.exit(1);
});
