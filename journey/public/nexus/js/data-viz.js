/* Nexus — Datenjournalismus Renderer (M3)
 * Highlights + visuals: bar · donut · ranking · sparkline · bigstat · timeline ·
 * versus · scale · callout · comparison · proportional
 */

/* M3 baseline palette — primary / secondary / tertiary / error accents */
const VIZ_COLORS = [
  '#6750a4', '#625b71', '#7d5260', '#386a20',
  '#006a6a', '#8b5000', '#b3261e', '#1d192b',
];

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trendClass(t) {
  if (!t) return '';
  const s = String(t).toLowerCase();
  if (s.startsWith('+') || /steig|hoch|mehr|wachstum|up|increase|grow/i.test(s)) return 'up';
  if (s.startsWith('-') || /sink|fall|wenig|runter|down|decrease/i.test(s)) return 'down';
  return 'flat';
}

function trendIcon(d) {
  if (d === 'up') return '<i class="material-symbols-rounded" translate="no">trending_up</i>';
  if (d === 'down') return '<i class="material-symbols-rounded" translate="no">trending_down</i>';
  return '<i class="material-symbols-rounded" translate="no">trending_flat</i>';
}

function comparisonIcon(name) {
  const map = {
    field: 'stadium',
    building: 'apartment',
    people: 'group',
    car: 'directions_car',
    tree: 'park',
    ship: 'sailing',
    city: 'location_city',
    home: 'home',
    plane: 'flight',
  };
  return map[String(name || '').toLowerCase()] || 'analytics';
}

function typeLabel(type) {
  const map = {
    callout: 'Leit-Zahl',
    bigstat: 'Kennzahl',
    versus: 'Vergleich',
    comparison: 'Größenordnung',
    ranking: 'Ranking',
    timeline: 'Zeitachse',
    scale: 'Skala',
    donut: 'Anteile',
    pie: 'Anteile',
    bar: 'Verteilung',
    proportional: 'Anteil',
    sparkline: 'Verlauf',
    table: 'Tabelle',
    statpair: 'Doppel-KPI',
    meter: 'Skala',
  };
  const t = String(type || '').toLowerCase().replace(/[_-]/g, '');
  return map[t] || map[type] || 'Daten';
}

function vizHeader(title, caption, source, isEstimate, color, type) {
  return `
    <div class="dv-head">
      <div class="dv-accent" style="background:${color}"></div>
      <div>
        ${type ? `<span class="dv-type-badge">${esc(typeLabel(type))}</span>` : ''}
        ${title ? `<h3 class="dv-title">${esc(title)}</h3>` : ''}
        ${caption ? `<p class="dv-caption">${esc(caption)}</p>` : ''}
        ${source || isEstimate ? `<p class="dv-meta">${isEstimate ? '<span class="dv-est">Schätzung</span>' : ''}${source ? `<span>${esc(source)}</span>` : ''}</p>` : ''}
      </div>
    </div>`;
}


function renderHighlights(items) {
  if (!items?.length) return '';
  return `
    <div class="dv-highlights">
      ${items.map((h) => {
        const dir = trendClass(h.trend);
        const trendRaw = String(h.trend || '').trim();
        const isDirWord = /^(up|down|flat)$/i.test(trendRaw);
        const trendLabel = isDirWord ? '' : esc(trendRaw);
        return `
        <div class="dv-hl-card" style="--hl-color:${h.color || '#6ea8ff'}">
          <div class="dv-hl-value">${esc(h.value)}${h.unit ? ` <span class="dv-hl-unit">${esc(h.unit)}</span>` : ''}</div>
          ${h.trend ? `<div class="dv-hl-trend ${dir}">${trendIcon(dir)}${trendLabel ? `<span>${trendLabel}</span>` : ''}</div>` : ''}
          <div class="dv-hl-label">${esc(h.label)}</div>
          ${h.note ? `<div class="dv-hl-note">${esc(h.note)}</div>` : ''}
        </div>`;
      }).join('')}
    </div>`;
}

function renderBar(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const items = (v.items || []).slice(0, 6).filter((it) => it && it.label);
  if (!items.length) return '';
  // Support both pct (0–100) and raw value (normalized to max)
  const hasPct = items.every((it) => Number.isFinite(Number(it.pct)));
  const nums = items.map((it) => {
    if (hasPct) return Math.max(0, Math.min(100, Number(it.pct) || 0));
    return parseFloat(String(it.value ?? it.pct ?? 0).replace(',', '.')) || 0;
  });
  const maxVal = Math.max(...nums, 1);
  return `
    <section class="dv-block dv-skin-bar dv-bklit-stat" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'bar')}
      <div class="dv-bar-list">
        ${items.map((item, idx) => {
          const raw = nums[idx];
          const pct = hasPct ? raw : Math.round((raw / maxVal) * 100);
          const display = hasPct
            ? `${pct}%`
            : `${esc(item.value ?? raw)}${item.unit ? ` ${esc(item.unit)}` : ''}`;
          return `
          <div class="dv-bar-item">
            <div class="dv-bar-head">
              <span>${esc(item.label)}</span>
              <strong>${display}</strong>
            </div>
            <div class="dv-bar-track"><div class="dv-bar-fill" data-pct="${pct}"></div></div>
            ${item.note ? `<span class="dv-bar-note">${esc(item.note)}</span>` : ''}
          </div>`;
        }).join('')}
      </div>
    </section>`;
}

function renderDonut(v, i) {
  const slices = (v.items || []).slice(0, 5);
  const total = slices.reduce((s, x) => s + (Number(x.pct) || 0), 0) || 100;
  let acc = 0;
  const stops = slices.map((sl, idx) => {
    const pct = ((Number(sl.pct) || 0) / total) * 100;
    const color = sl.color || VIZ_COLORS[(i + idx) % VIZ_COLORS.length];
    const start = acc;
    acc += pct;
    return `${color} ${start}% ${acc}%`;
  }).join(', ');
  const top = slices[0];
  const topColor = top?.color || VIZ_COLORS[i % VIZ_COLORS.length];

  return `
    <section class="dv-block dv-skin-donut" style="--vc:${topColor}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, topColor, 'donut')}
      <div class="dv-donut-layout">
        <div class="dv-donut" style="background:conic-gradient(${stops || '#ccc 0 100%'})">
          <div class="dv-donut-hole">
            ${top ? `<span class="dv-donut-num">${esc(top.pct)}%</span><span class="dv-donut-lbl">${esc(top.label)}</span>` : ''}
          </div>
        </div>
        <ul class="dv-legend">
          ${slices.map((sl, idx) => `
            <li>
              <span class="dv-legend-dot" style="background:${sl.color || VIZ_COLORS[(i + idx) % VIZ_COLORS.length]}"></span>
              <span class="dv-legend-label">${esc(sl.label)}</span>
              <span class="dv-legend-value">${Number(sl.pct) || 0}%</span>
            </li>`).join('')}
        </ul>
      </div>
    </section>`;
}

function renderRanking(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const items = (v.items || []).slice(0, 8);
  const maxVal = Math.max(...items.map((x) => parseFloat(String(x.value).replace(',', '.')) || 0), 1);
  return `
    <section class="dv-block dv-skin-ranking" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'ranking')}
      <ol class="dv-ranking">
        ${items.map((item, idx) => {
          const num = parseFloat(String(item.value).replace(',', '.')) || 0;
          const width = Math.round((num / maxVal) * 100);
          return `
            <li class="dv-rank-item">
              <span class="dv-rank-num ${idx === 0 ? 'gold' : ''}">${item.rank ?? idx + 1}</span>
              <div class="dv-rank-body">
                <div class="dv-rank-head">
                  <span>${esc(item.label)}</span>
                  <span class="dv-rank-value">${esc(item.value)}${item.unit ? ` <small>${esc(item.unit)}</small>` : ''}</span>
                </div>
                <div class="dv-bar-track"><div class="dv-bar-fill" data-pct="${width}"></div></div>
              </div>
            </li>`;
        }).join('')}
      </ol>
    </section>`;
}

function renderSparkline(v, i) {
  const points = (v.points || []).map((p) => Number(p) || 0);
  if (points.length < 2) return '';
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const w = 320, h = 80, pad = 4;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const stepX = (w - pad * 2) / (points.length - 1);
  const coords = points.map((p, idx) => {
    const x = pad + idx * stepX;
    const y = h - pad - ((p - min) / range) * (h - pad * 2);
    return [x, y];
  });
  const pathD = coords.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L${coords[coords.length - 1][0].toFixed(1)},${h - pad} L${coords[0][0].toFixed(1)},${h - pad} Z`;
  const lastY = coords[coords.length - 1][1];
  const gid = `spark-${Math.random().toString(36).slice(2, 8)}`;

  return `
    <section class="dv-block dv-skin-sparkline" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'sparkline')}
      <div class="dv-spark">
        <div class="dv-spark-current">
          <span class="dv-spark-num">${esc(v.current ?? points[points.length - 1])}</span>
          ${v.unit ? `<span class="dv-spark-unit">${esc(v.unit)}</span>` : ''}
          ${v.change ? `<div class="dv-hl-trend ${trendClass(v.change)}">${trendIcon(trendClass(v.change))}${esc(v.change)}</div>` : ''}
        </div>
        <svg class="dv-spark-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
          <defs>
            <linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stop-color="${color}" stop-opacity="0.35" />
              <stop offset="100%" stop-color="${color}" stop-opacity="0" />
            </linearGradient>
          </defs>
          <path d="${areaD}" fill="url(#${gid})" />
          <path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="${coords[coords.length - 1][0].toFixed(1)}" cy="${lastY.toFixed(1)}" r="4" fill="${color}" stroke="#fff" stroke-width="2" />
        </svg>
      </div>
    </section>`;
}

function renderBigStat(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  return `
    <section class="dv-block dv-skin-bigstat" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'bigstat')}
      <div class="dv-bigstat">
        <span class="dv-bigstat-num">${esc(v.value)}</span>
        ${v.unit ? `<span class="dv-bigstat-unit">${esc(v.unit)}</span>` : ''}
      </div>
      ${v.context ? `<p class="dv-bigstat-context">${esc(v.context)}</p>` : ''}
    </section>`;
}

function renderTimeline(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const items = (v.items || []).slice(0, 6);
  return `
    <section class="dv-block dv-skin-timeline" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'timeline')}
      <ol class="dv-timeline">
        ${items.map((item) => `
          <li class="dv-timeline-item">
            <span class="dv-timeline-date">${esc(item.date)}</span>
            <div class="dv-timeline-body">
              <strong>${esc(item.label)}</strong>
              ${item.detail ? `<p>${esc(item.detail)}</p>` : ''}
            </div>
          </li>`).join('')}
      </ol>
    </section>`;
}

function renderVersus(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  return `
    <section class="dv-block dv-skin-versus" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'versus')}
      <div class="dv-versus">
        <div class="dv-versus-side">
          <span class="dv-versus-lbl">${esc(v.left?.label || '')}</span>
          <span class="dv-versus-val">${esc(v.left?.value || '')}</span>
          ${v.left?.unit ? `<span class="dv-versus-unit">${esc(v.left.unit)}</span>` : ''}
        </div>
        <div class="dv-versus-div"><span>vs</span></div>
        <div class="dv-versus-side">
          <span class="dv-versus-lbl">${esc(v.right?.label || '')}</span>
          <span class="dv-versus-val">${esc(v.right?.value || '')}</span>
          ${v.right?.unit ? `<span class="dv-versus-unit">${esc(v.right.unit)}</span>` : ''}
        </div>
      </div>
    </section>`;
}

function renderScale(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const pos = Math.min(100, Math.max(0, Number(v.position) || 50));
  return `
    <section class="dv-block dv-skin-scale" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'scale')}
      <div class="dv-scale">
        <div class="dv-scale-num">${esc(v.value)}${v.unit ? `<span>${esc(v.unit)}</span>` : ''}</div>
        <div class="dv-scale-lbl">${esc(v.label || '')}</div>
        <div class="dv-scale-track"><div class="dv-scale-marker" data-pos="${pos}" style="background:${color}"></div></div>
        <div class="dv-scale-ends"><span>${esc(v.minLabel || '')}</span><span>${esc(v.maxLabel || '')}</span></div>
      </div>
    </section>`;
}

function renderCallout(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const num = v.bigNumber || v.value || '';
  if (!num) return '';
  return `
    <section class="dv-block dv-callout dv-skin-callout dv-bklit-stat" style="--vc:${color}">
      ${vizHeader(v.title, '', v.source, v.isEstimate, color, 'callout')}
      <div class="dv-callout-inner">
        <div class="dv-callout-num">${esc(num)}${v.unit ? `<span>${esc(v.unit)}</span>` : ''}</div>
        ${v.context ? `<p>${esc(v.context)}</p>` : ''}
      </div>
    </section>`;
}

/** size analogy: value + icons (e.g. ≈ 10 Fußballfelder) */
function renderComparison(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const count = Math.min(12, Math.max(1, Number(v.count) || 1));
  const icon = comparisonIcon(v.icon);
  const icons = Array.from({ length: count }, () =>
    `<i class="material-symbols-rounded dv-comp-icon" translate="no">${icon}</i>`
  ).join('');
  return `
    <section class="dv-block dv-skin-comparison" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'comparison')}
      <div class="dv-comparison">
        <div class="dv-comparison-num">
          <span class="dv-comparison-value">${esc(v.value)}</span>
          ${v.unit ? `<span class="dv-comparison-unit">${esc(v.unit)}</span>` : ''}
        </div>
        ${v.analogy ? `<p class="dv-comparison-analogy">${esc(v.analogy)}</p>` : ''}
        <div class="dv-comparison-icons" aria-hidden="true">${icons}</div>
      </div>
    </section>`;
}

/** X of Y filled cells */
function renderProportional(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const total = Math.min(24, Math.max(1, Number(v.total) || 10));
  const filled = Math.min(total, Math.max(0, Number(v.filled) || 0));
  const cells = Array.from({ length: total }, (_, idx) =>
    `<span class="dv-prop-cell ${idx < filled ? 'is-filled' : ''}"></span>`
  ).join('');
  return `
    <section class="dv-block dv-skin-proportional" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'proportional')}
      <div class="dv-proportional">
        <div class="dv-prop-grid" style="--cols:${Math.min(total, 10)}">${cells}</div>
        <p class="dv-prop-label">
          ${esc(v.filledLabel || `${filled} von ${total}`)}
          ${v.emptyLabel ? `<span class="dv-prop-empty"> · ${esc(v.emptyLabel)}</span>` : ''}
        </p>
      </div>
    </section>`;
}

/** Compact comparison table */
function renderTable(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const cols = Array.isArray(v.columns) && v.columns.length
    ? v.columns
    : ['label', 'value'];
  const rows = (v.rows || v.items || []).slice(0, 10);
  if (!rows.length) return '';
  const headers = cols.map((c) => {
    if (typeof c === 'string') return { key: c, label: c };
    return { key: c.key || c.id, label: c.label || c.key || '' };
  });
  return `
    <section class="dv-block dv-skin-table" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'table')}
      <div class="dv-table-wrap">
        <table class="dv-table">
          <thead>
            <tr>${headers.map((h) => `<th>${esc(h.label)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows.map((row) => {
              if (Array.isArray(row)) {
                return `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`;
              }
              return `<tr>${headers.map((h) => {
                const val = row[h.key] ?? row.label ?? row.value ?? '';
                const unit = h.key === 'value' && row.unit ? ` ${row.unit}` : '';
                return `<td>${esc(val)}${esc(unit)}</td>`;
              }).join('')}</tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}

/** Two KPIs side by side with optional delta */
function renderStatPair(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const a = v.a || v.left || {};
  const b = v.b || v.right || {};
  return `
    <section class="dv-block dv-skin-statpair" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'statpair')}
      <div class="dv-statpair">
        <div class="dv-statpair-item">
          <span class="dv-statpair-val">${esc(a.value || '')}${a.unit ? `<small>${esc(a.unit)}</small>` : ''}</span>
          <span class="dv-statpair-lbl">${esc(a.label || '')}</span>
        </div>
        <div class="dv-statpair-item">
          <span class="dv-statpair-val">${esc(b.value || '')}${b.unit ? `<small>${esc(b.unit)}</small>` : ''}</span>
          <span class="dv-statpair-lbl">${esc(b.label || '')}</span>
        </div>
      </div>
      ${v.delta ? `<p class="dv-statpair-delta ${trendClass(v.delta)}">${trendIcon(trendClass(v.delta))}${esc(v.delta)}</p>` : ''}
    </section>`;
}

/* ═══ BKLIT.COM UI EXTENSIONS (Area, Gauge, Radar) ═══ */

/** Bklit Gradient Area Chart */
function renderArea(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const rawData = Array.isArray(v.data) ? v.data : Array.isArray(v.points) ? v.points : [];
  const points = rawData.map((p) => Number(p) || 0);
  const labels = Array.isArray(v.labels) ? v.labels : [];
  
  if (points.length < 2) return renderSparkline(v, i);

  const w = 380, h = 140, padX = 20, padY = 20;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const stepX = (w - padX * 2) / (points.length - 1);

  const coords = points.map((p, idx) => {
    const x = padX + idx * stepX;
    const y = h - padY - ((p - min) / range) * (h - padY * 2);
    return [x, y];
  });

  let pathD = `M ${coords[0][0]},${coords[0][1]}`;
  for (let idx = 0; idx < coords.length - 1; idx++) {
    const p0 = coords[idx];
    const p1 = coords[idx + 1];
    const cpX1 = p0[0] + (p1[0] - p0[0]) * 0.5;
    const cpY1 = p0[1];
    const cpX2 = p0[0] + (p1[0] - p0[0]) * 0.5;
    const cpY2 = p1[1];
    pathD += ` C ${cpX1},${cpY1} ${cpX2},${cpY2} ${p1[0]},${p1[1]}`;
  }

  const areaD = `${pathD} L ${coords[coords.length - 1][0]},${h - padY} L ${coords[0][0]},${h - padY} Z`;
  const gid = `bklit-area-${Math.random().toString(36).slice(2, 8)}`;
  const lastVal = points[points.length - 1];

  return `
    <section class="dv-block dv-skin-area dv-bklit-chart" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'area')}
      <div class="bklit-area-layout">
        <div class="bklit-chart-meta">
          <div class="bklit-val-main">
            <span class="bklit-big-num">${esc(v.current ?? lastVal)}</span>
            ${v.unit ? `<span class="bklit-unit">${esc(v.unit)}</span>` : ''}
          </div>
          ${v.change ? `<div class="dv-hl-trend ${trendClass(v.change)}">${trendIcon(trendClass(v.change))}${esc(v.change)}</div>` : ''}
        </div>
        <div class="bklit-svg-wrap">
          <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="bklit-svg-chart">
            <defs>
              <linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stop-color="${color}" stop-opacity="0.45" />
                <stop offset="100%" stop-color="${color}" stop-opacity="0.02" />
              </linearGradient>
            </defs>
            <line x1="${padX}" y1="${padY}" x2="${w - padX}" y2="${padY}" stroke="var(--dv-grid-stroke, rgba(255,255,255,0.18))" stroke-dasharray="3 3" />
            <line x1="${padX}" y1="${h / 2}" x2="${w - padX}" y2="${h / 2}" stroke="var(--dv-grid-stroke, rgba(255,255,255,0.18))" stroke-dasharray="3 3" />
            <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="var(--dv-grid-stroke, rgba(255,255,255,0.25))" />

            <path d="${areaD}" fill="url(#${gid})" />
            <path d="${pathD}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" />
            ${coords.map(([cx, cy], idx) => `
              <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="${color}" stroke="var(--nx-glass-bg, #0f172a)" stroke-width="2" class="bklit-dot" />
            `).join('')}
          </svg>
          ${labels.length ? `
            <div class="bklit-axis-x">
              ${labels.slice(0, 6).map((l) => `<span>${esc(l)}</span>`).join('')}
            </div>` : ''}
        </div>
      </div>
    </section>`;
}

/** Bklit Semi-Circular Gauge Meter */
function renderGauge(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const val = Number(v.value) || 0;
  const min = Number(v.min) || 0;
  const max = Number(v.max) || 100;
  const pct = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
  
  const angleDeg = -90 + pct * 180;
  const level = v.level || (pct < 0.33 ? 'low' : pct < 0.66 ? 'medium' : 'high');
  const levelClass = level === 'low' ? 'is-low' : level === 'high' ? 'is-high' : 'is-med';

  return `
    <section class="dv-block dv-skin-gauge dv-bklit-chart" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'gauge')}
      <div class="bklit-gauge-layout">
        <div class="bklit-gauge-arc-wrap">
          <svg viewBox="0 0 120 70" class="bklit-gauge-svg">
            <path d="M 10,60 A 50,50 0 0,1 110,60" fill="none" stroke="var(--dv-arc-track, rgba(255,255,255,0.2))" stroke-width="12" stroke-linecap="round" />
            <path d="M 10,60 A 50,50 0 0,1 110,60" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="157" stroke-dashoffset="${(157 * (1 - pct)).toFixed(1)}" />
          </svg>
          <div class="bklit-needle" style="transform: rotate(${angleDeg.toFixed(1)}deg)"></div>
        </div>
        <div class="bklit-gauge-num">
          <span>${esc(val)}</span>
          ${v.unit ? `<small>${esc(v.unit)}</small>` : ''}
        </div>
        ${v.label ? `<div class="bklit-gauge-badge ${levelClass}">${esc(v.label)}</div>` : ''}
        <div class="bklit-gauge-minmax">
          <span>${min}${v.unit ? esc(v.unit) : ''}</span>
          <span>${max}${v.unit ? esc(v.unit) : ''}</span>
        </div>
      </div>
    </section>`;
}

/** Bklit Multi-Attribute Spider Radar Chart */
function renderRadar(v, i) {
  const color = v.color || VIZ_COLORS[i % VIZ_COLORS.length];
  const attrs = (v.attributes || v.items || []).slice(0, 6);
  if (attrs.length < 3) return renderBar(v, i);

  const size = 180, center = 90, radius = 65;
  const total = attrs.length;

  const points = attrs.map((attr, idx) => {
    const val = Math.max(0, Math.min(100, Number(attr.value || attr.pct) || 50));
    const angle = (Math.PI * 2 / total) * idx - Math.PI / 2;
    const r = (val / 100) * radius;
    const x = center + r * Math.cos(angle);
    const y = center + r * Math.sin(angle);
    return { x, y, angle, label: attr.name || attr.label || '', val };
  });

  const polyD = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + ' Z';

  const webLevels = [0.33, 0.66, 1.0].map((level) => {
    const r = radius * level;
    return attrs.map((_, idx) => {
      const angle = (Math.PI * 2 / total) * idx - Math.PI / 2;
      return `${idx === 0 ? 'M' : 'L'} ${(center + r * Math.cos(angle)).toFixed(1)},${(center + r * Math.sin(angle)).toFixed(1)}`;
    }).join(' ') + ' Z';
  });

  return `
    <section class="dv-block dv-skin-radar dv-bklit-chart" style="--vc:${color}">
      ${vizHeader(v.title, v.caption, v.source, v.isEstimate, color, 'radar')}
      <div class="bklit-radar-layout">
        <svg viewBox="0 0 ${size} ${size}" class="bklit-radar-svg">
          ${webLevels.map((d) => `<path d="${d}" fill="none" stroke="var(--dv-grid-stroke, rgba(255,255,255,0.15))" stroke-width="1" />`).join('')}
          ${attrs.map((_, idx) => {
            const angle = (Math.PI * 2 / total) * idx - Math.PI / 2;
            const x2 = center + radius * Math.cos(angle);
            const y2 = center + radius * Math.sin(angle);
            return `<line x1="${center}" y1="${center}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--dv-grid-stroke, rgba(255,255,255,0.2))" />`;
          }).join('')}
          <path d="${polyD}" fill="${color}" fill-opacity="0.35" stroke="${color}" stroke-width="2.5" />
          ${points.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="${color}" stroke="#fff" stroke-width="1.5" />`).join('')}
        </svg>
        <ul class="bklit-radar-legend">
          ${points.map((p) => `
            <li>
              <span class="bklit-radar-attr">${esc(p.label)}</span>
              <strong>${p.val}%</strong>
            </li>
          `).join('')}
        </ul>
      </div>
    </section>`;
}

const RENDERERS = {
  area: renderArea,
  gauge: renderGauge,
  radar: renderRadar,
  spider: renderRadar,
  bar: renderBar,
  donut: renderDonut,
  ranking: renderRanking,
  sparkline: renderSparkline,
  bigstat: renderBigStat,
  timeline: renderTimeline,
  versus: renderVersus,
  scale: renderScale,
  callout: renderCallout,
  comparison: renderComparison,
  proportional: renderProportional,
  table: renderTable,
  statpair: renderStatPair,
  // aliases the LLM sometimes invents
  pie: renderDonut,
  chart: renderBar,
  number: renderCallout,
  big: renderBigStat,
  big_number: renderCallout,
  bignumber: renderCallout,
  meter: renderGauge,
  progress: renderScale,
  kpi: renderCallout,
  matrix: renderTable,
  delta: renderStatPair,
  pair: renderStatPair,
};

const WIDE_TYPES = new Set([
  'area', 'timeline', 'ranking', 'bar', 'versus', 'sparkline', 'table', 'statpair',
]);

function renderVisual(v, i) {
  if (!v) return '';
  const rawType = v.type || v.key || v.kind || 'callout';
  const type = String(rawType).toLowerCase().replace(/[_-]/g, '');
  const fn =
    RENDERERS[rawType] ||
    RENDERERS[type] ||
    (type === 'bignumber' || type === 'bignum' ? renderCallout : null) ||
    renderBar;

  // Data normalization for LLM variations
  let normalized = { ...v, type };

  if ((type === 'bar' || type === 'donut' || type === 'pie') && !normalized.items) {
    if (Array.isArray(normalized.data)) {
      normalized.items = normalized.data.map((item, idx) => {
        if (typeof item === 'object' && item !== null) {
          return { label: item.label || item.name || `Punkt ${idx + 1}`, pct: item.pct ?? item.value ?? 50 };
        }
        return { label: `Wert ${idx + 1}`, pct: Number(item) || 0 };
      });
    }
  }

  if ((type === 'radar' || type === 'spider') && !normalized.attributes) {
    if (Array.isArray(normalized.items)) {
      normalized.attributes = normalized.items.map((it) => ({
        name: it.name || it.label || 'Kriterium',
        value: it.value ?? it.pct ?? 50,
      }));
    } else if (Array.isArray(normalized.data)) {
      normalized.attributes = normalized.data.map((val, idx) => ({
        name: `Faktor ${idx + 1}`,
        value: Number(val) || 50,
      }));
    }
  }

  if (type === 'area' && !normalized.data) {
    if (Array.isArray(normalized.items)) {
      normalized.data = normalized.items.map((it) => Number(it.value ?? it.pct ?? it) || 0);
    }
  }

  if (fn === renderCallout && normalized.value && !normalized.bigNumber) {
    normalized.bigNumber = normalized.value;
  }
  if (fn === renderBigStat && normalized.bigNumber && !normalized.value) {
    normalized.value = normalized.bigNumber;
  }

  return fn(normalized, i);
}

/**
 * Sanitize daten segment for display.
 * NEVER invent area/gauge/radar charts — those were producing nonsense.
 * Story-driven layout: callout + real comparisons + sourced table only.
 * Rebuilds minimal visuals from highlights when API left visuals empty.
 */
export function normalizeDatenSegment(seg = {}) {
  const BANNED = new Set(['gauge', 'meter', 'radar', 'spider', 'area', 'sparkline', 'proportional']);
  const HL_COLORS = ['#0284c7', '#6d28d9', '#0d9488', '#b45309', '#be123c'];

  const JUNK_RE = /urheberrecht|artikel\s*anh|cookie|newsletter|datenschutz|impressum|javascript|lesen\s*sie|hinzufügen|minuten\s*$/i;
  const bagOfWords = (label) => {
    const words = String(label || '').trim().split(/\s+/);
    if (words.length < 6) return false;
    if (/[—–,:().]/.test(label)) return false;
    const func = words.filter((w) =>
      /^(der|die|das|und|oder|von|im|in|bei|mit|nur|bis|ist|sind|als|auf|für|an|zu|ziel|anteil)$/i.test(w)
    ).length;
    return func === 0;
  };
  const highlights = (seg.highlights || seg.stats || [])
    .filter((h) => {
      if (!h || !String(h.value || '').trim()) return false;
      const label = String(h.label || '').trim();
      if (label.length < 6) return false;
      if (JUNK_RE.test(label)) return false;
      if (bagOfWords(label)) return false;
      // drop pure date-like or leading-zero junk
      if (/^0\d+$/.test(String(h.value)) && (h.unit === '%' || !h.unit)) return false;
      return true;
    })
    .slice(0, 4)
    .map((h, i) => ({
      ...h,
      color: h.color || HL_COLORS[i % HL_COLORS.length],
    }));

  let visuals = (Array.isArray(seg.visuals) ? [...seg.visuals] : []).filter((v) => {
    if (!v) return false;
    const t = String(v.type || '').toLowerCase().replace(/[_-]/g, '');
    if (!t || BANNED.has(t)) return false;
    // Drop empty shells
    if (['callout', 'bigstat', 'kpi', 'number'].includes(t) && !(v.bigNumber || v.value)) return false;
    if (t === 'bar' || t === 'donut' || t === 'pie' || t === 'ranking') {
      if (!Array.isArray(v.items) || v.items.length < 1) return false;
    }
    if (t === 'table' && !(Array.isArray(v.rows) || Array.isArray(v.items))) return false;
    if ((t === 'versus' || t === 'statpair') && !(v.left || v.a) && !(v.right || v.b)) return false;
    return true;
  });

  if (
    Array.isArray(seg.bars) &&
    seg.bars.length >= 2 &&
    !visuals.some((v) => String(v.type).toLowerCase() === 'bar') &&
    seg.bars.every((b) => b && b.label && Number(b.pct) >= 0 && Number(b.pct) <= 100)
  ) {
    visuals.push({ type: 'bar', title: seg.chartTitle || 'Verteilung', items: seg.bars, color: HL_COLORS[1] });
  }

  // Client-side rebuild if server left us empty but highlights exist
  if (!visuals.length && highlights.length) {
    const top = highlights[0];
    visuals.push({
      type: 'callout',
      title: 'Leitkennzahl der Story',
      bigNumber: top.value,
      unit: top.unit || '',
      context: top.label,
      source: top.note || '',
      color: top.color || HL_COLORS[0],
      featured: true,
    });
    // same-unit versus
    const u0 = String(top.unit || '').toLowerCase();
    const peer = highlights.find(
      (h, i) => i > 0 && u0 && String(h.unit || '').toLowerCase() === u0
    );
    if (peer) {
      visuals.push({
        type: 'versus',
        title: 'Im Vergleich',
        left: { label: top.label, value: top.value, unit: top.unit || '' },
        right: { label: peer.label, value: peer.value, unit: peer.unit || '' },
        color: HL_COLORS[1],
      });
    }
    if (highlights.length >= 2) {
      visuals.push({
        type: 'table',
        title: 'Belegte Datenpunkte',
        columns: [
          { key: 'label', label: 'Aussage' },
          { key: 'value', label: 'Wert' },
          { key: 'source', label: 'Quelle' },
        ],
        rows: highlights.map((h) => ({
          label: h.label,
          value: `${h.value}${h.unit ? ` ${h.unit}` : ''}`,
          source: h.note || '—',
        })),
        color: HL_COLORS[2],
      });
    }
  }

  // Prefer callout first for storytelling
  visuals.sort((a, b) => {
    const rank = (t) => {
      const x = String(t || '').toLowerCase();
      if (x === 'callout' || x === 'bigstat') return 0;
      if (x === 'versus' || x === 'statpair' || x === 'ranking' || x === 'bar') return 1;
      if (x === 'table') return 2;
      return 3;
    };
    return rank(a.type) - rank(b.type);
  });

  // Cap: few strong visuals beat a noisy dashboard
  visuals = visuals.slice(0, 3).map((v, i) => ({
    ...v,
    featured: i === 0 || Boolean(v.featured),
  }));

  // Ensure only one featured
  let sawFeatured = false;
  visuals = visuals.map((v) => {
    if (v.featured && !sawFeatured) {
      sawFeatured = true;
      return v;
    }
    return { ...v, featured: false };
  });
  if (!sawFeatured && visuals[0]) visuals[0].featured = true;

  return {
    headline: seg.headline || 'Was die Zahlen zur Story sagen',
    intro: seg.intro || '',
    highlights,
    visuals,
    sourceNote: seg.sourceNote || '',
  };
}

export function renderDatenBody(theme) {
  const data = normalizeDatenSegment(theme);
  const highlights = data.highlights || [];
  const visuals = (data.visuals || []).map((v, i) => ({
    ...v,
    featured: v.featured ?? i === 0,
    color: v.color || VIZ_COLORS[i % VIZ_COLORS.length],
  }));

  const featured = visuals.find((v) => v.featured) || visuals[0];
  const rest = featured ? visuals.filter((v) => v !== featured) : visuals;

  const featuredHtml = featured
    ? `<div class="daten-hero-cell">${renderVisual({ ...featured, featured: true }, 0)}</div>`
    : '';

  const cellsHtml = rest
    .map((v, i) => {
      const html = renderVisual(v, i + 1);
      if (!html) return '';
      const t = String(v.type || '').toLowerCase().replace(/[_-]/g, '');
      const wide =
        WIDE_TYPES.has(t) ||
        WIDE_TYPES.has(String(v.type || '').toLowerCase()) ||
        (t === 'proportional' && Number(v.total) > 12) ||
        t === 'timeline' ||
        t === 'table' ||
        t === 'area';
      const tall = t === 'ranking' || t === 'donut' || t === 'radar';
      return `<div class="dv-cell${wide ? ' dv-cell--wide' : ''}${tall ? ' dv-cell--tall' : ''} dv-cell--${esc(t)}">${html}</div>`;
    })
    .filter(Boolean)
    .join('');

  const emptyState =
    !highlights.length && !visuals.length
      ? `<section class="daten-section daten-section--empty" aria-label="Keine Kennzahlen">
          <p class="daten-empty-text">In den vorliegenden Quellen wurden keine belastbaren Kennzahlen gefunden. Der Datenbereich bleibt bewusst schlank — die Einordnung steht in News und Hintergrund.</p>
        </section>`
      : '';

  return `
    <div class="daten-dashboard daten-briefing-wrapper daten-story-mode">
      <header class="daten-briefing-header">
        <div class="daten-briefing-badge">
          <span class="pulse-dot"></span>
          <span class="badge-kicker">DATEN ZUR STORY</span>
        </div>
        <h2 class="daten-briefing-headline">${esc(data.headline || 'Was die Zahlen zur Story sagen')}</h2>
        ${data.intro ? `
          <div class="daten-briefing-intro-box">
            <i class="material-symbols-rounded" translate="no">analytics</i>
            <p class="daten-intro-text">${esc(data.intro)}</p>
          </div>` : ''}
      </header>

      ${highlights.length ? `
        <section class="daten-section daten-section--kpi" aria-label="Schlüsselzahlen">
          <div class="daten-section-head">
            <span class="section-tag">KERNZAHLEN AUS DEN QUELLEN</span>
          </div>
          ${renderHighlights(highlights)}
        </section>` : ''}

      ${featuredHtml ? `
        <section class="daten-section daten-section--hero" aria-label="Leitkennzahl">
          <div class="daten-section-head">
            <span class="section-tag">LEITKENNZAHL</span>
          </div>
          ${featuredHtml}
        </section>` : ''}

      ${cellsHtml ? `
        <section class="daten-section daten-section--grid" aria-label="Einordnung">
          <div class="daten-section-head">
            <span class="section-tag">EINORDNUNG &amp; NACHWEIS</span>
          </div>
          <div class="dv-dash-grid dv-dash-grid--briefing dv-dash-grid--story">${cellsHtml}</div>
        </section>` : ''}

      ${emptyState}

      ${data.sourceNote ? `
        <footer class="daten-briefing-footer">
          <i class="material-symbols-rounded" translate="no">verified</i>
          <p class="daten-source-note"><strong>Datenbasis:</strong> ${esc(data.sourceNote)}</p>
        </footer>` : ''}
    </div>`;
}

export function initDatenAnimations(root) {
  if (!root) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('.dv-bar-fill').forEach((bar) => {
    if (reduce) { bar.style.width = `${bar.dataset.pct || 0}%`; return; }
    requestAnimationFrame(() => { bar.style.width = `${bar.dataset.pct || 0}%`; });
  });
  root.querySelectorAll('.dv-scale-marker').forEach((m) => {
    if (reduce) { m.style.left = `${m.dataset.pos || 50}%`; return; }
    requestAnimationFrame(() => { m.style.left = `${m.dataset.pos || 50}%`; });
  });
}
