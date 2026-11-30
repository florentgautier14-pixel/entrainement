// Planning : génère les séances d'une semaine depuis la semaine type, puis
// chaque séance vit sa vie (faite, décalée, annulée). Décaler = changer sa date.
import { state, saveSession, removeSession, getMeta, setMeta } from './db.js';
import { WEEK_TEMPLATE, SUNDAY_VARIANTS, RUN_SLOT } from './data/program.js';
import { RENFO, buildSteps, totalDuration } from './data/renfo.js';
import { weekKeys, weekday, addDays, fmtDuration } from './dates.js';

const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const KIND_ORDER = { run: 0, renfo: 1 };

function base(date, extra) {
  return { id: uid(), date, origDate: date, status: 'planned', createdAt: Date.now(), ...extra };
}

export function makeRun(date, r, source = 'template') {
  return base(date, { kind: 'run', slot: RUN_SLOT, title: r.title, detail: r.detail, km: r.km, optional: !!r.optional, source });
}

export function makeSunday(date, variant, source = 'template') {
  const v = SUNDAY_VARIANTS[variant];
  return base(date, { kind: 'run', variant, slot: v.slot, title: v.title, detail: v.detail, km: v.km, optional: false, source });
}

export function renfoDetail(letter) {
  return `${RENFO[letter].focus} · ⏱ ${fmtDuration(totalDuration(buildSteps(letter)))}`;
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
  weekKeys(mon).forEach((date, i) => {
    const t = WEEK_TEMPLATE[i + 1];
    if (t.run) saveSession(makeRun(date, t.run));
    if (t.sunday) saveSession(makeSunday(date, variant));
    if (t.renfo) saveSession(makeRenfo(date, t.renfo));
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

export function setVariant(id, variant) {
  const v = SUNDAY_VARIANTS[variant];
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

/** Lettre de renfo proposée pour une date (semaine type, sinon A). */
export function suggestedRenfo(date) {
  return WEEK_TEMPLATE[weekday(date)].renfo || 'A';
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
