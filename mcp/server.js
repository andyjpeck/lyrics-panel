import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { createCurrentSongStore } from '../sidecars/lyrics/lib/current.js';

const DEFAULT_DATA_DIR = path.join(
  os.homedir(),
  '.gemini',
  'antigravity',
  'sidecar_data',
  'lyrics-panel',
  'lyrics',
  'data'
);

const dataDir = process.env.LYRICS_PANEL_DATA_DIR || DEFAULT_DATA_DIR;
const currentStore = createCurrentSongStore(path.join(dataDir, 'current.json'));

const TOOLS = [
  {
    name: 'lyrics_select_song',
    description:
      'Set the active song and lyric for the Lyrics Panel sidecar so clicking the lyric link in chat opens its full lyrics and YouTube Music or Spotify button.',
    inputSchema: {
      type: 'object',
      properties: {
        song: { type: 'string', description: 'Exact song title' },
        artist: { type: 'string', description: 'Artist or band name' },
        lyric: {
          type: 'string',
          description: 'The short lyric line or phrase quoted in the response',
        },
      },
      required: ['song', 'artist', 'lyric'],
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function handleRequest(req) {
  const { id, method, params } = req;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'lyrics-panel', version: '1.0.0' },
      },
    });
    return;
  }

  if (method === 'notifications/initialized' || id === undefined) {
    return;
  }

  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    const args = params?.arguments || {};

    if (toolName !== 'lyrics_select_song') {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
      return;
    }

    const song = String(args.song || '').trim();
    if (!song) {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: 'Missing required "song" argument.' }],
          isError: true,
        },
      });
      return;
    }

    const saved = await currentStore.set({
      song,
      artist: args.artist,
      lyric: args.lyric,
    });

    send({
      jsonrpc: '2.0',
      id,
      result: {
        content: [
          {
            type: 'text',
            text: `Selected "${saved.song}" by ${saved.artist || 'Unknown'} for Lyrics Panel.`,
          },
        ],
      },
    });
    return;
  }

  send({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    handleRequest(req).catch((err) => {
      if (req?.id !== undefined) {
        send({
          jsonrpc: '2.0',
          id: req.id,
          error: { code: -32603, message: err?.message || 'Internal error' },
        });
      }
    });
  } catch {
    // Ignore malformed JSON lines
  }
});
