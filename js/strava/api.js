// Appels à l'API Strava v3 (lecture seule).
import { getAccessToken } from './auth.js';

const BASE = 'https://www.strava.com/api/v3';

export class RateLimitError extends Error {}

export async function api(path, params = {}) {
  const token = await getAccessToken();
  const url = new URL(BASE + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  let r;
  try {
    r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error('Pas de réseau : synchro Strava impossible.');
  }
  if (r.status === 429) throw new RateLimitError('Limite de requêtes Strava atteinte : la synchro reprendra dans 15 min.');
  if (r.status === 401) throw new Error('Accès Strava refusé : reconnecte-toi dans les réglages.');
  if (!r.ok) throw new Error(`Strava : erreur ${r.status}.`);
  return r.json();
}

/** "5:12" → 312, "1:02:03" → 3723, "32s" → 32 */
export function parseTime(str) {
  if (str == null) return null;
  const s = String(str).trim().replace(/s$/, '');
  if (!s) return null;
  const parts = s.split(':').map(Number);
  if (parts.some(Number.isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}
