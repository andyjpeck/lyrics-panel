# Lyrics Panel (Antigravity Plugin)

Turn inline song lyrics in Antigravity chat responses into clickable links that open a side panel with complete song lyrics, a highlighted match, a song history tab, and one-click **Play on YouTube Music** autoplay.

## Features

- **Clickable inline lyrics** via `sidecar://lyrics-panel/lyrics/...` links synced live with the bundled `lyrics_select_song` MCP tool
- **Complete song lyrics** fetched live from [LRCLIB](https://lrclib.net/) (with [lyrics.ovh](https://lyrics.ovh/) fallback) and cached locally — no API key required
- **Matched lyric highlighting** that scrolls directly to the quoted line
- **One-click YouTube Music autoplay** resolving the track URL and opening it in your default browser
- **History tab** tracking songs displayed in the side panel

## Requirements

- [Antigravity](https://antigravity.dev/)
- [Node.js](https://nodejs.org/) 18 or newer (zero npm dependencies required)

## Easy Install

Clone the repository and run the installer:

```bash
git clone https://github.com/andyjpeck/lyrics-panel.git
cd lyrics-panel
node install.mjs
```

Then **restart Antigravity** so it discovers the new plugin in `~/.gemini/config/plugins/lyrics-panel`.

## Development & Tests

```bash
npm test
```
