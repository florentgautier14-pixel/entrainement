// Progression du renfo (v5.2) : répétitions de la meilleure série, notées en fin de séance guidée.
import { state } from './db.js';

/** Historique d'un exercice : [{ date, n }] du plus ancien au plus récent (toutes séances confondues). */
export function repHistory(ex) {
  return state.logs
    .filter((l) => l.reps && l.reps[ex] > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0)))
    .map((l) => ({ date: l.date, n: l.reps[ex] }));
}

export function lastReps(ex) {
  const h = repHistory(ex);
  return h.length ? h[h.length - 1].n : null;
}

/** Objectif de la prochaine fois : +1 si la dernière fois a égalé ou battu la précédente, sinon refaire. */
export function nextTarget(ex) {
  const h = repHistory(ex);
  if (!h.length) return null;
  const last = h[h.length - 1].n;
  const prev = h.length > 1 ? h[h.length - 2].n : 0;
  return last >= prev ? last + 1 : last;
}

/** Meilleur et progression sur 3 mois, pour la liste des renfos. */
export function progressSummary(ex, today) {
  const h = repHistory(ex);
  if (!h.length) return null;
  const since = new Date(Date.parse(today) - 90 * 86400000).toISOString().slice(0, 10);
  const recent = h.filter((x) => x.date >= since);
  const first = recent[0] || h[0];
  const last = h[h.length - 1];
  return { last: last.n, best: Math.max(...h.map((x) => x.n)), delta: last.n - first.n, count: h.length };
}
