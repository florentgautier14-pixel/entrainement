// Planning : génère les séances d'une semaine depuis la semaine type, puis
// chaque séance vit sa vie (faite, décalée, annulée). Décaler = changer sa date.
import { state, saveSession, removeSession, getMeta, setMeta } from './db.js';
import { SUNDAY_VARIANTS, RUN_SLOT } from './data/program.js';
import { getWeekType, RUN_TYPES, qualityDayFor, qualityFor, sundayFor, raceSession, testSession, raceOn, recoveringFrom, phaseOf, getGoal, weekTarget } from './plan.js';
import { bikeFor, bikeEq } from './bike.js';
import { RENFO, sessionDuration } from './data/renfo.js';
import { weekKeys, weekday, addDays, fmtDuration, mondayOf } from './dates.js';

const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const KIND_ORDER = { run: 0, bike: 0, renfo: 1 };

function base(date, extra) {
  return { id: uid(), date, origDate: date, status: 'planned', createdAt: Date.now(), ...extra };
}

export function makeRun(date, r, source = 'template') {
  return base(date, { kind: 'run', slot: RUN_SLOT, title: r.title, detail: r.detail, km: r.km, optional: !!r.optional, source });
}

export function makeSunday(date, variant, source = 'template') {
  const v = sundayFor(mondayOf(date), variant);
  return base(date, { kind: 'run', variant, slot: v.slot, title: v.title, detail: v.detail, km: v.km, optional: false, source });
}

/** Séance de qualité (fractionné, seuil, allure spécifique…) ou course objectif. */
export function makeQuality(date, q, source = 'template') {
  return base(date, { kind: 'run', quality: true, code: q.code, struct: q.s || null, slot: q.slot || RUN_SLOT, title: q.title, detail: q.detail, km: q.km, optional: false, source });
}

/** Champs d'une séance de vélo à la place d'une course ; `replaced` permet de revenir en arrière. */
function bikeFields(run, opts) {
  const { title, detail, min, eq, hard } = bikeFor(run, opts);
  const { kind, km, code, struct, variant, quality, eased, optional } = run;
  return {
    kind: 'bike', title, detail, min, planMin: min, eq, hard, km: null,
    quality: false, code: null, struct: null, variant: null, eased: null,
    replaced: { kind, title: run.title, detail: run.detail, km, code, struct, variant, quality, eased, optional },
  };
}

/** Vélo prévu dans la semaine type (à la place d'un footing) ou ajouté à la main. */
export function makeBike(date, r, source = 'template') {
  const run = makeRun(date, r, source);
  return { ...run, ...bikeFields(run, { soft: true }) };
}

export function renfoDetail(letter) {
  const { focus } = RENFO[letter];
  return `Pompes + tractions, puis ${focus[0].toLowerCase()}${focus.slice(1)} · ⏱ ${fmtDuration(sessionDuration(letter))}`;
}

export function makeRenfo(date, letter, source = 'template') {
  return base(date, {
    kind: 'renfo', renfo: letter, slot: 'matin',
    title: `Renfo ${letter} — ${RENFO[letter].title}`,
    detail: renfoDetail(letter),
    optional: source === 'template',
    source,
  });
}

/** Crée les séances de la semaine (une seule fois par semaine, à partir du début du suivi). */
export function ensureWeek(mon) {
  const start = getMeta('startWeek');
  if (!start || mon < start) return;
  const generated = getMeta('generatedWeeks', []);
  if (generated.includes(mon)) return;
  setMeta('generatedWeeks', [...generated, mon]);

  const variant = getMeta('sundayDefault', 'solo');
  const week = getWeekType();
  const phase = phaseOf(mon);
  const quality = qualityFor(mon);
  const qDay = qualityDayFor(mon);
  const goal = getGoal();
  const light = phase.key === 'recup' || phase.key === 'affutage' || phase.key === 'course' || phase.key === 'test';
  // Prépa (foncier, spécifique) : les footings s'allongent pour coller au volume visé de la semaine.
  let scale = 1;
  if (phase.key === 'foncier' || phase.key === 'specifique') {
    let fixed = 0;
    let easy = 0;
    weekKeys(mon).forEach((date, i) => {
      const t = week[i + 1] || {};
      if (quality && i + 1 === qDay) fixed += quality.km;
      else if (t.run === 'sl') fixed += sundayFor(mon, variant).km;
      else if (RUN_TYPES[t.run] && RUN_TYPES[t.run].km) easy += RUN_TYPES[t.run].km;
    });
    if (easy) scale = Math.max(1, (weekTarget(mon).max - fixed) / easy);
  }
  const easyRun = (r, date) => {
    if (recoveringFrom(date)) return { ...r, title: 'Footing facile ou repos', km: Math.max(5, Math.round(r.km * 0.7)), detail: '30 min très facile, ou repos : récupération de la course', optional: true };
    if (light) return { ...r, km: Math.max(5, Math.round(r.km * 0.7)), detail: `${r.detail} · semaine légère` };
    if (scale <= 1.05) return r;
    const km = Math.min(16, Math.round(r.km * scale));
    const detail = /\d+(-\d+)? min/.test(r.detail) ? r.detail.replace(/\d+(-\d+)? min/, `~${km} km`) : `${r.detail} · ~${km} km`;
    return { ...r, km, detail };
  };
  weekKeys(mon).forEach((date, i) => {
    const wd = i + 1;
    const t = week[wd] || {};
    const isRace = goal && goal.date === date;
    const test = raceOn(date);
    if (isRace) saveSession(makeQuality(date, raceSession()));
    else if (test) saveSession(makeQuality(date, testSession(test)));
    else if (quality && wd === qDay) saveSession(makeQuality(date, quality));
    else if (t.run === 'sl') saveSession(makeSunday(date, variant));
    else if (t.run === 'velo') saveSession(makeBike(date, easyRun(RUN_TYPES.ef, date)));
    else if (RUN_TYPES[t.run] && RUN_TYPES[t.run].title) {
      // Semaine légère (récup, affûtage, course) : footings plus courts ; prépa : plus longs.
      saveSession(makeRun(date, easyRun(RUN_TYPES[t.run], date)));
    }
    // Pas de renfo le jour de la course ni la veille.
    const next = addDays(date, 1);
    const raceEve = (goal && next === goal.date) || raceOn(next);
    if (t.renfo && !isRace && !test && !raceEve) saveSession(makeRenfo(date, t.renfo));
  });
}

export function sessionsOn(date) {
  return [...state.sessions.values()]
    .filter((s) => s.date === date)
    .sort((a, b) =>
      (a.status === 'cancelled') - (b.status === 'cancelled') ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.createdAt - b.createdAt);
}

function update(id, patch) {
  const s = state.sessions.get(id);
  if (!s) return null;
  const next = { ...s, ...patch, updatedAt: Date.now() };
  saveSession(next);
  return next;
}

export const getSession = (id) => state.sessions.get(id);
export const markDone = (id, extra = {}) => update(id, { status: 'done', doneAt: Date.now(), ...extra });
export const markPlanned = (id) => update(id, { status: 'planned', doneAt: null });
export const cancelSession = (id) => update(id, { status: 'cancelled' });
export const restoreSession = (id) => update(id, { status: 'planned' });
export const moveSession = (id, date) => update(id, { date });
export const setKm = (id, km) => update(id, { km });

export const setMin = (id, min) => update(id, { min });

/** Remplace une course prévue par du vélo (soft : version souple d'une séance de qualité). */
export function replaceByBike(id, opts) {
  const s = state.sessions.get(id);
  return s && s.kind === 'run' ? update(id, bikeFields(s, opts)) : null;
}

/** Remet la course d'origine. */
export function restoreRun(id) {
  const s = state.sessions.get(id);
  if (!s || !s.replaced) return null;
  return update(id, { ...s.replaced, replaced: null, min: null, planMin: null, eq: null, hard: false });
}

export function setVariant(id, variant) {
  const s = state.sessions.get(id);
  const v = s ? sundayFor(mondayOf(s.date), variant) : SUNDAY_VARIANTS[variant];
  return update(id, { variant, slot: v.slot, title: v.title, detail: v.detail, km: v.km });
}

export function deleteSession(id) {
  const s = state.sessions.get(id);
  // Une sortie Strava supprimée à la main ne doit pas revenir à la synchro suivante.
  if (s && s.stravaId) setMeta('stravaIgnored', [...getMeta('stravaIgnored', []), s.stravaId]);
  removeSession(id);
}

const round1 = (km) => Math.round(km * 10) / 10;
const slotFromHour = (h) => (h < 11 ? 'matin' : h < 15 ? 'midi' : 'soir');

/** Associe une activité Strava à une séance existante (et la coche). */
export function linkActivity(id, a) {
  const s = state.sessions.get(id);
  return update(id, {
    status: 'done',
    doneAt: (s && s.doneAt) || Date.now(),
    km: round1(a.km),
    stravaId: a.id,
    stravaName: a.name,
  });
}

/** Associe une sortie vélo Strava à la séance de vélo du jour. Renvoie false s'il n'y en a pas. */
export function linkBike(a) {
  const ss = sessionsOn(a.date).filter((s) => s.kind === 'bike' && s.status !== 'cancelled' && !s.stravaId);
  const target = ss.find((s) => s.status === 'done') || ss.find((s) => s.status === 'planned');
  if (!target) return false;
  update(target.id, { status: 'done', doneAt: target.doneAt || Date.now(), min: Math.round((a.moving || a.elapsed) / 60), stravaId: a.id, stravaName: a.name });
  return true;
}

/**
 * Activité HIIT Strava (= renfo A à E) : coche le renfo prévu ce jour-là, ou en crée un « fait ».
 * Si un renfo est déjà fait ce jour-là (lecteur guidé), on lui rattache simplement l'activité.
 * Renvoie true si une séance a été cochée ou créée.
 */
export function linkRenfo(a) {
  const ss = sessionsOn(a.date).filter((s) => s.kind === 'renfo' && s.status !== 'cancelled' && !s.stravaId);
  const done = ss.find((s) => s.status === 'done');
  if (done) { update(done.id, { stravaId: a.id, stravaName: a.name }); return false; }
  const planned = ss.find((s) => s.status === 'planned');
  if (planned) { update(planned.id, { status: 'done', doneAt: Date.now(), stravaId: a.id, stravaName: a.name }); return true; }
  const s = makeRenfo(a.date, suggestedRenfo(a.date), 'strava');
  Object.assign(s, { status: 'done', doneAt: Date.now(), stravaId: a.id, stravaName: a.name });
  saveSession(s);
  return true;
}

/** Feu orange / rouge : la séance de qualité du jour devient un footing facile (réversible). */
export function easeSession(id) {
  const s = state.sessions.get(id);
  if (!s || !s.quality) return null;
  return update(id, { quality: false, eased: { title: s.title, detail: s.detail, km: s.km, code: s.code, struct: s.struct }, title: 'Footing EF (allégé)', detail: `Footing facile 40 min, à la place de : ${s.title}`, km: 8, code: null, struct: null });
}

export function restoreQuality(id) {
  const s = state.sessions.get(id);
  if (!s || !s.eased) return null;
  return update(id, { quality: true, ...s.eased, eased: null });
}

export const markWatch = (id) => update(id, { watchAt: Date.now() });

/** Ressenti après une séance : effort perçu (1-10) et douleur éventuelle. */
export const setFeel = (id, { rpe, pain }) => update(id, { rpe, pain: pain || null });

/** Crée une séance « faite » à partir d'une sortie Strava non prévue au planning. */
export function addFromStrava(a) {
  const s = makeRun(a.date, { title: a.name || 'Sortie', detail: 'Ajoutée depuis Strava', km: round1(a.km) }, 'strava');
  Object.assign(s, { status: 'done', doneAt: Date.now(), stravaId: a.id, stravaName: a.name, slot: slotFromHour(a.hour ?? 12) });
  saveSession(s);
  return s;
}

export function addRun(date) {
  const s = makeRun(date, { title: 'Footing', detail: 'Séance ajoutée', km: 8 }, 'manual');
  saveSession(s);
  return s;
}

export function addBike(date) {
  const s = makeBike(date, RUN_TYPES.ef, 'manual');
  saveSession(s);
  return s;
}

export function addSundayLike(date, variant) {
  const s = makeSunday(date, variant, 'manual');
  saveSession(s);
  return s;
}

export function addRenfo(date, letter) {
  const s = makeRenfo(date, letter, 'manual');
  saveSession(s);
  return s;
}

/** Km course réalisés sur la semaine (séances course cochées). */
export function weekKm(mon) {
  const days = new Set(weekKeys(mon));
  let km = 0;
  for (const s of state.sessions.values()) {
    if (s.kind === 'run' && s.status === 'done' && days.has(s.date)) km += Number(s.km) || 0;
  }
  return km;
}

/** Vélo fait sur la semaine, en km de course équivalents (jamais mélangé aux vrais km). */
export function weekBikeEq(mon) {
  const eq = weekKeys(mon).flatMap(sessionsOn).filter((s) => s.status === 'done').reduce((t, s) => t + bikeEq(s), 0);
  return Math.round(eq * 10) / 10;
}

/** Lettre de renfo proposée pour une date (semaine type, sinon A). */
export function suggestedRenfo(date) {
  return (getWeekType()[weekday(date)] || {}).renfo || 'A';
}

/** Valide une séance de renfo guidée : coche celle du jour si elle existe, sinon en crée une. */
export function completeRenfo(date, letter) {
  const today = sessionsOn(date).filter((s) => s.kind === 'renfo' && s.status !== 'cancelled');
  const target = today.find((s) => s.renfo === letter && s.status === 'planned') || today.find((s) => s.status === 'planned');
  if (target) {
    if (target.renfo !== letter) {
      return update(target.id, { status: 'done', doneAt: Date.now(), renfo: letter, title: `Renfo ${letter} — ${RENFO[letter].title}`, detail: renfoDetail(letter) });
    }
    return markDone(target.id);
  }
  const s = makeRenfo(date, letter, 'manual');
  s.status = 'done';
  s.doneAt = Date.now();
  saveSession(s);
  return s;
}

export { addDays };
