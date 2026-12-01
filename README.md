# Lyrics Panel (Antigravity Plugin)

Turn inline song lyrics in Antigravity chat responses into clickable links that open a side panel with complete song lyrics, a highlighted match, a song history tab, and one-click playback in **YouTube Music** or **Spotify**.

## Features

- **Clickable inline lyrics** via `sidecar://lyrics-panel/lyrics/...&auto_open=false` links synced live with the bundled `lyrics_select_song` MCP tool (stays closed until clicked)
- **Complete song lyrics** fetched on demand from [LRCLIB](https://lrclib.net/) (with [lyrics.ovh](https://lyrics.ovh/) fallback) and cached locally — no API key required
- **Matched lyric highlighting** that scrolls directly to the quoted line
- **YouTube Music & Spotify support** — choose your streaming service during install or via **Setup press to play** in the panel, and change it anytime in the **Settings** tab
- **History tab** tracking songs displayed in the side panel

## Streaming Services & Setup

- **YouTube Music:** Resolves direct track links and includes an **Autoplay** toggle (enabled by default).
- **Spotify:** Resolves direct track links via [Odesli (`song.link`)](https://odesli.co/) with a Spotify search fallback. Spotify Web Player opens directly to the track page (browser autoplay is not supported by Spotify Web Player).
- **Changing settings:** Open the **Settings** tab inside the Lyrics Panel at any time to switch between **YouTube Music** and **Spotify** or toggle YouTube Music autoplay.

## Requirements

- [Antigravity](https://antigravity.dev/)
- [Node.js](https://nodejs.org/) 18 or newer (zero npm dependencies required)

## Easy Install

Clone the repository and run the installer (it will prompt you once to pick **YouTube Music** or **Spotify**, and whether to enable YouTube Music autoplay):

```bash
git clone https://github.com/andyjpeck/lyrics-panel.git
cd lyrics-panel
node install.mjs
```

You can also pre-select your player non-interactively:

```bash
node install.mjs --platform=spotify
# or:
node install.mjs --platform=youtube_music --autoplay=true
```

Then **restart Antigravity** so it discovers the new plugin in `~/.gemini/config/plugins/lyrics-panel`.

## Development & Tests

```bash
npm test
```
