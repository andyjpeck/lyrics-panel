const titleEl = document.getElementById('song-title');
const subtitleEl = document.getElementById('song-subtitle');
const ytmBtn = document.getElementById('ytmusic-btn');
const statusEl = document.getElementById('lyrics-status');
const lyricsContentEl = document.getElementById('lyrics-content');
const lyricsSourceEl = document.getElementById('lyrics-source');

const tabLyrics = document.getElementById('tab-lyrics');
const tabHistory = document.getElementById('tab-history');
const panelLyrics = document.getElementById('panel-lyrics');
const panelHistory = document.getElementById('panel-history');
const historyListEl = document.getElementById('history-list');
const historyCountEl = document.getElementById('history-count');
const clearHistoryBtn = document.getElementById('clear-history-btn');

const tabs = [tabLyrics, tabHistory];
const panels = [panelLyrics, panelHistory];

let currentYouTubeMusicUrl = '';

function apiUrl(subpath) {
  const path = window.location.pathname || '/';
  const base = path.endsWith('/') ? path : `${path}/`;
  return `${base}${subpath.replace(/^\/+/, '')}`;
}

function apiFetch(subpath, options = {}) {
  return fetch(apiUrl(subpath), { credentials: 'include', ...options });
}

function selectTab(selectedTab) {
  tabs.forEach((tab, idx) => {
    const isSelected = tab === selectedTab;
    tab.setAttribute('aria-selected', String(isSelected));
    const panel = panels[idx];
    if (isSelected) {
      panel.removeAttribute('hidden');
      panel.setAttribute('tabindex', '0');
    } else {
      panel.hidden = 'until-found';
      panel.removeAttribute('tabindex');
    }
  });

  if (selectedTab === tabHistory) {
    loadHistory();
  }
}

tabLyrics.addEventListener('click', () => selectTab(tabLyrics));
tabHistory.addEventListener('click', () => selectTab(tabHistory));

tabs.forEach((tab, idx) => {
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      const next = tabs[(idx + 1) % tabs.length];
      next.focus();
      selectTab(next);
    } else if (e.key === 'ArrowLeft') {
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      prev.focus();
      selectTab(prev);
    }
  });
});

panels.forEach((panel, idx) => {
  panel.addEventListener('beforematch', () => selectTab(tabs[idx]));
});

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function renderLyrics(data) {
  titleEl.textContent = data.song || 'Unknown Song';
  const parts = [data.artist, data.album, formatDuration(data.durationSeconds)].filter(Boolean);
  subtitleEl.textContent = parts.join(' • ') || 'Artist unknown';

  currentYouTubeMusicUrl = data.youtubeMusicUrl || '';
  ytmBtn.disabled = !currentYouTubeMusicUrl;

  lyricsContentEl.replaceChildren();
  statusEl.hidden = true;
  lyricsSourceEl.hidden = true;

  if (!data.lyrics) {
    const msg = document.createElement('p');
    msg.className = 'empty-state';
    msg.textContent =
      'Full lyrics could not be found from public lyrics databases, but you can still play the song on YouTube Music.';
    lyricsContentEl.appendChild(msg);
    return;
  }

  const lines = data.lyrics.split(/\r?\n/);
  let matchedEl = null;

  lines.forEach((line, index) => {
    const p = document.createElement('p');
    p.className = 'lyric-line';
    if (!line.trim()) {
      p.classList.add('is-blank');
    } else {
      p.textContent = line;
    }

    if (index === data.matchLineIndex) {
      p.classList.add('is-match');
      matchedEl = p;
    }

    lyricsContentEl.appendChild(p);
  });

  if (data.source) {
    lyricsSourceEl.textContent = `Lyrics via ${data.source}${data.cached ? ' (cached)' : ''}`;
    lyricsSourceEl.hidden = false;
  }

  if (matchedEl) {
    requestAnimationFrame(() => {
      matchedEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
}

async function loadSong({ song, artist = '', lyric = '' }) {
  if (!song) return;

  selectTab(tabLyrics);
  titleEl.textContent = song;
  subtitleEl.textContent = artist || 'Loading…';
  ytmBtn.disabled = true;
  statusEl.textContent = 'Fetching complete lyrics and YouTube Music link…';
  statusEl.hidden = false;
  lyricsContentEl.replaceChildren();
  lyricsSourceEl.hidden = true;

  try {
    const params = new URLSearchParams({ song });
    if (artist) params.set('artist', artist);
    if (lyric) params.set('lyric', lyric);

    const res = await apiFetch(`api/song?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`Server returned ${res.status}`);
    }
    const data = await res.json();
    renderLyrics(data);
  } catch (err) {
    statusEl.textContent = `Could not load song: ${err.message}`;
    statusEl.hidden = false;
  }
}

async function loadHistory() {
  try {
    const res = await apiFetch('api/history');
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];

    historyCountEl.textContent = `${items.length} ${items.length === 1 ? 'song' : 'songs'}`;
    historyListEl.replaceChildren();

    if (items.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'empty-state';
      empty.textContent = 'No songs viewed yet.';
      historyListEl.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-item-btn';

      const songLine = document.createElement('span');
      songLine.className = 'history-song';
      songLine.textContent = item.artist ? `${item.song} — ${item.artist}` : item.song;
      btn.appendChild(songLine);

      if (item.lyric) {
        const lyricLine = document.createElement('span');
        lyricLine.className = 'history-lyric';
        lyricLine.textContent = `“${item.lyric}”`;
        btn.appendChild(lyricLine);
      }

      if (item.viewedAt) {
        const timeLine = document.createElement('span');
        timeLine.className = 'history-time';
        timeLine.textContent = new Date(item.viewedAt).toLocaleString();
        btn.appendChild(timeLine);
      }

      btn.addEventListener('click', () => {
        loadSong({ song: item.song, artist: item.artist, lyric: item.lyric });
      });

      li.appendChild(btn);
      historyListEl.appendChild(li);
    });
  } catch {
    historyCountEl.textContent = 'History unavailable';
  }
}

clearHistoryBtn.addEventListener('click', async () => {
  await apiFetch('api/history', { method: 'DELETE' });
  loadHistory();
});

ytmBtn.addEventListener('click', async () => {
  if (!currentYouTubeMusicUrl) return;
  try {
    const res = await apiFetch('api/open-ytmusic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: currentYouTubeMusicUrl }),
    });
    if (!res.ok) {
      window.open(currentYouTubeMusicUrl, '_blank', 'noopener,noreferrer');
    }
  } catch {
    window.open(currentYouTubeMusicUrl, '_blank', 'noopener,noreferrer');
  }
});

function subscribeToLiveSelection() {
  try {
    const events = new EventSource(apiUrl('api/events'), { withCredentials: true });
    events.addEventListener('song-selected', (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data?.song) {
          loadSong({ song: data.song, artist: data.artist, lyric: data.lyric });
        }
      } catch {
        // Ignore malformed event payloads
      }
    });
  } catch {
    // SSE unavailable; manual reload still works
  }
}

async function init() {
  subscribeToLiveSelection();

  const params = new URLSearchParams(window.location.search);
  const song = params.get('song');
  const artist = params.get('artist') || '';
  const lyric = params.get('lyric') || '';

  if (song) {
    await loadSong({ song, artist, lyric });
    return;
  }

  // Load the most recently selected song from current.json / history.json
  try {
    const res = await apiFetch('api/latest');
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${apiUrl('api/latest')}`);
    }
    const data = await res.json();
    if (data?.song) {
      renderLyrics(data);
    }
  } catch (err) {
    statusEl.textContent = `Could not load latest lyrics (${err.message})`;
    statusEl.hidden = false;
  }
}

init();
