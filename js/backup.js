// Sauvegarde automatique sur le serveur Cloudflare (si le téléphone est appairé) :
// au plus une fois toutes les 12 h, à l'ouverture de l'appli. Restauration depuis les réglages.
import { exportData, importData, getMeta, setMeta } from './db.js';
import { isPaired, backupPut, backupList, backupGet } from './server.js';

const EVERY = 12 * 3600 * 1000;
let running = null;

export const lastBackup = () => getMeta('backup', {});

export function backupNow() {
  if (running) return running;
  running = (async () => {
    try {
      const r = await backupPut(exportData());
      setMeta('backup', { at: r.at || Date.now(), size: r.size, error: null });
      return { ok: true };
    } catch (e) {
      setMeta('backup', { ...lastBackup(), error: e.message });
      return { error: e.message };
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Appelée au démarrage et au retour sur l'appli. */
export function backupIfStale() {
  if (!isPaired() || !navigator.onLine) return null;
  if (Date.now() - (lastBackup().at || 0) < EVERY) return null;
  return backupNow();
}

export const listBackups = () => backupList();

/** Remplace toutes les données par la sauvegarde du serveur (la dernière, ou celle d'un jour). */
export async function restoreBackup(day) {
  const data = await backupGet(day);
  await importData(data);
  setMeta('backup', { at: Date.now(), restoredFrom: day || 'latest' });
}
