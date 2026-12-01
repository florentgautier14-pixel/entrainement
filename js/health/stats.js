// Calculs « forme » : séries, moyennes, tendances, zone normale de VFC.
import { state } from '../db.js';
import { addDays, diffDays, mondayOf } from '../dates.js';

const fmtInt = (v) => Math.round(v).toLocaleString('fr-FR');

export function fmtHours(sec) {
  const m = Math.round(sec / 60);
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

// better : sens d'une évolution favorable (pour colorer les tendances).
export const METRICS = {
  sleepScore:    { label: 'Score de sommeil', short: 'Sommeil', icon: '😴', unit: '', better: 'up', fmt: (v) => Math.round(v), color: 'var(--renfo)' },
  sleepSecs:     { label: 'Durée de sommeil', short: 'Durée', icon: '🛌', unit: '', better: 'up', fmt: fmtHours, color: 'var(--renfo)' },
  sleepFeel:     { label: 'Ressenti du sommeil', short: 'Ressenti', icon: '⭐', unit: '/5', better: 'up', fmt: (v) => String(Math.round(v * 10) / 10).replace('.', ','), color: 'var(--renfo)', bars: true },
  hrv:           { label: 'VFC nocturne', short: 'VFC', icon: '💓', unit: ' ms', better: 'up', fmt: (v) => Math.round(v), color: 'var(--done)' },
  restingHR:     { label: 'FC de repos', short: 'FC repos', icon: '❤️', unit: ' bpm', better: 'down', fmt: (v) => Math.round(v), color: 'var(--danger)' },
  steps:         { label: 'Pas', short: 'Pas', icon: '👣', unit: '', better: 'up', fmt: fmtInt, color: 'var(--flame)', bars: true },
  floorsClimbed: { label: 'Étages gravis', short: 'Étages', icon: '🏢', unit: '', better: 'up', fmt: fmtInt, color: 'var(--flame)', bars: true },
  vo2max:        { label: 'VO2max', short: 'VO2max', icon: '🫁', unit: '', better: 'up', fmt: (v) => String(Math.round(v * 10) / 10).replace('.', ','), color: 'var(--run)' },
};

/** Valeur d'un indicateur pour un jour (le ressenti vient de la saisie locale). */
export function valueOn(date, key) {
  if (key === 'sleepFeel') {
    const d = state.daily.get(date);
    return d && d.sleepFeel ? d.sleepFeel : null;
  }
  const w = state.wellness.get(date);
  const v = w ? w[key] : null;
  return v == null || v === 0 && key !== 'floorsClimbed' ? null : v;
}

/** Points {date, v} entre deux dates incluses. */
export function series(key, from, to) {
  const out = [];
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const v = valueOn(k, key);
    if (v != null) out.push({ date: k, v });
  }
  return out;
}

export const mean = (pts) => (pts.length ? pts.reduce((t, p) => t + p.v, 0) / pts.length : null);

function sd(pts, m) {
  if (pts.length < 2) return 0;
  return Math.sqrt(pts.reduce((t, p) => t + (p.v - m) ** 2, 0) / (pts.length - 1));
}

/** Moyennes hebdomadaires (point daté du lundi). */
export function weekly(pts) {
  const map = new Map();
  for (const p of pts) {
    const k = mondayOf(p.date);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(p);
  }
  return [...map].map(([date, list]) => ({ date, v: mean(list), n: list.length }));
}

/** Dernière valeur connue (au plus `maxAge` jours en arrière). */
export function latest(key, today, maxAge = 3) {
  for (let i = 0; i <= maxAge; i++) {
    const d = addDays(today, -i);
    const v = valueOn(d, key);
    if (v != null) return { date: d, v, age: i };
  }
  return null;
}

/** Statistiques d'une période de `days` jours finissant aujourd'hui, comparée à la précédente. */
export function periodStats(key, today, days) {
  const from = addDays(today, -(days - 1));
  const cur = series(key, from, today);
  const prev = series(key, addDays(from, -days), addDays(from, -1));
  const avg = mean(cur);
  const prevAvg = mean(prev);
  return { from, to: today, cur, avg, prevAvg, delta: avg != null && prevAvg != null ? avg - prevAvg : null };
}

/**
 * Statut VFC (même principe que Garmin) : moyenne 7 jours comparée à la zone
 * normale = moyenne ± 1 écart-type des 60 jours précédents.
 */
export function hrvStatus(today) {
  const last7 = series('hrv', addDays(today, -6), today);
  const base = series('hrv', addDays(today, -66), addDays(today, -7));
  const avg7 = mean(last7);
  if (base.length < 14 || last7.length < 3) return { status: 'calibrage', avg7, label: 'Calibrage', cls: '' };
  const m = mean(base);
  const s = Math.max(sd(base, m), m * 0.04);
  const low = m - s;
  const high = m + s;
  if (avg7 < low) return { status: 'basse', avg7, low, high, label: 'Sous ta zone', cls: 'flame' };
  if (avg7 > high) return { status: 'haute', avg7, low, high, label: 'Au-dessus', cls: 'run' };
  return { status: 'equilibree', avg7, low, high, label: 'Équilibrée', cls: 'ok' };
}

/** Zone normale glissante pour un jour donné (pour l'afficher sur le graphique). */
export function hrvBand(today) {
  const st = hrvStatus(today);
  return st.low != null ? { low: st.low, high: st.high } : null;
}

/** Évolution favorable / défavorable d'un écart, selon l'indicateur. */
export function trendClass(key, delta) {
  if (delta == null || Math.abs(delta) < 1e-9) return '';
  const good = METRICS[key].better === 'up' ? delta > 0 : delta < 0;
  return good ? 'good' : 'bad';
}

export function fmtDelta(key, delta) {
  if (delta == null) return '';
  const m = METRICS[key];
  const abs = Math.abs(delta);
  let txt;
  if (key === 'sleepSecs') txt = `${Math.round(abs / 60)} min`;
  else if (key === 'steps') txt = Math.round(abs).toLocaleString('fr-FR');
  else txt = String(Math.round(abs * 10) / 10).replace('.', ',') + m.unit;
  return `${delta >= 0 ? '↑' : '↓'} ${txt}`;
}

/** A-t-on au moins une donnée pour cet indicateur ? */
export const hasAny = (key) => (key === 'sleepFeel'
  ? [...state.daily.values()].some((d) => d.sleepFeel)
  : [...state.wellness.values()].some((w) => w[key] != null));

export { diffDays };
