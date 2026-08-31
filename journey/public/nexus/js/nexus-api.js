/* Nexus API Client + UI states */

const API_BASE = '/api';

const LOAD_STATES = {
  categories: {
    title: 'Themen werden zusammengestellt',
    body: 'Wir schauen uns an, worüber heute in den Nachrichten gesprochen wird.',
    compact: false,
  },
  subtopics: {
    title: 'Unterthemen werden vorbereitet',
    body: 'Gleich kannst du wählen, womit du starten möchtest.',
    compact: true,
  },
  briefing: {
    title: 'Daily Briefing entsteht',
    body: 'Kurzübersicht und Teaser zu diesem Thema aus dem aktuellen Korpus.',
    compact: true,
  },
  story: {
    title: 'Deine Story entsteht',
    body: 'Wir verbinden mehrere Quellen zu einer zusammenhängenden Erzählung.',
    compact: false,
  },
};

export function escapeHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchJson(path, opts) {
  const res = await fetch(`${API_BASE}${path}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Anfrage fehlgeschlagen (${res.status})`);
  }
  return data;
}

export async function fetchBubbles(refresh = false) {
  const q = refresh ? '?refresh=1' : '';
  return fetchJson(`/nexus/bubbles${q}`);
}

export async function fetchSubtopics(categoryId, categoryTitle, desc = '', tags = [], tagId = '') {
  const params = new URLSearchParams({
    id: categoryId,
    title: categoryTitle,
    desc,
    tags: tags.join(','),
  });
  if (tagId) params.set('tagId', tagId);
  return fetchJson(`/nexus/subtopics?${params.toString()}`);
}

export async function fetchBriefing(category, desc = '', tags = [], refresh = false) {
  const params = new URLSearchParams({ category, desc, tags: tags.join(',') });
  if (refresh) params.set('refresh', '1');
  return fetchJson(`/nexus/briefing?${params.toString()}`);
}

/** Story zum Unterthema (title/desc = gewähltes Unterthema). */
export async function fetchStory(category, title = '', desc = '', tags = [], refresh = false, tagId = '', pack = 'full') {
  const params = new URLSearchParams({
    category,
    title: title || category,
    desc,
    tags: tags.join(','),
  });
  if (refresh) params.set('refresh', '1');
  if (tagId) params.set('tagId', tagId);
  if (pack && pack !== 'full') params.set('pack', pack);
  return fetchJson(`/nexus/story?${params.toString()}`);
}

export async function fetchAssist(text, mode, segmentLabel = '') {
  const res = await fetch('/api/nexus/assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, mode, segmentLabel }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || 'Assist-Anfrage fehlgeschlagen');
  }
  return data;
}

export async function fetchTTS(input) {
  const res = await fetch('/api/nexus/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || data.message || 'TTS-Anfrage fehlgeschlagen');
  }
  return await res.blob();
}

export async function fetchChat(message, segmentContext = '', segmentLabel = '', history = []) {
  const res = await fetch('/api/nexus/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, segmentContext, segmentLabel, history }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || 'Chat-Anfrage fehlgeschlagen');
  }
  return data;
}

function synapseLoader(compact) {
  return `
    <div class="synapse-loader ${compact ? 'compact' : ''}" aria-hidden="true">
      <svg viewBox="0 0 168 96" xmlns="http://www.w3.org/2000/svg" fill="none">
        <path class="syn-trace syn-trace-1" pathLength="1" d="M26 22 Q62 22 78 48" />
        <path class="syn-trace syn-trace-2" pathLength="1" d="M26 48 L78 48" />
        <path class="syn-trace syn-trace-3" pathLength="1" d="M26 74 Q62 74 78 48" />
        <path class="syn-bridge" pathLength="1" d="M78 48 L108 48" />
        <g class="syn-source syn-source-1"><circle cx="26" cy="22" r="5.5" /></g>
        <g class="syn-source syn-source-2"><circle cx="26" cy="48" r="5.5" /></g>
        <g class="syn-source syn-source-3"><circle cx="26" cy="74" r="5.5" /></g>
        <g class="syn-target">
          <circle class="syn-core" cx="118" cy="48" r="9" />
        </g>
      </svg>
    </div>`;
}

function renderLoading(state) {
  return `
    <div class="loading-state ${state.compact ? 'compact' : ''}" role="status" aria-live="polite">
      ${synapseLoader(state.compact)}
      <p class="loading-title">${escapeHtml(state.title)}</p>
      <p class="loading-body">${escapeHtml(state.body)}</p>
      <p class="loading-foot">Einen Moment Geduld — gleich geht's weiter.</p>
    </div>`;
}

let loadingTimer = null;

export function showLoading(el, kind = 'categories') {
  if (!el) return;
  const state = LOAD_STATES[kind] || LOAD_STATES.categories;
  el.innerHTML = renderLoading(state);
  if (loadingTimer) clearInterval(loadingTimer);
  loadingTimer = null;
}

export function clearLoading() {
  if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
}

export function showError(el, message, retryFn) {
  if (!el) return;
  el.innerHTML = `
    <div class="error-state">
      <div class="error-icon" aria-hidden="true"><i class="ti ti-cloud-off"></i></div>
      <p class="error-title">Das hat leider nicht geklappt</p>
      <p class="error-body">${escapeHtml(message)}</p>
      ${retryFn ? '<button type="button" class="btn btn-tonal" data-retry>Nochmal versuchen</button>' : ''}
    </div>`;
  if (retryFn) {
    el.querySelector('[data-retry]')?.addEventListener('click', retryFn);
  }
}

export function formatSourceList(stats = {}) {
  return Object.entries(stats)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => `${name} (${count})`)
    .join(' · ');
}
