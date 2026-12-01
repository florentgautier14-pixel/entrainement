// Calculs « perfs » à partir de la copie locale des activités Strava.
import { state, getMeta, setMeta } from '../db.js';
import { segmentStats } from './sync.js';

// Noms des « best efforts » Strava → libellés affichés.
export const DISTANCES = [
  { key: '1K', label: '1 km', km: 1 },
  { key: '5K', label: '5 km', km: 5 },
  { key: '10K', label: '10 km', km: 10 },
  { key: '15K', label: '15 km', km: 15 },
  { key: 'Half-Marathon', label: 'Semi', km: 21.0975 },
  { key: 'Marathon', label: 'Marathon', km: 42.195 },
];

// L'API Strava nomme les distances « 1k », « 5k », « Half-Marathon »… : on compare
// sans tenir compte de la casse ni de la ponctuation.
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const BY_NORM = new Map(DISTANCES.map((d) => [norm(d.key), d.key]));

/** Tous les best efforts, regroupés par distance. */
function effortsByDistance() {
  const map = new Map(DISTANCES.map((d) => [d.key, []]));
  for (const a of state.activities.values()) {
    for (const e of a.bestEfforts || []) {
      const key = BY_NORM.get(norm(e.name));
      if (key) map.get(key).push({ t: e.t, date: a.date, id: a.id, name: a.name });
    }
  }
  return map;
}

export const getManualPRs = () => getMeta('manualPRs', {});

export function setManualPR(key, value) {
  const all = { ...getManualPRs() };
  if (value) all[key] = value; else delete all[key];
  setMeta('manualPRs', all);
}

/**
 * Pour chaque distance : record (meilleur entre Strava et saisie manuelle)
 * et top 3 de l'année en cours (une perf par sortie).
 */
export function records(year = new Date().getFullYear()) {
  const efforts = effortsByDistance();
  const manual = getManualPRs();
  return DISTANCES.map((d) => {
    const list = efforts.get(d.key).sort((a, b) => a.t - b.t);
    const bestStrava = list[0] ? { ...list[0], source: 'strava' } : null;
    const m = manual[d.key] ? { ...manual[d.key], source: 'manuel' } : null;
    let best = bestStrava;
    if (m && (!best || m.t <= best.t)) best = m;
    const top3 = list.filter((e) => e.date.startsWith(String(year))).slice(0, 3);
    return { ...d, best, manual: m, top3, count: list.length };
  });
}

/** Écart lisible : 4 → "4 s", 85 → "1:25" */
export const fmtGap = (sec) => (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);

/** Allure (min/km) pour un temps et une distance. */
export function pace(sec, km) {
  if (!sec || !km) return '';
  const p = Math.round(sec / km);
  return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')} /km`;
}

/**
 * Segments suivis classés du plus « à portée » au plus loin.
 * gap = (mon meilleur temps − KOM) / KOM
 */
export function rankedSegments() {
  const cache = getMeta('segments', {});
  const ids = getMeta('segmentIds', Object.keys(cache).map(Number));
  const seen = segmentStats();
  return ids
    .map((id) => cache[id])
    .filter(Boolean)
    .map((s) => {
      const st = seen.get(s.id);
      const mine = s.pr || (st && Number.isFinite(st.best) ? st.best : null);
      const gap = mine && s.kom ? (mine - s.kom) / s.kom : null;
      let level = 'inconnu';
      if ((st && st.hasKom) || (gap !== null && gap <= 0)) level = 'kom';
      else if (gap !== null && gap <= 0.05) level = 'portee';
      else if (gap !== null && gap <= 0.12) level = 'jouable';
      else if (gap !== null) level = 'loin';
      return { ...s, mine, gap, diff: mine && s.kom ? mine - s.kom : null, level, count: st ? st.count : s.efforts || 0 };
    })
    .sort((a, b) => (a.gap ?? 99) - (b.gap ?? 99));
}

export const LEVELS = {
  kom: { label: '👑 Ton KOM', cls: 'ok' },
  portee: { label: '🔥 À portée', cls: 'flame' },
  jouable: { label: '💪 Jouable', cls: 'run' },
  loin: { label: 'Loin', cls: '' },
  inconnu: { label: 'Pas encore couru', cls: '' },
};

/** Segments à aller chercher (pour la séance du jour). */
export const targetSegments = (n = 2) => rankedSegments().filter((s) => s.level === 'portee' || s.level === 'jouable').slice(0, n);
