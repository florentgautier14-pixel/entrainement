// Défi dans le défi (v6.3) : variantes de pompes et de tractions, du plus simple au plus dur.
// On en glisse quelques-unes dans la routine du jour ; la dose monte chaque semaine.
// `goal` = nombre propre d'affilée conseillé avant de passer au niveau suivant.
import { getMeta, setMeta } from '../db.js';
import { diffDays } from '../dates.js';
import { phaseInfo } from './daily.js';

export const LADDERS = {
  push: {
    name: 'Pompes', unit: 'pompes', dose: [5, 10, 15, 20],
    levels: [
      { id: 'classique', title: 'Classiques', cue: 'Mains sous les épaules, corps droit, poitrine près du sol.', goal: 15 },
      { id: 'lente', title: 'Descente lente', cue: 'Descends en 3 secondes, remonte normalement.', goal: 10 },
      { id: 'inclinee', title: 'Pieds surélevés', cue: 'Pieds sur une marche ou une chaise stable, corps droit.', goal: 10 },
      { id: 'diamant', title: 'Mains serrées (diamant)', cue: 'Pouces et index se touchent sous la poitrine, coudes près du corps.', goal: 10 },
      { id: 'archer', title: 'Archer', cue: 'Mains très écartées : descends d’un côté, l’autre bras reste tendu. Alterne.', goal: 8 },
      { id: 'une-main-haut', title: 'Une main, buste surélevé', cue: 'Une main sur un appui haut et stable, pieds écartés. Même nombre de chaque côté.', goal: 5 },
      { id: 'une-main', title: 'Une main au sol', cue: 'Pieds bien écartés, bassin de face. Même nombre de chaque côté.', goal: 3 },
    ],
  },
  pull: {
    name: 'Tractions', unit: 'tractions', dose: [1, 2, 3, 5],
    levels: [
      { id: 'negative', title: 'Négatives', cue: 'Monte sur un appui, puis descends en 3 à 5 secondes.', goal: 5 },
      { id: 'supination', title: 'Paumes vers toi', cue: 'Mains rapprochées, pars bras tendus, menton au-dessus de la barre, sans élan.', goal: 5 },
      { id: 'lente', title: 'Descente lente', cue: 'Paumes vers toi. Tiens 1 seconde en haut, descends en 3 secondes.', goal: 5 },
      { id: 'pronation', title: 'Paumes vers l’avant', cue: 'Mains à largeur d’épaules, tire les coudes vers les côtes.', goal: 5 },
      { id: 'equerre', title: 'En équerre', cue: 'Genoux montés, puis jambes tendues devant toi pendant toute la traction.', goal: 5 },
      { id: 'large', title: 'Prise large', cue: 'Paumes vers l’avant, mains plus larges que les épaules.', goal: 5 },
      { id: 'archer', title: 'Archer', cue: 'Prise large : monte vers une main, l’autre bras se tend. Alterne.', goal: 3 },
    ],
  },
};

/** Niveau en cours : { i, since, done: { id: date } }. Point de départ : niveau 2 (pour les tractions, dès la phase 2). */
export function getLevel(kind, today) {
  const saved = getMeta('variants', {})[kind];
  if (saved) return saved;
  const i = kind === 'push' || phaseInfo(getMeta('pullStart', today), today).n > 1 ? 1 : 0;
  const lv = { i, since: today, done: {} };
  save(kind, lv);
  return lv;
}

const save = (kind, lv) => setMeta('variants', { ...getMeta('variants', {}), [kind]: lv });

/** Monte (dir = 1) ou redescend (dir = -1) d'un niveau ; la dose repart au minimum. */
export function moveLevel(kind, dir, today) {
  const lv = getLevel(kind, today);
  const { levels } = LADDERS[kind];
  const i = Math.min(levels.length - 1, Math.max(0, lv.i + dir));
  if (i === lv.i) return lv;
  const done = { ...lv.done };
  if (dir > 0) done[levels[lv.i].id] = today;
  else delete done[levels[i].id];
  const next = { i, since: today, done };
  save(kind, next);
  return next;
}

/** Le défi du moment : variante, dose du jour et semaine sur ce niveau. */
export function currentVariant(kind, today) {
  const L = LADDERS[kind];
  const lv = getLevel(kind, today);
  const week = Math.floor(Math.max(0, diffDays(lv.since, today)) / 7) + 1;
  return { ...lv, ...L.levels[lv.i], week, dose: L.dose[Math.min(week, L.dose.length) - 1], next: L.levels[lv.i + 1] || null, total: L.levels.length };
}
