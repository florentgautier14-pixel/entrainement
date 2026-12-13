// Forme : sommeil, récupération (VFC, FC repos), activité (pas, étages), VO2max,
// sur 4 semaines / 6 mois / 1 an. + synthèse pour l'accueil.
import { todayKey, addDays, mondayOf, fmtDayMonth } from '../dates.js';
import { METRICS, periodStats, weekly, latest, hrvStatus, hrvBand, trendClass, fmtDelta, fmtHours } from '../health/stats.js';
import { isHealthConnected, getIntervals, syncHealth, isHealthSyncing } from '../health/intervals.js';
import { chart, attachTooltips } from '../ui/chart.js';
import { esc, refresh, toast } from '../ui/components.js';
import { ago } from './perfs.js';
import { loadStatus, weeklyLoads, readiness } from '../readiness.js';
import { bedtimeFor, methodText, TARGET_SCORE, FALL_ASLEEP_MIN, recentNights } from '../health/sleep.js';

const PERIODS = [[28, '4 sem.'], [182, '6 mois'], [365, '1 an']];
let period = 28;

const SECTIONS = [
  { title: 'Récupération', keys: ['hrv', 'restingHR'] },
  { title: 'Sommeil', keys: ['sleepScore', 'sleepSecs'] },
  { title: 'Activité', keys: ['steps', 'floorsClimbed'] },
  { title: 'Condition', keys: ['vo2max'] },
];


const fmtVal = (key, v) => (v == null ? '—' : `${METRICS[key].fmt(v)}${METRICS[key].unit}`);

function relDay(date, today) {
  if (date === today) return 'aujourd’hui';
  if (date === addDays(today, -1)) return 'hier';
  return fmtDayMonth(date);
}

// ---------- Écran Forme ----------

function metricCard(key, today, registry) {
  const m = METRICS[key];
  const st = periodStats(key, today, period);
  const isWeekly = period > 31;
  const pts = isWeekly ? weekly(st.cur) : st.cur;
  const from = isWeekly ? mondayOf(st.from) : st.from;
  const last = latest(key, today, key === 'vo2max' ? 90 : 3);
  const band = key === 'hrv' ? hrvBand(today) : null;
  const status = key === 'hrv' ? hrvStatus(today) : null;

  const c = chart({
    points: pts, from, to: today, color: m.color, bars: !!m.bars, band,
    step: isWeekly ? 7 : 1, fmt: (v) => fmtVal(key, v), height: 120,
    axisFmt: (v) => (key === 'steps' && v >= 1000 ? `${String(Math.round(v / 100) / 10).replace('.', ',')}k` : String(m.fmt(v))),
  });
  if (c.data) registry.push(c.data);

  return `<div class="card metric">
    <div class="mt-head">
      <span class="mt-ico">${m.icon}</span><b>${m.label}</b>
      ${status ? `<span class="tag ${status.cls}">${status.label}</span>` : ''}
    </div>
    <div class="mt-vals">
      <div><small>Dernière</small><b>${last ? fmtVal(key, last.v) : '—'}</b><small>${last ? relDay(last.date, today) : ''}</small></div>
      <div><small>Moyenne ${PERIODS.find((p) => p[0] === period)[1]}</small><b>${fmtVal(key, st.avg)}</b><small>${pts.length ? `${st.cur.length} jours` : ''}</small></div>
      <div><small>vs période préc.</small><b class="trend ${trendClass(key, st.delta)}">${st.delta == null ? '—' : fmtDelta(key, st.delta)}</b></div>
    </div>
    ${c.html}
    ${band ? `<p class="mt-note">Zone ombrée : ta zone normale de VFC (60 derniers jours)${isWeekly ? ' · moyenne par semaine' : ''}</p>` : isWeekly ? '<p class="mt-note">Moyenne par semaine</p>' : ''}
  </div>`;
}

export function render(el) {
  const today = todayKey();
  const connected = isHealthConnected();
  const s = getIntervals();
  const registry = [];

  function bedtimeCard(day) {
    // Ce soir si c'est un soir de semaine, sinon dimanche soir prochain.
    let d = day;
    while (!bedtimeFor(d)) d = addDays(d, 1);
    const b = bedtimeFor(d);
    const nights = recentNights(day, 30);
    const good = nights.filter((n) => n.score >= TARGET_SCORE).length;
    return `<div class="card bed-card">
      <div class="bc-head"><span>🌙</span><b>Coucher en semaine</b></div>
      <div class="bc-main">
        <div><small>${d === day ? 'Ce soir' : 'Dimanche soir'}</small><b>${b.bed}</b></div>
        <div><small>Lever</small><b>${b.wake}</b></div>
        <div><small>Sommeil visé</small><b>${b.sleep}</b></div>
      </div>
      <p class="mt-note">Objectif : score de sommeil ≥ ${TARGET_SCORE}. Durée visée : ${methodText(b)}, + ${FALL_ASLEEP_MIN} min pour t'endormir. Sur les 30 dernières nuits : ${good} à ≥ ${TARGET_SCORE}. L'heure de lever se règle dans ⚙️.</p>
    </div>`;
  }

  /** Charge d'entraînement (effort relatif Strava) : 12 dernières semaines + ratio aigu / chronique. */
  function loadCard(day) {
    const st = loadStatus(day);
    const pts = weeklyLoads(day, 12);
    if (!pts.some((p) => p.v)) return '';
    const c = chart({ points: pts, from: pts[0].date, to: day, color: 'var(--flame)', bars: true, step: 7, fmt: (v) => String(Math.round(v)), height: 110 });
    if (c.data) registry.push(c.data);
    const r = st.ratio;
    const cls = r == null ? '' : r > 1.5 ? 'bad' : r > 1.3 ? 'warn' : r < 0.8 ? '' : 'good';
    const txt = r == null ? '—' : `×${r.toFixed(2).replace('.', ',')}`;
    return `<h2 class="section-title">Charge d'entraînement</h2>
    <div class="card metric">
      <div class="mt-vals">
        <div><small>7 derniers jours</small><b>${st.acute}</b></div>
        <div><small>Moy. 4 sem. préc.</small><b>${st.chronic}</b></div>
        <div><small>Ratio</small><b class="trend ${cls}">${txt}</b></div>
      </div>
      ${c.html}
      <p class="mt-note">Effort relatif Strava par semaine (course, vélo, HIIT). Ratio idéal entre 0,8 et 1,3 ; au-delà de 1,5 le risque de blessure augmente.</p>
    </div>`;
  }

  function readyCard(day) {
    const r = readiness(day);
    if (r.level === 'unknown') return '';
    return `<div class="card ready-card ${r.level}"><b>${r.icon} ${r.label}</b><span>${esc(r.advice)}</span>
      <div class="ready-list">${r.reasons.map((x) => `<div class="rl ${x.level}"><span>${x.icon}</span><span>${esc(x.text)}</span></div>`).join('')}</div></div>`;
  }

  const body = SECTIONS.map((sec) => `
    <h2 class="section-title">${sec.title}</h2>
    ${sec.keys.map((k) => metricCard(k, today, registry)).join('')}`).join('');

  el.innerHTML = `
    <div class="wk-head">
      <a class="icon-btn" href="#/" aria-label="Retour">‹</a>
      <div class="wk-title"><b>Forme</b><small>${connected ? `Garmin via Intervals.icu · ${isHealthSyncing() ? 'synchro…' : ago(s.lastSync)}` : 'Non connecté'}</small></div>
      ${connected ? `<button class="icon-btn" data-act="sync" aria-label="Synchroniser" ${isHealthSyncing() ? 'disabled' : ''}>↻</button>` : '<span style="width:42px"></span>'}
    </div>
    ${connected ? '' : `<a class="card connect-card" href="#/reglages"><div class="sess-ico">⌚</div><div class="sess-main"><b>Connecte Intervals.icu</b><div class="sess-detail">Pour récupérer sommeil, VFC, FC repos, pas, étages et VO2max de ta montre Garmin.</div></div></a>`}
    ${s.lastError ? `<p class="hint warn">⚠️ ${esc(s.lastError)}</p>` : ''}
    ${readyCard(today)}
    ${connected ? bedtimeCard(today) : ''}
    <div class="seg run" style="margin:4px 0 0">${PERIODS.map(([d, l]) => `<button data-act="period" data-v="${d}" class="${period === d ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${body}
    ${loadCard(today)}
    <p class="hint">Touche un graphique pour lire une valeur.</p>
  `;

  attachTooltips(el, registry);

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'period') { period = Number(b.dataset.v); return refresh(); }
    if (b.dataset.act === 'sync') {
      const p = syncHealth();
      refresh();
      const r = await p;
      toast(r.error || `Forme à jour ✓ (${r.count} jours)`);
      refresh();
    }
  });
}

// ---------- Synthèse pour l'accueil (v5.4) : chaque score coloré bon / moyen / à surveiller ----------

const LEVEL_WORD = { good: 'Bon', mid: 'Moyen', bad: 'À surveiller' };

/** Niveau d'un score : par rapport à des repères connus (sommeil) ou à tes propres moyennes. */
function levelOf(key, v, today) {
  if (v == null) return { level: '', word: '' };
  const avg28 = (k, end) => periodStats(k, end, 28).avg;
  const yest = addDays(today, -1);
  const ratio = (k) => { const a = avg28(k, addDays(yest, -1)); return a ? v / a : null; };
  const delta = (k, end) => { const a = avg28(k, addDays(end, -1)); return a == null ? null : v - a; };
  switch (key) {
    case 'sleepScore':
      // Échelle Garmin : 90+ excellent, 80-89 bon, 60-79 moyen, < 60 mauvais.
      return v >= 90 ? { level: 'good', word: 'Excellent' } : v >= 80 ? { level: 'good', word: 'Bon' } : v >= 60 ? { level: 'mid', word: 'Moyen' } : { level: 'bad', word: 'Mauvais' };
    case 'sleepSecs': {
      const d = delta('sleepSecs', today);
      const word = d == null ? '' : `${fmtDelta('sleepSecs', d)} vs moy.`;
      return { level: v >= 7.25 * 3600 ? 'good' : v >= 6.5 * 3600 ? 'mid' : 'bad', word };
    }
    case 'hrv': {
      const st = hrvStatus(today);
      if (st.status === 'equilibree') return { level: 'good', word: 'Équilibrée' };
      if (st.status === 'haute') return { level: 'good', word: 'Haute' };
      if (st.status === 'basse') return { level: 'bad', word: 'Sous ta zone' };
      const r = ratio('hrv');
      return { level: r == null ? '' : r >= 0.95 ? 'good' : r >= 0.88 ? 'mid' : 'bad', word: 'Calibrage' };
    }
    case 'restingHR': {
      const d = delta('restingHR', yest);
      if (d == null) return { level: '', word: '' };
      return { level: d <= 1 ? 'good' : d <= 3 ? 'mid' : 'bad', word: fmtDelta('restingHR', Math.round(d)) };
    }
    case 'steps':
    case 'floorsClimbed': {
      const r = ratio(key);
      const d = delta(key, yest);
      const ok = key === 'steps' ? v >= 10000 : false;
      return { level: r == null ? (ok ? 'good' : '') : ok || r >= 0.9 ? 'good' : r >= 0.6 ? 'mid' : 'bad', word: d == null ? '' : fmtDelta(key, Math.round(d)) };
    }
    case 'vo2max': {
      const prev = latest('vo2max', addDays(today, -90), 30);
      const d = prev ? v - prev.v : null;
      if (d == null) return { level: 'good', word: '' };
      return { level: d >= -0.5 ? 'good' : d >= -1.5 ? 'mid' : 'bad', word: Math.abs(d) < 0.5 ? 'stable' : `${fmtDelta('vo2max', d)} / 3 mois` };
    }
    default: return { level: '', word: '' };
  }
}

function tile(key, today, point, value, wide = '') {
  const m = METRICS[key];
  const { level, word } = point ? levelOf(key, point.v, today) : { level: '', word: 'en attente' };
  return `<div class="ft ${wide} ${level ? `lv-${level}` : 'lv-none'}" title="${level ? LEVEL_WORD[level] : ''}">
    <span class="ft-l">${m.icon} ${m.short}</span>
    <b>${value}</b>
    <small>${word || '&nbsp;'}</small>
  </div>`;
}

export function summaryCard(today) {
  if (!isHealthConnected()) {
    return `<a class="card forme-card forme-connect" href="#/reglages">⌚ Connecte Intervals.icu (Garmin) : sommeil, VFC, FC repos, pas, étages, VO2max →</a>`;
  }

  // 🌙 Cette nuit : rattachée au jour du réveil (aujourd'hui). Pas de repli sur la nuit d'avant.
  const sleep = latest('sleepScore', today, 0);
  const dur = latest('sleepSecs', today, 0);
  const hrv = latest('hrv', today, 0);
  // 📅 Hier : journée complète.
  const yest = addDays(today, -1);
  const rhr = latest('restingHR', yest, 0);
  const steps = latest('steps', yest, 0);
  const floors = latest('floorsClimbed', yest, 0);
  const vo2 = latest('vo2max', today, 90);
  const u = (t) => `<span class="u">${t}</span>`;

  const tiles = [
    ['sleepScore', sleep, sleep && METRICS.sleepScore.fmt(sleep.v)],
    ['sleepSecs', dur, dur && fmtHours(dur.v)],
    ['hrv', hrv, hrv && `${METRICS.hrv.fmt(hrv.v)}${u(' ms')}`],
    ['restingHR', rhr, rhr && `${METRICS.restingHR.fmt(rhr.v)}${u(' bpm')}`, 'q'],
    ['steps', steps, steps && METRICS.steps.fmt(steps.v), 'q'],
    ['floorsClimbed', floors, floors && METRICS.floorsClimbed.fmt(floors.v), 'q'],
    ['vo2max', vo2, vo2 && METRICS.vo2max.fmt(vo2.v), 'q'],
  ];
  const counts = { good: 0, mid: 0, bad: 0 };
  tiles.forEach(([k, pt]) => { if (pt) { const l = levelOf(k, pt.v, today).level; if (l) counts[l] += 1; } });
  const sumUp = ['good', 'mid', 'bad'].filter((l) => counts[l]).map((l) => `<span class="fs-${l}"><i></i>${counts[l]}</span>`).join('');
  const html = (list) => list.map(([k, pt, val, wide]) => tile(k, today, pt, val || '—', wide)).join('');

  const b = bedtimeFor(today);
  const bed = b ? `<a class="bed-line" href="#/forme"><span class="bl-ico">🌙</span><span class="bl-txt">Ce soir, coucher à <b>${b.bed}</b><small>lever ${b.wake} · ${b.sleep} de sommeil pour viser ≥ 90</small></span></a>` : '';
  return `<div class="card forme-card">${bed}<a class="forme-grid" href="#/forme">
    <div class="fg-h"><span>🌙 Cette nuit</span><span class="fs-sum" aria-label="Bons, moyens, à surveiller">${sumUp}</span></div>
    ${html(tiles.slice(0, 3))}
    <div class="fg-h"><span>📅 Hier</span><span class="fs-note">écarts vs ta moyenne 4 sem.</span></div>
    ${html(tiles.slice(3))}
  </a></div>`;
}
