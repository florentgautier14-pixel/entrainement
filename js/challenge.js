// Challenge « La Flamme » (v6.3) : paliers de la série pompes + tractions, séries passées, cumuls.
import { state } from './db.js';
import { addDays, diffDays, mondayOf } from './dates.js';
import { currentStreak, dayValidated } from './streak.js';
import { PUSHUPS } from './data/daily.js';
import { getGoal } from './plan.js';

const MILESTONES = [
  [7, 'Une semaine pleine'], [14, 'Deux semaines'], [21, 'Trois semaines'], [30, 'Un mois'],
  [50, 'Cap des 1 000 pompes'], [75, 'Dix semaines passées'], [100, 'La centaine'], [150, 'Cap des 3 000 pompes'],
  [200, 'Double centaine'], [250, 'Cap des 5 000 pompes'], [300, 'Triple centaine'], [365, 'Un an sans rater un jour'],
  [500, 'Cap des 10 000 pompes'], [730, 'Deux ans'], [1000, 'Mille jours'],
];

/** Toutes les séries, de la plus ancienne à la plus récente : [{ from, to, count }]. */
export function allStreaks() {
  const out = [];
  for (const k of [...state.daily.keys()].filter(dayValidated).sort()) {
    const last = out[out.length - 1];
    if (last && addDays(last.to, 1) === k) { last.to = k; last.count++; } else out.push({ from: k, to: k, count: 1 });
  }
  return out;
}

/**
 * État du challenge. `base` = dernier jour déjà joué (aujourd'hui si validé, sinon hier) :
 * le palier n tombe donc le jour base + (n - série en cours).
 */
export function challenge(today) {
  const { count, todayOk } = currentStreak(today);
  const base = todayOk ? today : addDays(today, -1);
  const dateOf = (n) => addDays(base, n - count);
  const past = allStreaks().filter((s) => !(count && s.to === base));
  const pastBest = Math.max(0, ...past.map((s) => s.count));

  const reached = MILESTONES.filter(([n]) => n <= count).map(([n, label]) => ({ n, label, date: dateOf(n) }));
  const coming = MILESTONES.filter(([n]) => n > count).slice(0, 5).map(([n, label]) => ({ n, label, icon: '🔥', date: dateOf(n) }));
  const add = (n, label, icon) => {
    const same = coming.find((g) => g.n === n);
    if (same) { same.label = `${label} · ${same.label.toLowerCase()}`; same.icon = icon; }
    else coming.push({ n, label, icon, date: dateOf(n) });
  };
  if (pastBest >= count && pastBest > 1) add(pastBest + 1, 'Nouveau record', '🏆');
  const goal = getGoal();
  if (goal && goal.date > today) add(count + diffDays(base, goal.date), `Jour J : ${goal.name || 'ta course'}`, '🏁');
  coming.sort((a, b) => a.n - b.n);

  return { count, todayOk, past, pastBest, isRecord: count > 1 && count > pastBest, start: count ? dateOf(1) : null, reached, coming, next: coming[0] };
}

/** Cumuls depuis le premier jour (pompes = jours cochés × 20). */
export function totals() {
  let days = 0; let push = 0; let pulls = 0;
  for (const d of state.daily.values()) {
    if (dayValidated(d.date)) days++;
    if (d.pushups) push += PUSHUPS;
    pulls += d.pullups || 0;
  }
  return { days, push, pulls };
}

/** Tractions par semaine (lundi), de la première semaine saisie à celle en cours, `max` semaines au plus. */
export function weeklyPullups(today, max = 12) {
  const byWeek = new Map();
  for (const d of state.daily.values()) {
    if (d.pullups > 0 && d.date <= today) byWeek.set(mondayOf(d.date), (byWeek.get(mondayOf(d.date)) || 0) + d.pullups);
  }
  if (!byWeek.size) return [];
  const last = mondayOf(today);
  const limit = addDays(last, -7 * (max - 1));
  const first = [...byWeek.keys()].sort()[0];
  const out = [];
  for (let m = first > limit ? first : limit; m <= last; m = addDays(m, 7)) out.push({ date: m, v: byWeek.get(m) || 0 });
  return out;
}
