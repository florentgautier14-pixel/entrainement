// Routine quotidienne 7j/7 — onglet "Quotidien" du Google Sheet.
import { state } from '../db.js';
import { addDays, diffDays, mondayOf } from '../dates.js';

export const PUSHUPS = 20;

export const PHASES = [
  {
    n: 1, from: 1, to: 3,
    title: 'Négatives',
    target: '3-5 tractions négatives',
    detail: 'Paumes vers toi, mains largeur d’épaules. Monter sur un appui, descendre lentement en 3-5 s. + tractions australiennes.',
    player: '3-5 négatives (descente 3-5 s)',
  },
  {
    n: 2, from: 4, to: 8,
    title: 'Premières strictes',
    target: 'viser 3-5 strictes',
    detail: 'Paumes vers toi, mains largeur d’épaules. Par petites séries dans la journée, jamais à fond.',
    player: '3-5 strictes, sans aller à l’échec',
  },
  {
    n: 3, from: 9, to: Infinity,
    title: 'Volume',
    target: 'viser 8-10',
    detail: 'Ajouter des reps progressivement. Une série sur trois paumes vers l’avant, mains largeur d’épaules (pas en Y).',
    player: 'max propre, viser 8-10 (1 série sur 3 paumes vers l’avant)',
  },
];

/** Phase et semaine de progression tractions, à partir de la date de début. */
export function phaseInfo(startKey, today) {
  const days = Math.max(0, diffDays(startKey, today));
  const week = Math.floor(days / 7) + 1;
  const phase = PHASES.find((p) => week >= p.from && week <= p.to);
  return { ...phase, week };
}

/** Meilleur nombre de tractions sur une journée de la semaine précédente. */
export function lastWeekBest(today) {
  const mon = addDays(mondayOf(today), -7);
  let best = 0;
  for (let i = 0; i < 7; i++) {
    const d = state.daily.get(addDays(mon, i));
    if (d && d.pullups > best) best = d.pullups;
  }
  return best;
}

export function allTimeBestPullups() {
  let best = 0;
  for (const d of state.daily.values()) if (d.pullups > best) best = d.pullups;
  return best;
}
