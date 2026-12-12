// Lien avec le serveur Cloudflare (notifications, coach Claude, jetons Strava).
// Module « bas niveau » : n'importe que db.js, pour éviter les dépendances circulaires.
import { getMeta, setMeta } from './db.js';

// Adresse du serveur après déploiement (modifiable dans les réglages).
export const SERVER_DEFAULT = 'https://entrainement.entrainement-worker.workers.dev';

export const getServer = () => getMeta('server', {});
export const saveServer = (patch) => setMeta('server', { ...getServer(), ...patch });
export const isPaired = () => { const s = getServer(); return !!(s.url && s.token); };
const base = () => (getServer().url || '').replace(/\/+$/, '');

async function call(path, { method = 'GET', body, auth = true, url } = {}) {
  const s = getServer();
  let r;
  try {
    r = await fetch((url || base()) + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${s.token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Serveur injoignable (réseau ou adresse incorrecte).');
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error || `Serveur : erreur ${r.status}`);
  return json;
}

const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Appaire l'appli : le serveur enregistre un jeton aléatoire généré ici. */
export async function pair(url, code) {
  const clean = url.trim().replace(/\/+$/, '');
  const token = randomToken();
  await call('/pair', { method: 'POST', body: { code: String(code).trim(), token }, auth: false, url: clean });
  saveServer({ url: clean, token, pairedAt: Date.now() });
}

export function unpair() {
  saveServer({ token: null, push: false });
}

function urlB64ToUint8(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Demande l'autorisation et abonne ce téléphone aux notifications. */
export async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Notifications non disponibles : installe l’appli sur l’écran d’accueil.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications refusées : autorise-les dans les réglages Android de l’appli.');
  const { publicKey } = await call('/vapid', { auth: false });
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub = existing || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(publicKey) });
  await call('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  saveServer({ push: true });
}

export const testPush = () => call('/push/test', { method: 'POST' });
export const serverStatus = () => call('/status');
export const stravaExchange = (code) => call('/strava/exchange', { method: 'POST', body: { code } });
export const stravaToken = () => call('/strava/token');
export const sendContext = (ctx) => call('/context', { method: 'POST', body: ctx });
export const requestReview = () => call('/coach/review', { method: 'POST' });
export const askCoach = (question) => call('/coach/ask', { method: 'POST', body: { question } });
export const requestAnalyze = (id) => call('/coach/analyze', { method: 'POST', body: id ? { id } : {} });

export const backupPut = (data) => call('/backup', { method: 'POST', body: data });
export const backupList = () => call('/backup/list');
export const backupGet = (day) => call(`/backup${day ? `?day=${encodeURIComponent(day)}` : ''}`);

export async function fetchInsights() {
  const list = await call('/insights');
  setMeta('insights', list);
  return list;
}

export const getInsights = () => getMeta('insights', []);
export const unreadInsights = () => {
  const seen = getMeta('insightsSeen', 0);
  return getInsights().filter((i) => i.createdAt > seen).length;
};
export const markInsightsSeen = () => {
  const list = getInsights();
  if (list.length) setMeta('insightsSeen', Math.max(...list.map((i) => i.createdAt)));
};
