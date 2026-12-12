// Cumul de l'année : courbe de l'année en cours (jusqu'à aujourd'hui) contre
// l'année précédente complète, de janvier à décembre. Sport au choix :
// course (km), vélo (km) ou HIIT (temps). Affiché dans le Journal.
import { state, getMeta } from '../db.js';
import { fromKey, fmtDayMonth, fmtKm, MOIS } from '../dates.js';
import { esc } from '../ui/components.js';

const BIKE = new Set(['Ride', 'VirtualRide', 'EBikeRide', 'MountainBikeRide', 'EMountainBikeRide', 'GravelRide', 'Velomobile', 'Handcycle']);
const HIIT = new Set(['HighIntensityIntervalTraining', 'Crossfit']);

const fmtH = (sec) => {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
};

const SPORTS = {
  run: { label: '🏃 Course', cls: 'run', color: 'var(--run)', fmt: (v) => `${fmtKm(v)} km`, axis: (v) => `${Math.round(v)}` },
  bike: { label: '🚴 Vélo', cls: 'bike', color: 'var(--done)', fmt: (v) => `${fmtKm(v)} km`, axis: (v) => `${Math.round(v)}` },
  hiit: { label: '🔥 HIIT', cls: 'flame', color: 'var(--flame)', fmt: fmtH, axis: (v) => `${String(Math.round(v / 360) / 10).replace('.', ',')} h`, unit: 3600 },
};

let sport = 'run';

/** Valeur par jour ('YYYY-MM-DD' → km ou secondes) pour le sport choisi. */
function dailyValues(kind) {
  const ignored = new Set(getMeta('stravaIgnored', []));
  const out = new Map();
  const add = (k, v) => { if (v) out.set(k, (out.get(k) || 0) + v); };
  if (kind === 'run') {
    // Même règle que le calendrier : séances faites + sorties Strava non rattachées.
    const linked = new Set();
    for (const s of state.sessions.values()) {
      if (s.stravaId) linked.add(s.stravaId);
      if (s.kind === 'run' && s.status === 'done') add(s.date, Number(s.km) || 0);
    }
    for (const a of state.activities.values()) {
      if (a.run && !linked.has(a.id) && !ignored.has(a.id)) add(a.date, a.km);
    }
  } else {
    const types = kind === 'bike' ? BIKE : HIIT;
    for (const a of state.activities.values()) {
      if (!types.has(a.sport) || ignored.has(a.id)) continue;
      add(a.date, kind === 'bike' ? a.km : (a.moving || a.elapsed || 0));
    }
  }
  return out;
}

const daysIn = (y) => (new Date(y, 1, 29).getMonth() === 1 ? 366 : 365);
const dayIndex = (k) => {
  const d = fromKey(k);
  return Math.round((d - new Date(d.getFullYear(), 0, 1, 12)) / 86400000);
};

/** Cumul jour par jour de l'année y (jusqu'à l'index `until` inclus). */
function cumul(values, y, until) {
  const n = daysIn(y);
  const arr = [];
  let t = 0;
  for (let i = 0; i <= Math.min(until, n - 1); i++) {
    const d = new Date(y, 0, 1 + i, 12);
    const k = `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    t += values.get(k) || 0;
    arr.push({ k, v: t });
  }
  return arr;
}

const W = 320;
const H = 170;
const PAD = { l: 34, r: 12, t: 12, b: 22 };

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

let last = null; // données du dernier rendu, pour l'info-bulle

export function yearCompareHtml(today) {
  const y = Number(today.slice(0, 4));
  const S = SPORTS[sport];
  const vals = dailyValues(sport);
  const idx = dayIndex(today);
  const cur = cumul(vals, y, idx);
  const prev = cumul(vals, y - 1, 366);
  // Même date l'an dernier (29 févr. → 28 févr.).
  const prevSame = prev[Math.min(idx, prev.length - 1)];
  const curNow = cur[cur.length - 1].v;
  const prevTot = prev[prev.length - 1].v;
  const delta = curNow - prevSame.v;
  const pct = prevSame.v ? Math.round((delta / prevSame.v) * 100) : null;

  const unit = S.unit || 1;
  const top = niceMax((Math.max(curNow, prevTot) * 1.04) / unit) * unit;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xOf = (i, n) => PAD.l + (i / (n - 1)) * plotW;
  const yOf = (v) => PAD.t + plotH - (v / top) * plotH;
  const path = (arr, n) => arr.map((p, i) => `${i ? 'L' : 'M'}${xOf(i, n).toFixed(1)},${yOf(p.v).toFixed(1)}`).join(' ');

  const nCur = daysIn(y);
  const nPrev = daysIn(y - 1);
  const grid = [0.25, 0.5, 0.75, 1].map((f) => {
    const v = top * f;
    return `<line class="ch-grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${yOf(v).toFixed(1)}" y2="${yOf(v).toFixed(1)}"/>
      <text class="ch-ylab" x="${PAD.l - 6}" y="${(yOf(v) + 3).toFixed(1)}" text-anchor="end">${esc(S.axis(v))}</text>`;
  }).join('');
  const months = MOIS.map((m, i) => {
    const di = Math.round((new Date(y, i, 15, 12) - new Date(y, 0, 1, 12)) / 86400000);
    return `<text class="ch-xlab" x="${xOf(di, nCur).toFixed(1)}" y="${H - 6}" text-anchor="middle">${m.slice(0, 1).toUpperCase()}</text>`;
  }).join('');
  const lastPt = cur[cur.length - 1];
  const hasData = curNow > 0 || prevTot > 0;

  last = { y, cur, prev, nCur, nPrev, fmt: S.fmt, xOf, yOf };

  const deltaTxt = prevSame.v || curNow
    ? `<em class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '↑' : '↓'} ${S.fmt(Math.abs(delta))}${pct != null ? ` (${delta >= 0 ? '+' : '−'}${Math.abs(pct)} %)` : ''}</em>`
    : '<em>&nbsp;</em>';

  return `
    <h2 class="section-title">Cumul de l'année</h2>
    <div class="card yc">
      <div class="seg ${S.cls}" style="margin:0 0 10px">${Object.entries(SPORTS).map(([k, s]) =>
        `<button data-act="ysport" data-v="${k}" class="${k === sport ? 'on' : ''}">${s.label}</button>`).join('')}</div>
      <div class="yc-vals">
        <div><small>${y} au ${fmtDayMonth(today)}</small><b style="color:${S.color}">${S.fmt(curNow)}</b>${deltaTxt}</div>
        <div><small>${y - 1} au ${fmtDayMonth(prevSame.k)}</small><b>${S.fmt(prevSame.v)}</b><em>&nbsp;</em></div>
        <div><small>Total ${y - 1}</small><b>${S.fmt(prevTot)}</b><em>&nbsp;</em></div>
      </div>
      ${hasData ? `<div class="chart yc-chart">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumul ${y} comparé à ${y - 1}">
          ${grid}${months}
          <path class="ch-line yc-prev" d="${path(prev, nPrev)}"/>
          <path class="ch-line" style="stroke:${S.color}" d="${path(cur, nCur)}"/>
          <circle class="ch-last" cx="${xOf(cur.length - 1, nCur).toFixed(1)}" cy="${yOf(lastPt.v).toFixed(1)}" r="4.5" style="fill:${S.color}"/>
          <line class="ch-xhair" x1="0" x2="0" y1="${PAD.t}" y2="${PAD.t + plotH}" visibility="hidden"/>
        </svg>
        <div class="ch-tip" hidden></div>
      </div>
      <div class="yc-legend"><span><i style="background:${S.color}"></i>${y}</span><span><i class="prev"></i>${y - 1}</span></div>`
    : '<div class="chart-empty"><span>Pas encore de données pour ce sport</span></div>'}
    </div>`;
}

/** Info-bulle : touche le graphique pour lire les deux cumuls à une date. */
export function attachYearCompare(root) {
  const el = root.querySelector('.yc-chart');
  if (!el || !last) return;
  const { y, cur, prev, nCur, nPrev, fmt, xOf } = last;
  const svg = el.querySelector('svg');
  const tip = el.querySelector('.ch-tip');
  const xh = el.querySelector('.ch-xhair');
  const show = (clientX) => {
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(nCur - 1, Math.round(((vx - PAD.l) / (W - PAD.l - PAD.r)) * (nCur - 1))));
    const px = xOf(i, nCur);
    const day = new Date(y, 0, 1 + i, 12);
    const label = `${day.getDate()} ${MOIS[day.getMonth()]}`;
    const c = cur[i];
    const p = prev[Math.min(Math.round((i / (nCur - 1)) * (nPrev - 1)), prev.length - 1)];
    xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.setAttribute('visibility', 'visible');
    tip.innerHTML = `${label} · ${c ? `<b>${esc(fmt(c.v))}</b>` : '—'} <span class="muted">vs ${esc(fmt(p.v))}</span>`;
    tip.hidden = false;
    const left = (px / W) * r.width;
    tip.style.left = `${Math.min(Math.max(left, 80), r.width - 80)}px`;
  };
  const hide = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); };
  el.addEventListener('pointermove', (e) => show(e.clientX));
  el.addEventListener('pointerdown', (e) => show(e.clientX));
  el.addEventListener('pointerleave', hide);
}

export function setYearSport(v) {
  if (SPORTS[v]) sport = v;
}
