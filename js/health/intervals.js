// Données de forme (sommeil, FC repos, VFC, pas, étages, VO2max) via Intervals.icu,
// qui les reçoit de Garmin Connect (partenariat officiel).
// Clé API personnelle stockée sur le téléphone, envoyée uniquement à intervals.icu,
// exclue des exports. Athlete id « 0 » = le compte propriétaire de la clé.
import { state, getMeta, setMeta, saveWellness, clearWellness } from '../db.js';
import { todayKey, addDays } from '../dates.js';

const BASE = 'https://intervals.icu/api/v1/athlete/0';
const AUTO_SYNC_EVERY = 15 * 60 * 1000;
const FIRST_SYNC_FROM = '2025-01-01';
const FIELDS = [
  'restingHR', 'hrv', 'hrvSDNN', 'sleepSecs', 'sleepScore', 'sleepQuality', 'avgSleepingHR',
  'steps', 'floorsClimbed', 'vo2max', 'readiness', 'spO2', 'respiration', 'weight', 'stress',
];

export const getIntervals = () => getMeta('intervals', {});
export const saveIntervals = (patch) => setMeta('intervals', { ...getIntervals(), ...patch });
export const isHealthConnected = () => !!getIntervals().apiKey;

async function fetchWellness(apiKey, oldest, newest) {
  const url = `${BASE}/wellness?oldest=${oldest}&newest=${newest}`;
  let r;
  try {
    r = await fetch(url, { headers: { Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}` } });
  } catch {
    throw new Error('Pas de réseau : synchro Intervals.icu impossible.');
  }
  if (r.status === 401 || r.status === 403) throw new Error('Clé API Intervals.icu refusée : vérifie-la dans les réglages.');
  if (r.status === 429) throw new Error('Intervals.icu : trop de requêtes, réessaie plus tard.');
  if (!r.ok) throw new Error(`Intervals.icu : erreur ${r.status}.`);
  return r.json();
}

function compact(w) {
  const row = { date: w.id };
  for (const f of FIELDS) if (w[f] != null) row[f] = w[f];
  return row;
}

/** Vérifie une clé (7 derniers jours) avant de l'enregistrer. */
export async function testKey(apiKey) {
  const t = todayKey();
  const list = await fetchWellness(apiKey, addDays(t, -7), t);
  return list.length;
}

let running = null;
export const isHealthSyncing = () => !!running;

async function doSync() {
  const s = getIntervals();
  const today = todayKey();
  // Les 4 derniers jours sont relus à chaque fois (sommeil / pas complétés après coup).
  const oldest = s.lastDate && state.wellness.size ? addDays(s.lastDate, -4) : FIRST_SYNC_FROM;
  try {
    const list = await fetchWellness(s.apiKey, oldest, today);
    const rows = list.map(compact).filter((r) => r.date && Object.keys(r).length > 1);
    await saveWellness(rows);
    saveIntervals({ lastSync: Date.now(), lastDate: today, lastError: null });
    return { count: rows.length, error: null };
  } catch (e) {
    saveIntervals({ lastSync: Date.now(), lastError: e.message });
    return { count: 0, error: e.message };
  }
}

export function syncHealth() {
  if (!isHealthConnected()) return Promise.resolve({ count: 0, error: null });
  if (!running) running = doSync().finally(() => { running = null; });
  return running;
}

export function syncHealthIfStale() {
  if (!isHealthConnected() || running || !navigator.onLine) return null;
  if (Date.now() - (getIntervals().lastSync || 0) < AUTO_SYNC_EVERY) return null;
  return syncHealth();
}

export async function resetHealth() {
  await clearWellness();
  saveIntervals({ lastSync: 0, lastDate: null });
}

export function disconnectHealth() {
  saveIntervals({ apiKey: null, lastSync: 0, lastError: null });
}
