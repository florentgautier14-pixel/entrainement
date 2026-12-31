// Synchronisation Strava :
//  1. récupère les nouvelles activités (copie locale),
//  2. coche automatiquement les séances de course du planning (km réels),
//  3. lit le détail des sorties (best efforts + segments), par lots,
//  4. met à jour les segments suivis (favoris + segments fréquents) et leur KOM.
// Budget de requêtes par synchro : < 100 (limite Strava par tranche de 15 min).
import { state, getMeta, setMeta, saveActivities, clearActivities } from '../db.js';
import { api, parseTime, RateLimitError } from './api.js';
import { getStrava, saveStrava, isConnected } from './auth.js';
import { ensureWeek, sessionsOn, linkActivity, addFromStrava, linkRenfo, linkBike } from '../planner.js';
import { BIKE_SPORTS } from '../bike.js';
import { mondayOf } from '../dates.js';

export const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun']);
export const HIIT_TYPES = new Set(['HighIntensityIntervalTraining', 'Crossfit', 'WeightTraining', 'Workout']);
const DETAIL_BUDGET = 75;
const SEGMENT_BUDGET = 15;
const SEGMENT_TTL = 7 * 24 * 3600 * 1000;
const AUTO_SYNC_EVERY = 15 * 60 * 1000;

let running = null;
export const isSyncing = () => !!running;

/** Lance une synchro (une seule à la fois). */
export function sync(opts = {}) {
  if (!running) running = doSync(opts).finally(() => { running = null; });
  return running;
}

/** Synchro automatique si la dernière date de plus de 15 min. */
export function syncIfStale(opts) {
  if (!isConnected() || running || !navigator.onLine) return null;
  if (Date.now() - (getStrava().lastSync || 0) < AUTO_SYNC_EVERY) return null;
  return sync(opts);
}

/** Repart de zéro (activités, détails, segments). */
export async function resetSync() {
  await clearActivities();
  setMeta('segments', {});
  saveStrava({ cursor: null, lastSync: 0 });
}

function compact(a) {
  const local = a.start_date_local || a.start_date;
  return {
    id: a.id,
    name: a.name,
    sport: a.sport_type || a.type,
    run: RUN_TYPES.has(a.sport_type || a.type),
    date: local.slice(0, 10),
    hour: Number(local.slice(11, 13)),
    epoch: Math.floor(Date.parse(a.start_date) / 1000),
    km: (a.distance || 0) / 1000,
    moving: a.moving_time,
    elapsed: a.elapsed_time,
    elev: a.total_elevation_gain,
    effort: a.suffer_score ?? null,   // « effort relatif » Strava (charge d'entraînement)
    hr: a.average_heartrate ?? null,
  };
}

const defaultStart = () => Math.floor(new Date(new Date().getFullYear() - 1, 0, 1).getTime() / 1000);

async function fetchActivities(report, onProgress) {
  const s = getStrava();
  // v5.1 : on relit une fois tout l'historique pour récupérer l'effort relatif (charge).
  const after = s.cursor && state.activities.size && s.effortV ? s.cursor : defaultStart();
  let page = 1;
  let maxEpoch = 0;
  for (;;) {
    onProgress(`Activités Strava (page ${page})…`);
    const list = await api('/athlete/activities', { after, per_page: 100, page });
    const batch = list.map((a) => {
      const c = compact(a);
      maxEpoch = Math.max(maxEpoch, c.epoch);
      if (!state.activities.has(c.id)) report.newActivities++;
      return { ...(state.activities.get(c.id) || {}), ...c };
    });
    await saveActivities(batch);
    if (maxEpoch) saveStrava({ cursor: maxEpoch - 1 });
    if (list.length < 100) break;
    page++;
  }
  if (!s.effortV) saveStrava({ effortV: 1 });
}

/** Coche les séances de course correspondant aux sorties Strava (depuis le début du suivi). */
export function applyToPlan() {
  const start = getMeta('startWeek');
  if (!start) return 0;
  const ignored = new Set(getMeta('stravaIgnored', []));
  const linked = new Set([...state.sessions.values()].filter((s) => s.stravaId).map((s) => s.stravaId));
  const runs = [...state.activities.values()]
    .filter((a) => a.run && a.date >= start && !linked.has(a.id) && !ignored.has(a.id))
    .sort((a, b) => a.epoch - b.epoch);

  let n = 0;
  for (const a of runs) {
    ensureWeek(mondayOf(a.date));
    const candidates = sessionsOn(a.date).filter((s) => s.kind === 'run' && !s.stravaId && s.status !== 'cancelled');
    const target = candidates.find((s) => s.status === 'done') || candidates.find((s) => s.status === 'planned');
    if (target) linkActivity(target.id, a);
    else addFromStrava(a);
    n++;
  }

  // Vélo Strava : coche la séance de vélo du jour s'il y en a une (sinon la sortie reste « hors course »).
  const rides = [...state.activities.values()]
    .filter((a) => BIKE_SPORTS.has(a.sport) && a.date >= start && (a.moving || 0) >= 600 && !linked.has(a.id) && !ignored.has(a.id))
    .sort((a, b) => a.epoch - b.epoch);
  for (const a of rides) if (linkBike(a)) n++;

  // HIIT Strava = renfo de l'appli (A à E) : coche le renfo du jour.
  const hiit = [...state.activities.values()]
    .filter((a) => HIIT_TYPES.has(a.sport) && a.date >= start && (a.moving || 0) >= 300 && !linked.has(a.id) && !ignored.has(a.id))
    .sort((a, b) => a.epoch - b.epoch);
  for (const a of hiit) {
    ensureWeek(mondayOf(a.date));
    if (linkRenfo(a)) n++;
  }
  return n;
}

// À (re)lire : sorties jamais analysées, et une seule nouvelle tentative pour
// celles analysées par une ancienne version sans « best efforts » (records).
const needsDetail = (a) => a.run && (!a.detail || (!(a.bestEfforts || []).length && !a.beRetried && a.km >= 1));

async function fetchDetails(report, onProgress) {
  const pending = [...state.activities.values()]
    .filter(needsDetail)
    .sort((a, b) => b.epoch - a.epoch);
  const todo = pending.slice(0, DETAIL_BUDGET);
  for (let i = 0; i < todo.length; i++) {
    onProgress(`Analyse des sorties ${i + 1}/${todo.length}…`);
    const d = await api(`/activities/${todo[i].id}`, { include_all_efforts: true });
    await saveActivities([{
      ...todo[i],
      detail: true,
      beRetried: true,
      beRaw: (d.best_efforts || []).length,
      bestEfforts: (d.best_efforts || []).map((e) => ({ name: e.name, d: e.distance, t: e.elapsed_time, pr: e.pr_rank || null })),
      segEfforts: (d.segment_efforts || []).map((e) => ({
        sid: e.segment.id, name: e.segment.name, t: e.elapsed_time, kom: e.kom_rank || null, pr: e.pr_rank || null,
      })),
    }]);
    report.details++;
  }
  report.detailsLeft = pending.length - todo.length;
}

/** Segments courus le plus souvent (d'après le détail des sorties). */
export function segmentStats() {
  const map = new Map();
  for (const a of state.activities.values()) {
    for (const e of a.segEfforts || []) {
      const cur = map.get(e.sid) || { sid: e.sid, name: e.name, count: 0, best: Infinity, hasKom: false };
      cur.count++;
      cur.best = Math.min(cur.best, e.t);
      if (e.kom === 1) cur.hasKom = true;
      map.set(e.sid, cur);
    }
  }
  return map;
}

async function fetchSegments(report, onProgress) {
  onProgress('Segments favoris…');
  const starred = await api('/segments/starred', { per_page: 50 });
  const starredIds = new Set(starred.map((s) => s.id));
  const stats = segmentStats();
  const frequent = [...stats.values()].filter((s) => s.count >= 2).sort((a, b) => b.count - a.count).slice(0, 12).map((s) => s.sid);
  const ids = [...new Set([...starredIds, ...frequent])];

  const cache = { ...getMeta('segments', {}) };
  let budget = SEGMENT_BUDGET;
  for (const id of ids) {
    const sum = starred.find((s) => s.id === id);
    const fresh = cache[id] && Date.now() - cache[id].fetchedAt < SEGMENT_TTL;
    if (!fresh && budget > 0) {
      budget--;
      onProgress(`Segments ${SEGMENT_BUDGET - budget}/${Math.min(SEGMENT_BUDGET, ids.length)}…`);
      const d = await api(`/segments/${id}`);
      const st = d.athlete_segment_stats || {};
      cache[id] = {
        id,
        name: d.name,
        km: (d.distance || 0) / 1000,
        grade: d.average_grade,
        city: d.city,
        kom: parseTime(d.xoms && d.xoms.kom),
        pr: st.pr_elapsed_time || null,
        prDate: st.pr_date || null,
        efforts: st.effort_count || 0,
        fetchedAt: Date.now(),
      };
      report.segments++;
      setMeta('segments', cache);
    }
    if (cache[id]) {
      cache[id].starred = starredIds.has(id);
      if (!cache[id].pr && sum && sum.athlete_pr_effort) cache[id].pr = sum.athlete_pr_effort.pr_elapsed_time;
    }
  }
  setMeta('segments', cache);
  setMeta('segmentIds', ids);
}

async function doSync({ onProgress = () => {} } = {}) {
  const report = { newActivities: 0, matched: 0, details: 0, detailsLeft: 0, segments: 0, error: null, rateLimited: false };
  try {
    await fetchActivities(report, onProgress);
    report.matched = applyToPlan();
    await fetchDetails(report, onProgress);
    // Tant que l'historique n'est pas entièrement analysé, on garde le budget de requêtes pour les sorties.
    if (!report.detailsLeft) await fetchSegments(report, onProgress);
  } catch (e) {
    console.warn('Synchro Strava', e);
    report.error = e.message;
    report.rateLimited = e instanceof RateLimitError;
    // Les sorties déjà récupérées sont quand même cochées.
    report.matched += applyToPlan();
  }
  saveStrava({ lastSync: Date.now(), lastReport: report });
  return report;
}
