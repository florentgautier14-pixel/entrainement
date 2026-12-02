// Heure de coucher conseillée en semaine pour viser un score de sommeil ≥ 90.
//
// Durée de sommeil cible, d'après TES nuits (180 derniers jours, Garmin via Intervals.icu) :
//  1. au moins 4 nuits notées ≥ 90 → durée médiane de ces nuits ;
//  2. sinon, au moins 14 nuits → régression linéaire score ~ durée, résolue pour 90 ;
//  3. sinon → 8 h 15 par défaut.
// Bornée entre 7 h et 9 h 30. Coucher = lever − durée cible − temps d'endormissement.
import { state, getMeta } from '../db.js';
import { addDays, weekday } from '../dates.js';
import { fmtHours } from './stats.js';

export const TARGET_SCORE = 90;
export const FALL_ASLEEP_MIN = 15;
export const NOTIFY_BEFORE_MIN = 30;
const MIN_SECS = 7 * 3600;
const MAX_SECS = 9.5 * 3600;
const DEFAULT_SECS = 8.25 * 3600;

export const getWakeTime = () => getMeta('wakeTime', '06:45');

const clamp = (v) => Math.min(MAX_SECS, Math.max(MIN_SECS, v));

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Nuits récentes avec score et durée. */
export function recentNights(today, days = 180) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const w = state.wellness.get(addDays(today, -i));
    if (w && w.sleepScore && w.sleepSecs) out.push({ date: addDays(today, -i), score: w.sleepScore, secs: w.sleepSecs });
  }
  return out;
}

/** Durée de sommeil cible (secondes) et méthode utilisée. */
export function targetSleep(today) {
  const nights = recentNights(today);
  const good = nights.filter((n) => n.score >= TARGET_SCORE);
  if (good.length >= 4) {
    return { secs: clamp(median(good.map((n) => n.secs))), method: 'median', n: good.length, total: nights.length };
  }
  if (nights.length >= 14) {
    const xs = nights.map((n) => n.secs / 3600);
    const ys = nights.map((n) => n.score);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const cov = xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0);
    const vx = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
    const b = vx ? cov / vx : 0;
    if (b > 0.5) {
      const hours = mx + (TARGET_SCORE - my) / b;
      return { secs: clamp(hours * 3600), method: 'regression', n: good.length, total: nights.length, slope: b };
    }
  }
  return { secs: DEFAULT_SECS, method: 'default', n: good.length, total: nights.length };
}

const fmtClock = (mins) => {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

/** Soir de semaine = le lendemain est un jour travaillé (du dimanche soir au jeudi soir). */
export const isWeeknight = (date) => { const wd = weekday(date); return wd === 7 || wd <= 4; };

/** Heure de coucher conseillée pour ce soir (null le vendredi et le samedi soir). */
export function bedtimeFor(date) {
  if (!isWeeknight(date)) return null;
  const t = targetSleep(date);
  const [h, m] = getWakeTime().split(':').map(Number);
  const bedMins = h * 60 + m - t.secs / 60 - FALL_ASLEEP_MIN;
  return {
    ...t,
    wake: fmtClock(h * 60 + m),
    bedMins: ((Math.round(bedMins) % 1440) + 1440) % 1440,
    bed: fmtClock(bedMins),
    notify: fmtClock(bedMins - NOTIFY_BEFORE_MIN),
    sleep: fmtHours(t.secs),
  };
}

export function methodText(b) {
  if (b.method === 'median') return `durée médiane de tes ${b.n} nuits notées ≥ ${TARGET_SCORE} (6 derniers mois)`;
  if (b.method === 'regression') return `estimée à partir de tes ${b.total} dernières nuits (score selon la durée de sommeil)`;
  return 'valeur par défaut, faute d’assez de nuits enregistrées';
}
