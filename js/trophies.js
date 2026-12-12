// Trophées (v5.2) : paliers de régularité et de volume, calculés à partir des données de l'appli.
import { state, getMeta, setMeta } from './db.js';
import { bestStreak, currentStreak } from './streak.js';
import { records } from './strava/stats.js';
import { todayKey } from './dates.js';

function counts(today) {
  const year = today.slice(0, 4);
  let kmYear = 0;
  for (const a of state.activities.values()) if (a.run && a.date.startsWith(year)) kmYear += a.km || 0;
  const done = [...state.sessions.values()].filter((s) => s.status === 'done');
  const recYear = records(Number(year)).filter((r) => r.best && r.best.date && r.best.date.startsWith(year)).length;
  return {
    streak: Math.max(bestStreak(), currentStreak(today).count),
    kmYear,
    renfos: done.filter((s) => s.kind === 'renfo').length,
    quality: done.filter((s) => s.quality).length,
    recYear,
    year,
  };
}

const FAMILIES = [
  { key: 'streak', icon: '🔥', label: (n) => `${n} jours de routine d'affilée`, steps: [7, 30, 100, 200, 365] },
  { key: 'kmYear', icon: '🏃', label: (n, c) => `${n} km de course en ${c.year}`, steps: [250, 500, 1000, 1500, 2000, 2500] },
  { key: 'renfos', icon: '💪', label: (n) => `${n} renfos faits`, steps: [10, 50, 100, 200, 365] },
  { key: 'quality', icon: '🎯', label: (n) => `${n} séances de qualité`, steps: [5, 20, 50, 100] },
  { key: 'recYear', icon: '🏆', label: (n, c) => `${n} record${n > 1 ? 's' : ''} battu${n > 1 ? 's' : ''} en ${c.year}`, steps: [1, 3, 5] },
];

/** Tous les trophées : { id, icon, label, got, progress (0-1) } — le prochain palier de chaque famille inclus. */
export function trophies(today = todayKey()) {
  const c = counts(today);
  const out = [];
  for (const f of FAMILIES) {
    const v = c[f.key];
    f.steps.forEach((n, i) => {
      const got = v >= n;
      const isNext = !got && (i === 0 || v >= f.steps[i - 1]);
      if (got || isNext) out.push({ id: `${f.key}-${n}${f.key.endsWith('Year') ? `-${c.year}` : ''}`, icon: f.icon, label: f.label(n, c), got, progress: Math.min(1, v / n), value: Math.floor(v), target: n });
    });
  }
  return out;
}

/** Nouveaux trophées depuis la dernière vérification (pour un message de félicitations). */
export function newTrophies(today = todayKey()) {
  const got = trophies(today).filter((t) => t.got).map((t) => t.id);
  const seen = getMeta('trophiesSeen', null);
  if (!seen) { setMeta('trophiesSeen', got); return []; } // première fois : pas d'avalanche
  const fresh = got.filter((id) => !seen.includes(id));
  if (fresh.length) setMeta('trophiesSeen', [...seen, ...fresh]);
  return trophies(today).filter((t) => fresh.includes(t.id));
}
