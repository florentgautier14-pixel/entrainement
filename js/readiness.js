// Charge d'entraînement et « feu du jour » (v5.1).
//
// Charge : « effort relatif » Strava de chaque activité (course, vélo, HIIT…). À défaut
// (pas de cardio), estimation à partir de la durée. Ratio charge aiguë (7 j) / chronique
// (moyenne hebdo des 28 j) : au-dessus de 1,3 le risque de blessure augmente.
//
// Feu du jour : VFC, sommeil de la nuit, FC de repos, charge, douleurs et ressentis récents.
import { state } from './db.js';
import { addDays, mondayOf } from './dates.js';
import { BIKE_SPORTS } from './bike.js';
import { latest, series, mean, hrvStatus } from './health/stats.js';

const EST_PER_MIN = { run: 0.25, bike: 0.2, hiit: 0.15, other: 0.1 };

/** Charge d'une activité (effort relatif Strava, sinon estimée). */
export function activityLoad(a) {
  if (a.effort != null && a.effort > 0) return a.effort;
  const min = (a.moving || 0) / 60;
  const k = a.run ? EST_PER_MIN.run : BIKE_SPORTS.has(a.sport) ? EST_PER_MIN.bike : /HighIntensity|Crossfit|Workout|Weight/.test(a.sport || '') ? EST_PER_MIN.hiit : EST_PER_MIN.other;
  return Math.round(min * k);
}

/** Charge par jour sur une période. */
export function dailyLoads(from, to) {
  const map = new Map();
  for (const a of state.activities.values()) {
    if (a.date < from || a.date > to) continue;
    map.set(a.date, (map.get(a.date) || 0) + activityLoad(a));
  }
  return map;
}

/** Charge des 7 derniers jours, moyenne hebdo des 28 jours précédents, ratio. */
export function loadStatus(today) {
  const loads = dailyLoads(addDays(today, -34), today);
  let acute = 0;
  let chronic = 0;
  for (let i = 0; i < 35; i++) {
    const v = loads.get(addDays(today, -i)) || 0;
    if (i < 7) acute += v; else chronic += v;
  }
  chronic /= 4;
  const ratio = chronic > 0 ? acute / chronic : null;
  return { acute: Math.round(acute), chronic: Math.round(chronic), ratio };
}

/** Charge par semaine (lundi), pour le graphique. */
export function weeklyLoads(today, weeks = 12) {
  const from = addDays(mondayOf(today), -7 * (weeks - 1));
  const loads = dailyLoads(from, today);
  const out = [];
  for (let m = from; m <= today; m = addDays(m, 7)) {
    let v = 0;
    for (let i = 0; i < 7; i++) v += loads.get(addDays(m, i)) || 0;
    out.push({ date: m, v });
  }
  return out;
}

/** Douleurs et ressentis notés après les séances récentes. */
function recentFeel(today) {
  const from = addDays(today, -13);
  const list = [...state.sessions.values()].filter((s) => s.status === 'done' && s.date >= from && s.date <= today && (s.rpe || s.pain));
  const pains = {};
  list.forEach((s) => { if (s.pain) (pains[s.pain] ||= []).push(s.date); });
  const lastRpe = list.filter((s) => s.rpe).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  return { pains, lastRpe };
}

const LEVEL = { green: 0, orange: 1, red: 2 };

/**
 * Feu du jour : { level: green|orange|red|unknown, label, reasons: [{ level, icon, text }] }.
 * Règle : un signal rouge, ou trois oranges → rouge ; au moins un orange → orange.
 */
export function readiness(today) {
  const reasons = [];
  const add = (level, icon, text) => reasons.push({ level, icon, text });
  let signals = 0;

  const hrv = hrvStatus(today);
  if (hrv.status !== 'calibrage') {
    signals++;
    if (hrv.status === 'basse') add('orange', '💓', `VFC sous ta zone normale (moyenne 7 j : ${Math.round(hrv.avg7)} ms)`);
    else add('green', '💓', `VFC ${hrv.status === 'haute' ? 'au-dessus de' : 'dans'} ta zone normale`);
  }

  const sleep = latest('sleepScore', today, 0) || latest('sleepScore', today, 1);
  if (sleep) {
    signals++;
    if (sleep.v < 60) add('red', '😴', `Nuit difficile (score ${Math.round(sleep.v)})`);
    else if (sleep.v < 72) add('orange', '😴', `Nuit moyenne (score ${Math.round(sleep.v)})`);
    else add('green', '😴', `Bonne nuit (score ${Math.round(sleep.v)})`);
  }

  const rhr = latest('restingHR', today, 1);
  const base = mean(series('restingHR', addDays(today, -31), addDays(today, -2)));
  if (rhr && base) {
    signals++;
    const d = rhr.v - base;
    if (d >= 8) add('red', '❤️', `FC de repos haute : ${Math.round(rhr.v)} bpm (+${Math.round(d)} vs ta moyenne)`);
    else if (d >= 5) add('orange', '❤️', `FC de repos un peu haute : ${Math.round(rhr.v)} bpm (+${Math.round(d)})`);
    else add('green', '❤️', `FC de repos normale (${Math.round(rhr.v)} bpm)`);
  }

  const load = loadStatus(today);
  if (load.ratio != null && load.chronic >= 20) {
    signals++;
    const r = load.ratio.toFixed(2).replace('.', ',');
    if (load.ratio > 1.5) add('red', '📈', `Charge en forte hausse (×${r} vs tes 4 dernières semaines)`);
    else if (load.ratio > 1.3) add('orange', '📈', `Charge en hausse (×${r} vs tes 4 dernières semaines)`);
    else add('green', '📈', `Charge maîtrisée (×${r})`);
  }

  const feel = recentFeel(today);
  for (const [zone, dates] of Object.entries(feel.pains)) {
    signals++;
    if (dates.length >= 3) add('red', '🩹', `Douleur ${zone} notée ${dates.length} fois en 2 semaines : lève le pied, et consulte si ça dure`);
    else if (dates.some((d) => d >= addDays(today, -2))) add('orange', '🩹', `Douleur ${zone} notée récemment`);
  }
  if (feel.lastRpe.length >= 2) {
    signals++;
    const avg = feel.lastRpe.reduce((t, s) => t + s.rpe, 0) / feel.lastRpe.length;
    if (avg >= 8) add('orange', '🥵', `Séances récentes ressenties très dures (${String(Math.round(avg * 10) / 10).replace('.', ',')}/10)`);
  }

  if (!signals) return { level: 'unknown', label: 'Pas de données', icon: '⚪', reasons };
  const reds = reasons.filter((x) => x.level === 'red').length;
  const oranges = reasons.filter((x) => x.level === 'orange').length;
  const level = reds || oranges >= 3 ? 'red' : oranges ? 'orange' : 'green';
  reasons.sort((a, b) => LEVEL[b.level] - LEVEL[a.level]);
  const META = {
    green: { label: 'Feu vert', icon: '🟢', advice: 'Tout est au vert : fais ta séance comme prévu.' },
    orange: { label: 'Feu orange', icon: '🟠', advice: 'Un ou deux signaux de fatigue : séance de qualité possible mais sans forcer, ou remplace-la par un footing ou du vélo souple.' },
    red: { label: 'Feu rouge', icon: '🔴', advice: 'Ton corps demande du repos : footing très facile, vélo souple ou repos aujourd’hui.' },
  };
  return { level, ...META[level], reasons };
}
