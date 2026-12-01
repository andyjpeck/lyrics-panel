const titleEl = document.getElementById('song-title');
const subtitleEl = document.getElementById('song-subtitle');
const playBtn = document.getElementById('ytmusic-btn');
const playBtnIcon = document.getElementById('play-btn-icon');
const playBtnLabel = document.getElementById('play-btn-label');
const statusEl = document.getElementById('lyrics-status');
const lyricsContentEl = document.getElementById('lyrics-content');
const lyricsSourceEl = document.getElementById('lyrics-source');

const tabLyrics = document.getElementById('tab-lyrics');
const tabHistory = document.getElementById('tab-history');
const tabSettings = document.getElementById('tab-settings');
const panelLyrics = document.getElementById('panel-lyrics');
const panelHistory = document.getElementById('panel-history');
const panelSettings = document.getElementById('panel-settings');

const historyListEl = document.getElementById('history-list');
const historyCountEl = document.getElementById('history-count');
const clearHistoryBtn = document.getElementById('clear-history-btn');

const settingsPlatformInputs = Array.from(document.querySelectorAll('input[name="settings-platform"]'));
const settingsAutoplayGroup = document.getElementById('settings-autoplay-group');
const settingsAutoplayInput = document.getElementById('settings-autoplay');
const settingsSpotifyNote = document.getElementById('settings-spotify-note');
const settingsConfirmBtn = document.getElementById('settings-confirm-btn');
const settingsSavedMsg = document.getElementById('settings-saved-msg');

const tabs = [tabLyrics, tabHistory, tabSettings];
const panels = [panelLyrics, panelHistory, panelSettings];

let currentPlaybackUrl = '';
let currentSongQuery = null;
let currentSettings = { platform: 'youtube_music', autoplay: true, configured: false };
let savedMsgTimer = null;

// Expose switch ARIA role when native <input type="checkbox" switch> is unsupported
if (!('switch' in HTMLInputElement.prototype)) {
  settingsAutoplayInput.setAttribute('role', 'switch');
}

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

tabs.forEach((tab, idx) => {
  tab.addEventListener('click', () => selectTab(tab));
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

function updatePlayButtonAppearance() {
  if (!currentSettings.configured) {
    playBtn.classList.add('play-btn--setup');
    playBtn.classList.remove('play-btn--spotify', 'play-btn--ytmusic');
    playBtnIcon.textContent = '⚙';
    playBtnLabel.textContent = 'Setup press to play';
    playBtn.disabled = false;
    return;
  }

  const isSpotify = currentSettings.platform === 'spotify';
  playBtn.classList.remove('play-btn--setup');
  playBtn.classList.toggle('play-btn--spotify', isSpotify);
  playBtn.classList.toggle('play-btn--ytmusic', !isSpotify);
  playBtnIcon.textContent = '▶';
  playBtn.disabled = !currentPlaybackUrl;

  if (isSpotify) {
    playBtnLabel.textContent = 'Open in Spotify';
  } else {
    playBtnLabel.textContent = currentSettings.autoplay
      ? 'Play on YouTube Music'
      : 'Open in YouTube Music';
  }
}

function syncSettingsUi(settings) {
  currentSettings = settings;
  const isSpotify = settings.platform === 'spotify';

  settingsPlatformInputs.forEach((input) => {
    input.checked = input.value === settings.platform;
  });
  settingsAutoplayInput.checked = Boolean(settings.autoplay);
  settingsAutoplayGroup.hidden = isSpotify;
  settingsSpotifyNote.hidden = !isSpotify;
  settingsConfirmBtn.hidden = Boolean(settings.configured);

  updatePlayButtonAppearance();
}

function showSavedFeedback() {
  settingsSavedMsg.hidden = false;
  clearTimeout(savedMsgTimer);
  savedMsgTimer = setTimeout(() => {
    settingsSavedMsg.hidden = true;
  }, 1800);
}

async function saveSettings({ platform, autoplay }, { showFeedback = false, returnToLyrics = false } = {}) {
  const res = await apiFetch('api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform, autoplay }),
  });
  if (!res.ok) return;
  const updated = await res.json();
  syncSettingsUi(updated);
  if (showFeedback) {
    showSavedFeedback();
  }
  if (currentSongQuery) {
    await loadSong(currentSongQuery, { switchToLyrics: returnToLyrics });
  } else if (returnToLyrics) {
    selectTab(tabLyrics);
  }
}

settingsConfirmBtn.addEventListener('click', async () => {
  const selected =
    settingsPlatformInputs.find((input) => input.checked)?.value || 'youtube_music';
  await saveSettings(
    { platform: selected, autoplay: settingsAutoplayInput.checked },
    { showFeedback: true, returnToLyrics: true }
  );
});

settingsPlatformInputs.forEach((input) => {
  input.addEventListener('change', async () => {
    if (!input.checked) return;
    await saveSettings(
      { platform: input.value, autoplay: settingsAutoplayInput.checked },
      { showFeedback: true }
    );
  });
});

settingsAutoplayInput.addEventListener('change', async () => {
  const selected =
    settingsPlatformInputs.find((input) => input.checked)?.value || 'youtube_music';
  await saveSettings(
    { platform: selected, autoplay: settingsAutoplayInput.checked },
    { showFeedback: true }
  );
});

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function renderLyrics(data) {
  currentSongQuery = {
    song: data.song || '',
    artist: data.artist || '',
    lyric: data.lyric || '',
  };

  titleEl.textContent = data.song || 'Unknown Song';
  const parts = [data.artist, data.album, formatDuration(data.durationSeconds)].filter(Boolean);
  subtitleEl.textContent = parts.join(' • ') || 'Artist unknown';

  currentPlaybackUrl = data.playbackUrl || data.youtubeMusicUrl || '';
  playBtn.disabled = !currentPlaybackUrl;
  updatePlayButtonAppearance();

  lyricsContentEl.replaceChildren();
  statusEl.hidden = true;
  lyricsSourceEl.hidden = true;

  if (!data.lyrics) {
    const msg = document.createElement('p');
    msg.className = 'empty-state';
    msg.textContent =
      'Full lyrics could not be found from public lyrics databases, but you can still open the song in your player.';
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

async function loadSong({ song, artist = '', lyric = '' }, { switchToLyrics = true } = {}) {
  if (!song) return;

  if (switchToLyrics) {
    selectTab(tabLyrics);
  }
  titleEl.textContent = song;
  subtitleEl.textContent = artist || 'Loading…';
  if (currentSettings.configured) {
    playBtn.disabled = true;
  }
  statusEl.textContent = 'Fetching complete lyrics and music link…';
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

playBtn.addEventListener('click', async () => {
  if (!currentSettings.configured) {
    selectTab(tabSettings);
    return;
  }
  if (!currentPlaybackUrl) return;
  try {
    const res = await apiFetch('api/open-music', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: currentPlaybackUrl }),
    });
    if (!res.ok) {
      window.open(currentPlaybackUrl, '_blank', 'noopener,noreferrer');
    }
  } catch {
    window.open(currentPlaybackUrl, '_blank', 'noopener,noreferrer');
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
  try {
    const settingsRes = await apiFetch('api/settings');
    if (settingsRes.ok) {
      syncSettingsUi(await settingsRes.json());
    }
  } catch {
    // Use default settings
  }

  subscribeToLiveSelection();

  const params = new URLSearchParams(window.location.search);
  const song = params.get('song');
  const artist = params.get('artist') || '';
  const lyric = params.get('lyric') || '';

  if (song) {
    await loadSong({ song, artist, lyric });
    return;
  }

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
