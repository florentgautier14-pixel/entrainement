// Plan d'entraînement (v5.0) : objectif de course, phases et semaine type réglable.
//
// Sans objectif : phase « Entretien », la semaine type telle quelle.
// Avec un objectif (date + distance), les semaines qui précèdent la course sont découpées en
//   Foncier → Spécifique → Affûtage → Course, avec une semaine de récup toutes les 4 semaines,
// et une semaine de récup juste après la course.
// La phase change le volume visé et transforme le jour de qualité en vraie séance (allures perso).
import { getMeta, setMeta, state, removeSession } from './db.js';
import { todayKey, mondayOf, addDays, weekKeys, fmtDuration } from './dates.js';
import { KM_TARGET, SUNDAY_VARIANTS } from './data/program.js';
import { reference, paceTable, raceTime, vdot, fmtPace } from './paces.js';

// ---------- Objectif ----------

export const DISTANCES = {
  '5K': { label: '5 km', m: 5000, aff: 1, spec: 5 },
  '10K': { label: '10 km', m: 10000, aff: 1, spec: 6 },
  Semi: { label: 'Semi-marathon', m: 21097.5, aff: 1, spec: 7 },
  Marathon: { label: 'Marathon', m: 42195, aff: 2, spec: 8 },
};

/** { name, date: 'YYYY-MM-DD', dist: '10K'…, target: secondes | null } */
export const getGoal = () => getMeta('goal', null);
export const setGoal = (g) => setMeta('goal', g);

// ---------- Semaine type réglable ----------

/** Types de course possibles pour un jour de la semaine type. */
export const RUN_TYPES = {
  none: { label: 'Repos' },
  ef: { label: 'Footing EF', title: 'Footing EF', detail: 'Footing facile 40-50 min', km: 9, optional: true },
  efrepos: { label: 'EF ou repos', title: 'EF ou repos', detail: "Footing facile, ou repos si fatigué", km: 8, optional: true },
  ld: { label: 'Footing + lignes droites', title: 'Footing + lignes droites', detail: 'Footing + 6 lignes droites de 80 m', km: 8, optional: true },
  court: { label: 'Footing court', title: 'Footing court ou repos', detail: 'Au feeling, 30 min', km: 6, optional: true },
  sl: { label: 'Sortie longue (dimanche)', sunday: true },
};

/** Semaine type par défaut = celle du Google Sheet (data/program.js). */
export const DEFAULT_WEEK = {
  1: { run: 'ef', renfo: 'A' },
  2: { run: 'efrepos', renfo: 'B' },
  3: { run: 'ef', renfo: 'C' },
  4: { run: 'ld', renfo: 'D' },
  5: { run: 'court', renfo: 'E' },
  6: { run: 'none', renfo: null },
  7: { run: 'sl', renfo: null },
};

export const getWeekType = () => ({ ...DEFAULT_WEEK, ...getMeta('weekType', {}) });
export const setWeekDay = (wd, patch) => setMeta('weekType', { ...getMeta('weekType', {}), [wd]: { ...getWeekType()[wd], ...patch } });

/** Jour de la séance de qualité (1 = lundi … 5 = vendredi), mardi par défaut. */
export const getQualityDay = () => getMeta('qualityDay', 2);
/** Volume de référence (semaines d'entretien), en km. */
export const getBaseKm = () => getMeta('baseKm', KM_TARGET);

// ---------- Phases ----------

export const PHASES = {
  entretien: { label: 'Entretien', icon: '🌿', color: 'done', vol: 1, text: 'Footings, lignes droites, sortie longue. Garder le plaisir et la régularité.' },
  foncier: { label: 'Foncier', icon: '🧱', color: 'run', vol: 1.05, text: 'Volume qui monte doucement, une séance de qualité légère (côtes, fartlek).' },
  specifique: { label: 'Spécifique', icon: '🎯', color: 'flame', vol: 1.15, text: "Une vraie séance à l'allure de course chaque semaine, sortie longue avec du rythme." },
  recup: { label: 'Récup', icon: '🛌', color: 'renfo', vol: 0.7, text: 'Semaine allégée pour assimiler : pas de qualité, footings courts.' },
  affutage: { label: 'Affûtage', icon: '🪶', color: 'flame', vol: 0.7, text: 'Volume en baisse, un rappel d’allure : on arrive frais.' },
  course: { label: 'Semaine de course', icon: '🏁', color: 'flame', vol: 0.5, text: 'Footings courts, un petit rappel d’allure en début de semaine, et la course.' },
};

const weeksBetween = (mon, raceMon) => Math.round((Date.parse(raceMon) - Date.parse(mon)) / (7 * 86400000));

/** Phase d'une semaine (lundi) : { key, ...PHASES[key], weeksToRace }. */
export function phaseOf(mon) {
  const g = getGoal();
  if (!g || !g.date || !DISTANCES[g.dist]) return { key: 'entretien', ...PHASES.entretien, weeksToRace: null };
  const d = DISTANCES[g.dist];
  const w = weeksBetween(mon, mondayOf(g.date));
  let key;
  if (w < -1) key = 'entretien';
  else if (w === -1) key = 'recup';
  else if (w === 0) key = 'course';
  else if (w <= d.aff) key = 'affutage';
  else {
    const k = w - d.aff - 1; // 0 = dernière semaine avant l'affûtage
    if (k > 0 && (k + 1) % 4 === 0) key = 'recup';
    else key = k < d.spec ? 'specifique' : 'foncier';
  }
  return { key, ...PHASES[key], weeksToRace: w >= 0 ? w : null };
}

/** Volume visé pour une semaine (km), arrondi. */
export function weekTarget(mon) {
  const base = getBaseKm();
  const p = phaseOf(mon);
  return { min: Math.round(base.min * p.vol), max: Math.round(base.max * p.vol), phase: p };
}

// ---------- Allures ----------

/** Allures (s/km) utilisées dans les séances : perso si une course de référence existe. */
export function planPaces() {
  const ref = reference();
  if (!ref) return null;
  const tab = Object.fromEntries(paceTable(ref.vdot).map((p) => [p.key, p.pace || p.to]));
  const g = getGoal();
  if (g && DISTANCES[g.dist]) {
    const m = DISTANCES[g.dist].m;
    tab.race = g.target ? g.target / (m / 1000) : raceTime(ref.vdot, m) / (m / 1000);
  }
  return tab;
}

const P = (paces, key, fallback) => (paces && paces[key] ? `${fmtPace(paces[key])}/km` : fallback);

// ---------- Séances de qualité ----------
// Chaque séance : code court (cartes semaine), titre, détail avec les allures, km estimés.

const WU = 'Échauffement 20 min + 3 lignes droites';
const CD = 'retour au calme 10 min';

const LIB = {
  foncier: [
    (p) => ({ code: 'CÔ', title: 'Côtes', detail: `${WU} · 10 × 30 s en côte, récup descente trottinée · ${CD}`, km: 9, s: { n: 10, sec: 30, hill: true, rec: 90 } }),
    (p) => ({ code: 'FK', title: 'Fartlek', detail: `${WU} · 10 × 1 min vite (${P(p, '10', 'allure 10 km')}) / 1 min lent · ${CD}`, km: 10, s: { n: 10, sec: 60, pace: '10', rec: 60 } }),
    (p) => ({ code: 'SE', title: 'Seuil court', detail: `${WU} · 3 × 6 min à ${P(p, 'T', 'allure seuil')}, récup 1 min 30 · ${CD}`, km: 10, s: { n: 3, sec: 360, pace: 'T', rec: 90 } }),
  ],
  specifique: {
    '5K': [
      (p) => ({ code: 'VMA', title: '10 × 400 m', detail: `${WU} · 10 × 400 m à ${P(p, 'R', 'allure vitesse')}, récup 1 min 15 · ${CD}`, km: 9, s: { n: 10, m: 400, pace: 'R', rec: 75 } }),
      (p) => ({ code: 'AS', title: '5 × 1000 m', detail: `${WU} · 5 × 1000 m à ${P(p, 'race', 'allure 5 km')}, récup 2 min · ${CD}`, km: 10, s: { n: 5, m: 1000, pace: 'race', rec: 120 } }),
      (p) => ({ code: 'VMA', title: '6 × 800 m', detail: `${WU} · 6 × 800 m à ${P(p, 'I', 'allure VMA')}, récup 2 min · ${CD}`, km: 10, s: { n: 6, m: 800, pace: 'I', rec: 120 } }),
    ],
    '10K': [
      (p) => ({ code: 'AS', title: '4 × 2000 m', detail: `${WU} · 4 × 2000 m à ${P(p, 'race', 'allure 10 km')}, récup 2 min · ${CD}`, km: 12, s: { n: 4, m: 2000, pace: 'race', rec: 120 } }),
      (p) => ({ code: 'VMA', title: '10 × 400 m', detail: `${WU} · 10 × 400 m à ${P(p, 'R', 'allure vitesse')}, récup 1 min 15 · ${CD}`, km: 9, s: { n: 10, m: 400, pace: 'R', rec: 75 } }),
      (p) => ({ code: 'AS', title: '6 × 1000 m', detail: `${WU} · 6 × 1000 m à ${P(p, 'race', 'allure 10 km')}, récup 1 min 30 · ${CD}`, km: 11, s: { n: 6, m: 1000, pace: 'race', rec: 90 } }),
      (p) => ({ code: 'VMA', title: '6 × 800 m', detail: `${WU} · 6 × 800 m à ${P(p, 'I', 'allure VMA')}, récup 2 min · ${CD}`, km: 10, s: { n: 6, m: 800, pace: 'I', rec: 120 } }),
      (p) => ({ code: 'SE', title: 'Seuil 2 × 10 min', detail: `${WU} · 2 × 10 min à ${P(p, 'T', 'allure seuil')}, récup 2 min · ${CD}`, km: 11, s: { n: 2, sec: 600, pace: 'T', rec: 120 } }),
    ],
    Semi: [
      (p) => ({ code: 'AS', title: '3 × 3 km', detail: `${WU} · 3 × 3 km à ${P(p, 'race', 'allure semi')}, récup 2 min · ${CD}`, km: 14, s: { n: 3, m: 3000, pace: 'race', rec: 120 } }),
      (p) => ({ code: 'SE', title: 'Seuil 2 × 15 min', detail: `${WU} · 2 × 15 min à ${P(p, 'T', 'allure seuil')}, récup 3 min · ${CD}`, km: 13, s: { n: 2, sec: 900, pace: 'T', rec: 180 } }),
      (p) => ({ code: 'AS', title: '5 × 2000 m', detail: `${WU} · 5 × 2000 m à ${P(p, 'race', 'allure semi')}, récup 1 min 30 · ${CD}`, km: 15, s: { n: 5, m: 2000, pace: 'race', rec: 90 } }),
      (p) => ({ code: 'VMA', title: '6 × 1000 m', detail: `${WU} · 6 × 1000 m à ${P(p, '10', 'allure 10 km')}, récup 1 min 30 · ${CD}`, km: 11, s: { n: 6, m: 1000, pace: '10', rec: 90 } }),
    ],
    Marathon: [
      (p) => ({ code: 'SE', title: 'Seuil 2 × 20 min', detail: `${WU} · 2 × 20 min à ${P(p, 'T', 'allure seuil')}, récup 3 min · ${CD}`, km: 15, s: { n: 2, sec: 1200, pace: 'T', rec: 180 } }),
      (p) => ({ code: 'AS', title: '3 × 5 km allure marathon', detail: `${WU} · 3 × 5 km à ${P(p, 'race', 'allure marathon')}, récup 1 km souple · ${CD}`, km: 20, s: { n: 3, m: 5000, pace: 'race', rec: 240 } }),
      (p) => ({ code: 'VMA', title: '6 × 1000 m', detail: `${WU} · 6 × 1000 m à ${P(p, '10', 'allure 10 km')}, récup 1 min 30 · ${CD}`, km: 11, s: { n: 6, m: 1000, pace: '10', rec: 90 } }),
    ],
  },
  affutage: [
    (p) => ({ code: 'AS', title: 'Rappel d’allure', detail: `${WU} · 4 × 1000 m à ${P(p, 'race', 'allure course')}, récup 2 min · ${CD}`, km: 9, s: { n: 4, m: 1000, pace: 'race', rec: 120 } }),
  ],
  course: [
    (p) => ({ code: 'AS', title: 'Rappel léger', detail: `Footing 25 min + 4 × 400 m à ${P(p, 'race', 'allure course')}, récup 1 min 30`, km: 7, s: { n: 4, m: 400, pace: 'race', rec: 90, wu: 1500, cd: 0 } }),
  ],
};

/** Séance de qualité d'une semaine (null si la phase n'en prévoit pas). */
export function qualityFor(mon) {
  const ph = phaseOf(mon);
  const g = getGoal();
  let list = LIB[ph.key];
  if (ph.key === 'specifique') list = LIB.specifique[g.dist];
  if (!list) return null;
  const n = Math.abs(Math.round(Date.parse(mon) / (7 * 86400000))) % list.length; // rotation d'une semaine à l'autre
  return list[n](planPaces());
}

/** Sortie longue du dimanche, adaptée à la phase. */
export function sundayFor(mon, variant) {
  const ph = phaseOf(mon);
  const base = SUNDAY_VARIANTS[variant];
  const p = planPaces();
  const g = getGoal();
  if (ph.key === 'specifique' && variant === 'solo') {
    const long = g.dist === 'Marathon' ? { km: 24, d: '1h45-2h, dont 3 × 15 min' } : g.dist === 'Semi' ? { km: 18, d: '1h20-1h30, dont 2 × 15 min' } : { km: 15, d: '1h05-1h15, dont 3 × 8 min' };
    return { ...base, title: 'Sortie longue avec rythme', detail: `${long.d} à ${P(p, g.dist === 'Marathon' ? 'race' : 'S', 'allure semi')} — la séance à ne pas rater`, km: long.km };
  }
  if (ph.key === 'foncier' && variant === 'solo') return { ...base, km: base.km + 2, detail: '1h10-1h25, EF/vallonné — la séance à ne pas rater' };
  if (ph.key === 'recup' || ph.key === 'affutage') return { ...base, km: Math.round(base.km * 0.75), detail: '50 min à 1h, tranquille' };
  return base;
}

/** Séance « course » le jour de l'objectif. */
export function raceSession() {
  const g = getGoal();
  if (!g) return null;
  const d = DISTANCES[g.dist];
  const p = planPaces();
  const pace = p && p.race ? ` · allure visée ${fmtPace(p.race)}/km` : '';
  return { code: '🏁', title: `🏁 ${g.name || d.label}`, detail: `${d.label}${g.target ? ` en ${fmtDuration(g.target)}` : ''}${pace}`, km: Math.round(d.m / 100) / 10 };
}

/** Prédiction du temps sur l'objectif, d'après la meilleure course récente. */
export function goalPrediction() {
  const g = getGoal();
  const ref = reference();
  if (!g || !ref || !DISTANCES[g.dist]) return null;
  return raceTime(ref.vdot, DISTANCES[g.dist].m);
}

/** VDOT qu'il faudrait pour le temps visé (pour dire si c'est réaliste). */
export const targetVdot = (g) => (g && g.target && DISTANCES[g.dist] ? vdot(DISTANCES[g.dist].m, g.target) : null);

// ---------- Re-génération des semaines à venir ----------

/**
 * Après un changement d'objectif ou de semaine type : on efface les séances prévues
 * (non faites, issues de la semaine type) des semaines suivantes, qui seront recréées.
 */
export function resetFutureWeeks(today = todayKey()) {
  const fromMon = addDays(mondayOf(today), 7);
  const gen = getMeta('generatedWeeks', []);
  const reset = gen.filter((m) => m >= fromMon);
  const days = new Set(reset.flatMap((m) => weekKeys(m)));
  for (const s of [...state.sessions.values()]) {
    if (days.has(s.origDate || s.date) && s.source === 'template' && s.status === 'planned') removeSession(s.id);
  }
  setMeta('generatedWeeks', gen.filter((m) => m < fromMon));
  return reset.length;
}

/** Résumé pour le coach Claude. */
export function planForCoach(today = todayKey()) {
  const g = getGoal();
  const mon = mondayOf(today);
  const weeks = Array.from({ length: 6 }, (_, i) => addDays(mon, 7 * i)).map((m) => {
    const t = weekTarget(m);
    const q = qualityFor(m);
    return { semaine_du: m, phase: t.phase.label, km_vises: `${t.min}-${t.max}`, qualite: q ? `${q.title} (${q.detail})` : null };
  });
  return {
    objectif: g ? { nom: g.name, date: g.date, distance: DISTANCES[g.dist] && DISTANCES[g.dist].label, temps_vise: g.target ? fmtDuration(g.target) : null } : null,
    jour_qualite: ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'][getQualityDay()],
    semaines: weeks,
  };
}

