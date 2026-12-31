// Contexte envoyé au serveur pour que Claude connaisse ton programme, ta routine
// et tes séances (ces données ne vivent que sur le téléphone).
import { state, getMeta } from './db.js';
import { todayKey, addDays, mondayOf, fmtDuration } from './dates.js';
import { SUNDAY_VARIANTS } from './data/program.js';
import { getWeekType, RUN_TYPES, planForCoach, weekTarget } from './plan.js';
import { bikeEq } from './bike.js';
import { currentVariant } from './data/variants.js';
import { RENFO } from './data/renfo.js';
import { phaseInfo } from './data/daily.js';
import { currentStreak, bestStreak, isValidated } from './streak.js';
import { records } from './strava/stats.js';
import { pacesForCoach } from './paces.js';
import { readiness, loadStatus } from './readiness.js';
import { getWakeTime } from './health/sleep.js';
import { isPaired, getServer, saveServer, sendContext, fetchInsights } from './server.js';

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export function buildContext() {
  const today = todayKey();
  const from = addDays(mondayOf(today), -49);

  const week = getWeekType();
  const program = Object.fromEntries(Object.entries(week).map(([wd, t]) => [JOURS[wd - 1], {
    course: t.run === 'sl' ? `sortie principale : ${SUNDAY_VARIANTS.solo.detail} ou ${SUNDAY_VARIANTS.groupe.detail}` : RUN_TYPES[t.run] && RUN_TYPES[t.run].title ? `${RUN_TYPES[t.run].title} (${RUN_TYPES[t.run].detail})` : 'repos',
    renfo: t.renfo ? `${t.renfo} — ${RENFO[t.renfo].title} (optionnel)` : null,
  }]));

  const sessions = [...state.sessions.values()]
    .filter((s) => s.date >= from && s.date <= addDays(today, 7))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => ({ date: s.date, type: s.kind, qualite: s.quality ? s.detail : undefined, ressenti: s.rpe ? `${s.rpe}/10` : undefined, douleur: s.pain || undefined, titre: s.title, statut: s.status, renfo: s.renfo || undefined, km: s.kind === 'run' ? s.km : undefined, velo: s.kind === 'bike' ? { minutes: s.min, detail: s.detail, equivalent_km_course: bikeEq(s), remplace: s.replaced ? s.replaced.title : undefined } : undefined, facultatif: !!s.optional }));

  const weeks = {};
  for (const s of sessions) {
    if (s.date > today) continue;
    const w = (weeks[mondayOf(s.date)] ||= { semaine_du: mondayOf(s.date), course_prevue: 0, course_faite: 0, velo_fait: 0, velo_equivalent_km: 0, renfo_fait: 0, annulees: 0 });
    if (s.statut === 'cancelled') w.annulees++;
    else if (s.type === 'run') { if (!s.facultatif) w.course_prevue++; if (s.statut === 'done') w.course_faite++; }
    else if (s.type === 'bike') { if (s.statut === 'done') { w.velo_fait++; w.velo_equivalent_km += s.velo.equivalent_km_course; } }
    else if (s.type === 'renfo' && s.statut === 'done') w.renfo_fait++;
  }

  const pull = {};
  let validated = 0;
  for (let k = from; k <= today; k = addDays(k, 1)) {
    const d = state.daily.get(k);
    if (isValidated(d)) validated++;
    if (d && d.pullups) (pull[mondayOf(k)] ||= []).push(d.pullups);
  }
  const ph = phaseInfo(getMeta('pullStart', today), today);
  const { count } = currentStreak(today);

  const recs = {};
  for (const r of records()) if (r.best) recs[r.label] = `${fmtDuration(r.best.t)} (${r.best.date || '?'})`;

  return {
    updatedAt: new Date().toISOString(),
    athleteNote: getMeta('athleteNote', ''),
    wakeTime: getWakeTime(),
    notifyBedtime: getMeta('notifyBedtime', true),
    renfoTime: getMeta('renfoTime', '06:45'),
    notifyRenfo: getMeta('notifyRenfo', true),
    kmTarget: (({ min, max }) => ({ min, max }))(weekTarget(mondayOf(today))),
    plan: planForCoach(today),
    program,
    sessions,
    sessionsByWeek: Object.values(weeks),
    routine: {
      description: '20 pompes + tractions chaque jour (progression depuis zéro), une série de chaque au début de chaque renfo',
      serie_actuelle_jours: count,
      record_serie_jours: bestStreak(),
      jours_valides_8_semaines: validated,
      phase_tractions: `phase ${ph.n} (${ph.title}), semaine ${ph.week} : ${ph.target}`,
      variante_pompes: ((v) => `niveau ${v.i + 1}/${v.total} : ${v.title}, ${v.dose} par jour`)(currentVariant('push', today)),
      variante_tractions: ((v) => `niveau ${v.i + 1}/${v.total} : ${v.title}, ${v.dose} par jour`)(currentVariant('pull', today)),
      tractions_par_semaine: Object.entries(pull).map(([k, v]) => ({ semaine_du: k, max: Math.max(...v), jours: v.length })),
    },
    records: recs,
    allures: pacesForCoach(),
    feu_du_jour: (({ label, reasons }) => ({ label, raisons: reasons.map((r) => r.text) }))(readiness(today)),
    charge: loadStatus(today),
  };
}

const EVERY = 30 * 60 * 1000;

/** Envoie le contexte (au plus toutes les 30 min) et récupère les analyses. */
export async function syncCoach({ force = false } = {}) {
  if (!isPaired() || !navigator.onLine) return null;
  const s = getServer();
  if (!force && Date.now() - (s.ctxAt || 0) < EVERY) return null;
  try {
    await sendContext(buildContext());
    saveServer({ ctxAt: Date.now(), lastError: null });
    return await fetchInsights();
  } catch (e) {
    saveServer({ lastError: e.message });
    return null;
  }
}
