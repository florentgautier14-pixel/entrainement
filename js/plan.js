// Plan d'entraînement (v5.0) : objectif de course, phases et semaine type réglable.
//
// Sans objectif : phase « Entretien », la semaine type telle quelle.
// Avec un objectif (date + distance), les semaines qui précèdent la course sont découpées en
//   Foncier → Spécifique → Affûtage → Course, avec une semaine de récup toutes les 4 semaines,
// et une semaine de récup juste après la course.
// La phase change le volume visé et transforme le jour de qualité en vraie séance (allures perso).
import { getMeta, setMeta, state, removeSession } from './db.js';
import { todayKey, mondayOf, addDays, weekKeys, diffDays, fmtDuration } from './dates.js';
import { KM_TARGET, SUNDAY_VARIANTS } from './data/program.js';
import { reference, paceTable, raceTime, vdot, fmtPace } from './paces.js';

// ---------- Objectif ----------

// prep : durée de la prépa par défaut (semaines avant la semaine de course) ; avant, on reste en entretien.
// peak : volume au pic = volume de référence (max) × peak ; longMax : plus longue sortie longue (km).
export const DISTANCES = {
  '5K': { label: '5 km', m: 5000, aff: 1, spec: 5, prep: 10, peak: 1.15, longMax: 16 },
  '10K': { label: '10 km', m: 10000, aff: 1, spec: 6, prep: 12, peak: 1.25, longMax: 18 },
  Semi: { label: 'Semi-marathon', m: 21097.5, aff: 1, spec: 7, prep: 16, peak: 1.4, longMax: 22 },
  Marathon: { label: 'Marathon', m: 42195, aff: 2, spec: 8, prep: 22, peak: 1.8, longMax: 30 },
};

/** { name, date: 'YYYY-MM-DD', dist: '10K'…, target: secondes | null, start?: lundi 'YYYY-MM-DD', peak?: km } */
export const getGoal = () => getMeta('goal', null);
export const setGoal = (g) => setMeta('goal', g);

// ---------- Courses test (v6.2) ----------
// Une course pendant la prépa : semaine allégée avant, quelques jours faciles après,
// et la récup prévue juste avant est remplacée par cette semaine allégée.

/** Jours faciles après une course test, selon la distance. */
const EASY_AFTER = { '5K': 2, '10K': 3, Semi: 5 };
export const TEST_DISTANCES = Object.keys(EASY_AFTER);

/** [{ id, name, date: 'YYYY-MM-DD', dist: '5K' | '10K' | 'Semi', note? }], par date. */
export const getRaces = () => getMeta('races', []);
export const setRaces = (list) => setMeta('races', [...list].sort((a, b) => a.date.localeCompare(b.date)));

/** Course test du jour (l'objectif principal passe avant). */
export function raceOn(date) {
  const g = getGoal();
  return g && g.date === date ? null : getRaces().find((r) => r.date === date) || null;
}

const raceInWeek = (mon) => weekKeys(mon).map(raceOn).find(Boolean) || null;

/** Course test courue dans les jours précédents, tant qu'il faut rester facile. */
export const recoveringFrom = (date) => getRaces().find((r) => {
  const n = diffDays(r.date, date);
  return raceOn(r.date) && n > 0 && n <= EASY_AFTER[r.dist];
}) || null;

/** Semaines dont le contenu dépend d'une course test : la précédente, la sienne, la suivante. */
export const weeksAround = (date) => [-7, 0, 7].map((n) => addDays(mondayOf(date), n));

// ---------- Semaine type réglable ----------

/** Types de course possibles pour un jour de la semaine type. */
export const RUN_TYPES = {
  none: { label: 'Repos' },
  ef: { label: 'Footing EF', title: 'Footing EF', detail: 'Footing facile 40-50 min', km: 9, optional: true },
  efrepos: { label: 'EF ou repos', title: 'EF ou repos', detail: "Footing facile, ou repos si fatigué", km: 8, optional: true },
  ld: { label: 'Footing + lignes droites', title: 'Footing + lignes droites', detail: 'Footing + 6 lignes droites de 80 m', km: 8, optional: true },
  court: { label: 'Footing court', title: 'Footing court ou repos', detail: 'Au feeling, 30 min', km: 6, optional: true },
  velo: { label: "🚴 Vélo d'intérieur", title: "Vélo d'intérieur", detail: 'Vélo souple à la place du footing, durée adaptée à la semaine', km: 9, optional: true },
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
  test: { label: 'Course test', icon: '🏁', color: 'flame', vol: 0.75, text: 'Semaine allégée : footings courts, un petit rappel d’allure, et la course.' },
  affutage: { label: 'Affûtage', icon: '🪶', color: 'flame', vol: 0.7, text: 'Volume en baisse, un rappel d’allure : on arrive frais.' },
  course: { label: 'Semaine de course', icon: '🏁', color: 'flame', vol: 0.5, text: 'Footings courts, un petit rappel d’allure en début de semaine, et la course.' },
};

const weeksBetween = (mon, raceMon) => Math.round((Date.parse(raceMon) - Date.parse(mon)) / (7 * 86400000));

/** Lundi de début de prépa proposé par défaut (avant : entretien). */
export function defaultPrepStart(g) {
  const d = g && DISTANCES[g.dist];
  return d && g.date ? addDays(mondayOf(g.date), -7 * d.prep) : null;
}

/** Nombre de semaines de prépa (avant la semaine de course) pour l'objectif. */
function prepWeeks(g) {
  const d = DISTANCES[g.dist];
  const start = g.start ? mondayOf(g.start) : defaultPrepStart(g);
  // Au moins l'affûtage + 2 semaines, au plus 30 semaines.
  return Math.min(30, Math.max(d.aff + 2, weeksBetween(start, mondayOf(g.date))));
}

/** Volume au pic proposé (km/sem, max de la fourchette), arrondi à 5 km. */
export function defaultPeakKm(dist) {
  const d = DISTANCES[dist];
  return d ? Math.round((getBaseKm().max * d.peak) / 5) * 5 : getBaseKm().max;
}

/**
 * Phase d'une semaine (lundi) : { key, ...PHASES[key], weeksToRace, prepIdx, prepLen }.
 * race : course test de la semaine ; after : course test dont on récupère en début de semaine.
 */
export function phaseOf(mon) {
  const p = goalPhase(mon);
  const race = raceInWeek(mon);
  // L'affûtage, la semaine de l'objectif et la récup qui suit gardent leur logique.
  const free = p.key === 'entretien' || p.prepIdx != null;
  if (race && free) return { ...p, key: 'test', ...PHASES.test, race };
  const after = recoveringFrom(mon);
  if (after && free && p.key !== 'recup') {
    return { ...p, after, text: `${EASY_AFTER[after.dist]} jours faciles après la course, puis on reprend. ${p.text}` };
  }
  return p;
}

function goalPhase(mon) {
  const g = getGoal();
  if (!g || !g.date || !DISTANCES[g.dist]) return { key: 'entretien', ...PHASES.entretien, weeksToRace: null };
  const d = DISTANCES[g.dist];
  const w = weeksBetween(mon, mondayOf(g.date));
  const len = prepWeeks(g);
  let key;
  let idx = null; // 0 = première semaine de prépa
  if (w < -1 || w > len) key = 'entretien';
  else if (w === -1) key = 'recup';
  else if (w === 0) key = 'course';
  else if (w <= d.aff) key = 'affutage';
  else {
    idx = len - w;
    // Une semaine de récup toutes les 4 semaines, comptées depuis le début de la prépa.
    // Pas de récup juste avant l'affûtage (on arriverait trop frais trop tôt).
    // Ni juste avant une course test : sa semaine allégée fait office de récup.
    if ((idx + 1) % 4 === 0 && w - d.aff > 2 && !raceInWeek(addDays(mon, 7))) key = 'recup';
    else key = w - d.aff <= d.spec ? 'specifique' : 'foncier';
  }
  return { key, ...PHASES[key], weeksToRace: w >= 0 ? w : null, prepIdx: idx, prepLen: len };
}

/**
 * Volume visé pour une semaine (km), arrondi.
 * Pendant la prépa, le volume monte progressivement du volume de référence jusqu'au pic,
 * atteint ~4 semaines avant l'affûtage puis tenu ; récup = -30 % ; affûtage en baisse.
 */
export function weekTarget(mon) {
  const base = getBaseKm();
  const p = phaseOf(mon);
  const g = getGoal();
  const ratio = base.min / base.max;
  const range = (max) => ({ min: Math.round(max * ratio), max: Math.round(max), phase: p });
  const cut = p.key === 'test' ? p.vol : p.after ? 0.85 : 1;
  // Hors prépa (entretien, ou course test avant le début de la prépa).
  if (!g || !DISTANCES[g.dist] || p.key === 'entretien' || (p.key === 'test' && p.prepIdx == null)) return range(base.max * cut);
  const d = DISTANCES[g.dist];
  const peak = Math.max(base.max, Number(g.peak) || defaultPeakKm(g.dist));
  const w = p.weeksToRace;
  if (p.key === 'course') return range(peak * 0.4);
  if (p.key === 'recup' && w == null) return range(base.max * 0.7); // semaine après la course
  if (p.key === 'affutage') return range(peak * (w === 1 ? 0.6 : 0.75));
  const build = Math.max(1, p.prepLen - d.aff - 4); // semaines pour monter jusqu'au pic
  const f = Math.min(1, (p.prepIdx + 1) / build);
  const vol = base.max + (peak - base.max) * f;
  return { ...range(p.key === 'recup' ? vol * 0.7 : vol * cut), ramp: f };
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

const TEST_PACE = { '5K': 'I', '10K': '10', Semi: 'S' };

/**
 * Jour de la séance de qualité pour une semaine donnée : repoussé après les jours faciles
 * qui suivent une course test, null s'il n'y a plus la place ou si une course est trop proche.
 */
export function qualityDayFor(mon) {
  let wd = getQualityDay();
  while (wd <= 5 && recoveringFrom(addDays(mon, wd - 1))) wd++;
  if (wd > 5) return null;
  const date = addDays(mon, wd - 1);
  return [0, 1, 2].some((n) => raceOn(addDays(date, n))) ? null : wd;
}

/** Séance de qualité d'une semaine (null si la phase n'en prévoit pas). */
export function qualityFor(mon) {
  const ph = phaseOf(mon);
  if (!qualityDayFor(mon)) return null;
  if (ph.key === 'test') {
    const pace = TEST_PACE[ph.race.dist];
    return { code: 'AS', title: 'Rappel léger', detail: `Footing 25 min + 4 × 400 m à ${P(planPaces(), pace, 'allure course')}, récup 1 min 30`, km: 7, s: { n: 4, m: 400, pace, rec: 90, wu: 1500, cd: 0 } };
  }
  const g = getGoal();
  let list = LIB[ph.key];
  if (ph.key === 'specifique') list = LIB.specifique[g.dist];
  if (!list) return null;
  const n = Math.abs(Math.round(Date.parse(mon) / (7 * 86400000))) % list.length; // rotation d'une semaine à l'autre
  return list[n](planPaces());
}

/** Km de la sortie longue d'une semaine de prépa (foncier, spécifique). */
export function longKm(mon) {
  const g = getGoal();
  const ph = phaseOf(mon);
  if (!g || !DISTANCES[g.dist] || !['foncier', 'specifique'].includes(ph.key)) return null;
  // Elle s'allonge au même rythme que le volume : de la sortie longue habituelle au plafond.
  const start = SUNDAY_VARIANTS.solo.km;
  const km = start + (DISTANCES[g.dist].longMax - start) * (weekTarget(mon).ramp || 0);
  return Math.round(ph.after ? km * 0.85 : km); // plus courte la semaine qui suit une course test
}

/** Sortie longue du dimanche, adaptée à la phase. */
export function sundayFor(mon, variant) {
  const ph = phaseOf(mon);
  const base = SUNDAY_VARIANTS[variant];
  const p = planPaces();
  const g = getGoal();
  const km = longKm(mon);
  if (ph.key === 'specifique' && variant === 'solo') {
    const part = g.dist === 'Marathon' ? `dont 3 × 15 min à ${P(p, 'race', 'allure marathon')}` : g.dist === 'Semi' ? `dont 2 × 15 min à ${P(p, 'S', 'allure semi')}` : `dont 3 × 8 min à ${P(p, 'S', 'allure semi')}`;
    return { ...base, title: 'Sortie longue avec rythme', detail: `~${km} km, ${part} — la séance à ne pas rater`, km };
  }
  if (ph.key === 'foncier' && variant === 'solo') return { ...base, km, detail: `~${km} km en endurance, vallonné — la séance à ne pas rater` };
  if (['recup', 'affutage', 'test'].includes(ph.key)) return { ...base, km: Math.round(base.km * 0.75), detail: '50 min à 1h, tranquille' };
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

/** Séance « course » le jour d'une course test. */
export function testSession(r) {
  const d = DISTANCES[r.dist];
  const p = planPaces();
  const pace = p && p[TEST_PACE[r.dist]];
  return { code: '🏁', slot: 'matin', title: `🏁 ${r.name || d.label}`, detail: [d.label, r.note, pace && `repère sur le plat ${fmtPace(pace)}/km`].filter(Boolean).join(' · '), km: Math.round(d.m / 100) / 10 };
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
 * only : limite la remise à zéro à certaines semaines (lundis).
 */
export function resetFutureWeeks(today = todayKey(), only = null) {
  const fromMon = addDays(mondayOf(today), 7);
  const gen = getMeta('generatedWeeks', []);
  const reset = gen.filter((m) => m >= fromMon && (!only || only.includes(m)));
  const days = new Set(reset.flatMap((m) => weekKeys(m)));
  for (const s of [...state.sessions.values()]) {
    if (days.has(s.origDate || s.date) && s.source === 'template' && s.status === 'planned') removeSession(s.id);
  }
  setMeta('generatedWeeks', gen.filter((m) => !reset.includes(m)));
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
    courses_test: getRaces().filter((r) => r.date >= today).map((r) => ({ nom: r.name, date: r.date, distance: DISTANCES[r.dist].label, note: r.note || undefined })),
    jour_qualite: ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'][getQualityDay()],
    semaines: weeks,
  };
}

