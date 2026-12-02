// Connexion Strava (OAuth2) entièrement dans le navigateur.
// Compromis assumé pour un usage perso : le client_secret de TON app Strava est
// stocké sur ce téléphone (IndexedDB), envoyé uniquement à strava.com, et exclu
// des exports de sauvegarde.
// Avec le serveur appairé, le code d'autorisation est échangé par le serveur, qui
// garde les jetons (et le secret) : le téléphone ne stocke plus le Client Secret.
import { getMeta, setMeta } from '../db.js';
import { isPaired, stravaExchange, stravaToken } from '../server.js';

const AUTH_URL = 'https://www.strava.com/oauth/authorize';
const TOKEN_URL = 'https://www.strava.com/oauth/token';
const DEAUTH_URL = 'https://www.strava.com/oauth/deauthorize';
export const SCOPES = 'read,activity:read_all,profile:read_all';

export const getStrava = () => getMeta('strava', {});
export const saveStrava = (patch) => setMeta('strava', { ...getStrava(), ...patch });
export const isConfigured = () => { const s = getStrava(); return !!(s.clientId && (s.clientSecret || isPaired())); };
export const isViaServer = () => !!getStrava().viaServer;
export const isConnected = () => !!getStrava().refreshToken;

/** Adresse de retour après autorisation = l'appli elle-même. */
export const redirectUri = () => location.origin + location.pathname;

export function startAuth() {
  const s = getStrava();
  const p = new URLSearchParams({
    client_id: s.clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    approval_prompt: 'auto',
    scope: SCOPES,
  });
  location.href = `${AUTH_URL}?${p}`;
}

function explain(json, status) {
  const err = (json.errors || [])[0] || {};
  if (err.field === 'client_id') return 'Client ID invalide : vérifie-le dans les réglages.';
  if (err.field === 'client_secret') return 'Client Secret invalide : vérifie-le dans les réglages.';
  if (err.field === 'code') return 'Autorisation expirée : relance la connexion.';
  if (err.field === 'refresh_token') return 'Session Strava expirée : reconnecte-toi.';
  if (err.resource === 'Application') return 'Identifiants Strava refusés : vérifie le Client ID et le Client Secret dans les réglages.';
  return `Strava a refusé la demande (${json.message || status}).`;
}

async function tokenRequest(body) {
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(explain(json, r.status));
  return json;
}

/**
 * Au retour de Strava, l'URL contient ?code=… (ou ?error=…).
 * Échange le code contre des jetons. Retourne null s'il n'y a rien à traiter.
 */
export async function handleCallback() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  history.replaceState(null, '', `${location.pathname}#/reglages`);
  if (q.get('error')) return { ok: false, message: 'Connexion Strava annulée.' };

  const s = getStrava();
  const scope = q.get('scope') || '';
  if (isPaired()) {
    // Échange par le serveur : il garde les jetons ; le secret quitte le téléphone.
    try {
      const d = await stravaExchange(q.get('code'));
      saveStrava({
        viaServer: true,
        clientSecret: null,
        accessToken: d.accessToken,
        refreshToken: 'server',
        expiresAt: d.expiresAt,
        scope,
        athlete: d.athlete,
        webhook: d.webhook,
      });
      return { ok: true, partial: !scope.includes('activity:read_all'), viaServer: true };
    } catch (e) {
      return { ok: false, message: e.message };
    }
  }
  try {
    const d = await tokenRequest({
      client_id: s.clientId,
      client_secret: s.clientSecret,
      code: q.get('code'),
      grant_type: 'authorization_code',
    });
    saveStrava({
      accessToken: d.access_token,
      refreshToken: d.refresh_token,
      expiresAt: d.expires_at,
      scope,
      athlete: d.athlete ? { id: d.athlete.id, firstname: d.athlete.firstname, lastname: d.athlete.lastname } : null,
    });
    return { ok: true, partial: !scope.includes('activity:read_all') };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

/** Jeton d'accès valide (renouvelé automatiquement s'il expire dans moins de 2 min). */
export async function getAccessToken() {
  const s = getStrava();
  if (!s.refreshToken) throw new Error('Strava non connecté.');
  if (s.accessToken && s.expiresAt - 120 > Date.now() / 1000) return s.accessToken;
  if (s.viaServer) {
    const t = await stravaToken();
    saveStrava({ accessToken: t.accessToken, expiresAt: t.expiresAt });
    return t.accessToken;
  }
  const d = await tokenRequest({
    client_id: s.clientId,
    client_secret: s.clientSecret,
    grant_type: 'refresh_token',
    refresh_token: s.refreshToken,
  });
  saveStrava({ accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: d.expires_at });
  return d.access_token;
}

export async function disconnect() {
  const s = getStrava();
  try {
    if (s.accessToken) await fetch(DEAUTH_URL, { method: 'POST', headers: { Authorization: `Bearer ${s.accessToken}` } });
  } catch { /* hors-ligne : on oublie quand même les jetons */ }
  saveStrava({ accessToken: null, refreshToken: null, expiresAt: 0, athlete: null, scope: null, viaServer: false });
}
