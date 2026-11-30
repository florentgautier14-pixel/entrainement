// Persistance locale (IndexedDB). Tout est chargé en mémoire au démarrage
// (quelques centaines de lignes par an), puis chaque écriture est répercutée
// en base. Les vues lisent donc l'état de façon synchrone.

const DB_NAME = 'entrainement';
const DB_VERSION = 1;
const STORES = ['sessions', 'daily', 'meta', 'logs'];

let db = null;

export const state = {
  sessions: new Map(), // id -> séance planifiée
  daily: new Map(),    // 'YYYY-MM-DD' -> { date, pushups, pullups }
  meta: new Map(),     // clé -> valeur (réglages, semaines générées…)
  logs: [],            // historique des séances de renfo guidées
};

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('date', 'date');
      if (!d.objectStoreNames.contains('daily')) d.createObjectStore('daily', { keyPath: 'date' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('logs')) d.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAll(store) {
  return new Promise((resolve, reject) => {
    const q = db.transaction(store).objectStore(store).getAll();
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}

function write(store, op, value) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const os = t.objectStore(store);
    const q = op === 'delete' ? os.delete(value) : os.put(value);
    t.oncomplete = () => resolve(q.result);
    t.onerror = () => {
      console.error('Écriture IndexedDB échouée', t.error);
      window.dispatchEvent(new CustomEvent('app:error', { detail: 'Sauvegarde impossible sur cet appareil.' }));
      reject(t.error);
    };
  }).catch(() => {});
}

function hydrate([sessions, daily, meta, logs]) {
  state.sessions = new Map(sessions.map((s) => [s.id, s]));
  state.daily = new Map(daily.map((d) => [d.date, d]));
  state.meta = new Map(meta.map((m) => [m.key, m.value]));
  state.logs = logs;
}

export async function initDB() {
  db = await openDB();
  hydrate(await Promise.all(STORES.map(getAll)));
  // Demande au navigateur de ne pas effacer les données en cas de manque de place.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

export function saveSession(s) {
  state.sessions.set(s.id, s);
  return write('sessions', 'put', s);
}

export function removeSession(id) {
  state.sessions.delete(id);
  return write('sessions', 'delete', id);
}

export function saveDaily(d) {
  state.daily.set(d.date, d);
  return write('daily', 'put', d);
}

export const getMeta = (key, fallback) => (state.meta.has(key) ? state.meta.get(key) : fallback);

export function setMeta(key, value) {
  state.meta.set(key, value);
  return write('meta', 'put', { key, value });
}

export async function addLog(entry) {
  const id = await write('logs', 'put', entry);
  state.logs.push({ ...entry, id });
}

// ---------- Sauvegarde / restauration ----------

export function exportData() {
  return {
    app: 'entrainement',
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions: [...state.sessions.values()],
    daily: [...state.daily.values()],
    meta: [...state.meta].map(([key, value]) => ({ key, value })),
    logs: state.logs,
  };
}

export function importData(data) {
  if (!data || data.app !== 'entrainement') throw new Error('Fichier non reconnu');
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORES, 'readwrite');
    const rows = { sessions: data.sessions || [], daily: data.daily || [], meta: data.meta || [], logs: data.logs || [] };
    for (const name of STORES) {
      const os = t.objectStore(name);
      os.clear();
      rows[name].forEach((r) => os.put(r));
    }
    t.oncomplete = async () => {
      hydrate(await Promise.all(STORES.map(getAll)));
      resolve();
    };
    t.onerror = () => reject(t.error);
  });
}
