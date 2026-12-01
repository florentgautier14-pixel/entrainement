// Série (streak) : jours consécutifs où la routine 20 pompes + tractions est faite.
import { state, saveDaily } from './db.js';
import { addDays } from './dates.js';

// filled = jour saisi a posteriori (série commencée avant l'installation de l'appli).
export const isValidated = (d) => !!d && !!d.pushups && ((d.pullups || 0) > 0 || !!d.filled);
export const dayValidated = (key) => isValidated(state.daily.get(key));

export function getDaily(key) {
  return state.daily.get(key) || { date: key, pushups: false, pullups: 0 };
}

export function updateDaily(key, patch) {
  const d = { ...getDaily(key), ...patch, updatedAt: Date.now() };
  saveDaily(d);
  return d;
}

/**
 * Série en cours. Si aujourd'hui n'est pas encore validé, la série d'hier
 * reste « vivante » jusqu'à minuit.
 */
export function currentStreak(today) {
  const todayOk = dayValidated(today);
  let k = todayOk ? today : addDays(today, -1);
  let count = 0;
  while (dayValidated(k)) {
    count++;
    k = addDays(k, -1);
  }
  return { count, todayOk };
}

/**
 * Marque comme validés les jours de `start` à hier qui ne le sont pas encore
 * (série commencée avant l'appli). Retourne le nombre de jours complétés.
 */
export function fillStreakFrom(start, today) {
  let n = 0;
  for (let k = start; k < today; k = addDays(k, 1)) {
    if (!dayValidated(k)) {
      updateDaily(k, { pushups: true, filled: true });
      n++;
    }
  }
  return n;
}

export function bestStreak() {
  const keys = [...state.daily.keys()].filter(dayValidated).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    if (run > best) best = run;
    prev = k;
  }
  return best;
}
