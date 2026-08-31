/* Nexus — floating pill top app bar + theme toggle
 * Shared header for hub / subtopics / story.
 * Mounts into #nx-header or prepends to <body>.
 * KI lives on the story FAB — not in the app bar.
 */
(function () {
  // Theme: light | dark | system — apply ASAP to avoid flash
  const THEME_KEY = 'nx-theme';
  function resolveTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyTheme(pref) {
    const mode = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.style.colorScheme = mode;
    try {
      localStorage.setItem(THEME_KEY, pref === 'system' ? 'system' : mode);
    } catch (_) {}
    return mode;
  }
  let themePref = 'dark';
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') themePref = saved;
  } catch (_) {}
  let currentTheme = applyTheme(themePref);

  const path = (location.pathname.replace(/\/+$/, '').split('/').pop() || 'nexus').toLowerCase();
  const page = path === '' || path === 'nexus' ? 'nexus' : path;
  const params = new URLSearchParams(location.search);
  const isStory = page === 'story' || page === 'story.html';
  const isSubtopic =
    page === 'category' ||
    page === 'category.html' ||
    page === 'index' ||
    page === 'index.html';
  const isHub = !isStory && !isSubtopic;

  if (isStory) document.body.classList.add('story-page');
  document.body.classList.add('has-md-top-app-bar', 'has-pill-header');

  function icon(name) {
    return `<i class="material-symbols-rounded" translate="no" aria-hidden="true">${name}</i>`;
  }

  // ── Leading ──
  let leadingHTML = '';
  if (isStory) {
    const backHref = (() => {
      const id = params.get('id') || '';
      const cat = params.get('category') || '';
      if (id || cat) {
        const q = new URLSearchParams({ id, category: cat });
        if (params.get('tagId')) q.set('tagId', params.get('tagId'));
        return '/nexus/category?' + q.toString();
      }
      return '/nexus';
    })();
    leadingHTML = `<a class="nx-icon-btn" href="${backHref}" aria-label="Zurück">${icon('arrow_back')}</a>`;
  } else if (isSubtopic) {
    leadingHTML = `<a class="nx-icon-btn" href="/nexus" aria-label="Zurück zu Themen">${icon('arrow_back')}</a>`;
  } else {
    leadingHTML = `<a class="nx-icon-btn nx-icon-btn-brand" href="/nexus" aria-label="Nexus Start">${icon('hub')}</a>`;
  }

  // ── Title ──
  const titleText = isHub
    ? 'Nexus'
    : isStory
      ? (params.get('title') || 'Story')
      : (params.get('category') || 'Themen');
  const titleSub = isHub
    ? ''
    : isStory
      ? (params.get('category') || '')
      : (params.get('tagId') ? 'Trend' : 'Überthema');

  const titleHTML = `
    <div class="nx-top-title">
      <span class="nx-top-title-main">${escapeText(titleText)}</span>
      ${titleSub ? `<span class="nx-top-title-sub">${escapeText(titleSub)}</span>` : ''}
    </div>`;

  // ── Destinations — M3 tonal filter chips style in pill ──
  const destinationsHTML = isStory
    ? ''
    : `<nav class="nx-top-destinations" aria-label="Hauptnavigation">
         <a class="nx-text-btn ${isHub ? 'is-active' : ''}" href="${isHub ? '#hub-stage' : '/nexus#hub-stage'}" data-link="topics">
           ${icon('newspaper')}
           <span class="nx-text-btn-label">Themen</span>
         </a>
         <a class="nx-text-btn" href="${isHub ? '#hub-about' : '/nexus#hub-about'}" data-link="about">
           ${icon('info')}
           <span class="nx-text-btn-label">Info</span>
         </a>
       </nav>`;

  // ── Trailing — theme toggle (+ story progress) ──
  const themeIcon = currentTheme === 'dark' ? 'light_mode' : 'dark_mode';
  const themeToggleHTML = `
      <button class="nx-icon-btn nx-theme-toggle" id="nxThemeToggle" type="button"
        aria-label="${currentTheme === 'dark' ? 'Heller Modus' : 'Dunkler Modus'}"
        title="Hell / Dunkel">
        ${icon(themeIcon)}
      </button>`;
  let trailingHTML = themeToggleHTML;
  if (isStory) {
    trailingHTML += `
      <button class="nx-icon-btn nx-h-progress" id="nxProgress" type="button" aria-label="Story-Fortschritt">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle class="track" cx="20" cy="20" r="15" />
          <circle class="fill" cx="20" cy="20" r="15" id="nxProgressRing" />
        </svg>
        <span class="nx-h-progress-num" id="nxProgressNum">0%</span>
      </button>`;
  }

  // ── Build floating pill app bar ──
  const header = document.createElement('header');
  header.className = 'nx-top-app-bar nx-pill-bar';
  header.setAttribute('role', 'banner');
  header.innerHTML = `
    <div class="nx-top-app-bar-inner">
      <div class="nx-top-leading">${leadingHTML}</div>
      ${titleHTML}
      <div class="nx-top-trailing">
        ${destinationsHTML}
        ${trailingHTML}
      </div>
    </div>
  `;

  const mount = document.getElementById('nx-header');
  if (mount) {
    mount.replaceWith(header);
  } else {
    document.body.prepend(header);
  }

  // ── Theme toggle ──
  const themeBtn = document.getElementById('nxThemeToggle');
  if (themeBtn) {
    const syncThemeBtn = (mode) => {
      const ic = themeBtn.querySelector('.material-symbols-rounded');
      if (ic) ic.textContent = mode === 'dark' ? 'light_mode' : 'dark_mode';
      themeBtn.setAttribute('aria-label', mode === 'dark' ? 'Heller Modus' : 'Dunkler Modus');
    };
    themeBtn.addEventListener('click', () => {
      currentTheme = applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
      syncThemeBtn(currentTheme);
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      try {
        if (localStorage.getItem(THEME_KEY) === 'system') {
          currentTheme = applyTheme('system');
          syncThemeBtn(currentTheme);
        }
      } catch (_) {}
    });
  }

  // ── Scroll: clay elevation on pill ──
  let lastScrolled = false;
  const onScroll = () => {
    const scrolled = window.scrollY > 8;
    if (scrolled !== lastScrolled) {
      header.classList.toggle('is-scrolled', scrolled);
      lastScrolled = scrolled;
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ── Hub section active state ──
  if (isHub) {
    const links = header.querySelectorAll('.nx-text-btn[data-link]');
    const targetMap = {
      topics: document.getElementById('hub-stage'),
      about: document.getElementById('hub-about'),
    };
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && entry.intersectionRatio > 0.3) {
          const id = entry.target.id;
          const key = id === 'hub-stage' ? 'topics' : id === 'hub-about' ? 'about' : null;
          if (!key) return;
          links.forEach((l) => l.classList.toggle('is-active', l.dataset.link === key));
        }
      });
    }, { threshold: [0.3, 0.6] });
    Object.values(targetMap).forEach((el) => el && observer.observe(el));

    links.forEach((l) => {
      l.addEventListener('click', (e) => {
        const href = l.getAttribute('href') || '';
        const hash = href.includes('#') ? href.slice(href.indexOf('#')) : '';
        if (hash && document.querySelector(hash)) {
          e.preventDefault();
          document.querySelector(hash).scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  // ── Progress API (story) ──
  if (isStory) {
    const ring = document.getElementById('nxProgressRing');
    const num = document.getElementById('nxProgressNum');
    const total = 4;
    const explored = new Set();
    const RING_LEN = 2 * Math.PI * 15;

    const update = () => {
      const pct = Math.round((explored.size / total) * 100);
      if (ring) {
        ring.style.strokeDasharray = `${RING_LEN} ${RING_LEN}`;
        ring.style.strokeDashoffset = `${RING_LEN * (1 - pct / 100)}`;
      }
      if (num) num.textContent = pct + '%';
    };
    update();

    header.setProgress = {
      markExplored(key) {
        explored.add(key);
        update();
        document.dispatchEvent(
          new CustomEvent('nexus:progress', { detail: { key, pct: explored.size / total } })
        );
      },
      reset() {
        explored.clear();
        update();
      },
      getPct() {
        return explored.size / total;
      },
    };
  }

  // ── Bottom Mobile Tab Bar ──
  const bottomNavHTML = `
    <nav class="portal-tabbar">
      <a href="/nexus" class="portal-tab ${isHub ? 'is-active' : ''}">
        <i class="material-symbols-rounded" translate="no">explore</i>
        <span>Entdecken</span>
      </a>
      <a href="/nexus" class="portal-tab ${isSubtopic ? 'is-active' : ''}">
        <i class="material-symbols-rounded" translate="no">category</i>
        <span>Themen</span>
      </a>
      <a href="#" class="portal-tab">
        <i class="material-symbols-rounded" translate="no">bookmark</i>
        <span>Merken</span>
      </a>
      <a href="#" class="portal-tab">
        <i class="material-symbols-rounded" translate="no">person</i>
        <span>Profil</span>
      </a>
    </nav>
  `;
  document.body.insertAdjacentHTML('beforeend', bottomNavHTML);

})();

function escapeText(s = '') {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
