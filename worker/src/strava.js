// Strava côté serveur : le serveur devient le seul détenteur des jetons
// (le Client Secret ne vit plus sur le téléphone).

const TOKEN_URL = 'https://www.strava.com/oauth/token';
const API = 'https://www.strava.com/api/v3';

export const ANALYSED_SPORTS = new Set([
  'Run', 'TrailRun', 'VirtualRun',
  'Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide',
]);
export const isRun = (sport) => ['Run', 'TrailRun', 'VirtualRun'].includes(sport);

async function tokenRequest(env, body) {
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...body }),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Strava a refusé (${r.status}) : ${json.message || 'erreur'}`);
  return json;
}

export async function exchangeCode(env, code) {
  const d = await tokenRequest(env, { code, grant_type: 'authorization_code' });
  const tokens = { access: d.access_token, refresh: d.refresh_token, expiresAt: d.expires_at, athleteId: d.athlete && d.athlete.id };
  await env.KV.put('strava:tokens', JSON.stringify(tokens));
  return { tokens, athlete: d.athlete ? { id: d.athlete.id, firstname: d.athlete.firstname, lastname: d.athlete.lastname } : null };
}

export async function accessToken(env) {
  const t = await env.KV.get('strava:tokens', 'json');
  if (!t) throw new Error('Strava non relié au serveur.');
  if (t.expiresAt - 120 > Date.now() / 1000) return t;
  const d = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: t.refresh });
  const next = { ...t, access: d.access_token, refresh: d.refresh_token, expiresAt: d.expires_at };
  await env.KV.put('strava:tokens', JSON.stringify(next));
  return next;
}

export async function stravaApi(env, path, params = {}) {
  const t = await accessToken(env);
  const url = new URL(API + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await fetch(url, { headers: { Authorization: `Bearer ${t.access}` } });
  if (!r.ok) throw new Error(`Strava ${path} : ${r.status}`);
  return r.json();
}

/** Crée l'abonnement webhook Strava (une fois) pour être prévenu des nouvelles activités. */
export async function ensureWebhook(env, origin) {
  if (await env.KV.get('strava:webhook')) return 'déjà actif';
  const form = new URLSearchParams({
    client_id: env.STRAVA_CLIENT_ID,
    client_secret: env.STRAVA_CLIENT_SECRET,
    callback_url: `${origin}/strava/webhook`,
    verify_token: env.STRAVA_VERIFY_TOKEN,
  });
  const r = await fetch(`${API}/push_subscriptions`, { method: 'POST', body: form });
  const json = await r.json().catch(() => ({}));
  if (r.ok && json.id) {
    await env.KV.put('strava:webhook', String(json.id));
    return 'créé';
  }
  // Déjà existant (créé lors d'une installation précédente) : on le note comme actif.
  if (JSON.stringify(json).includes('already exists')) {
    await env.KV.put('strava:webhook', 'existing');
    return 'existant';
  }
  throw new Error(`Webhook Strava : ${r.status} ${JSON.stringify(json).slice(0, 200)}`);
}

/** Résumé compact d'une activité détaillée, pour Claude. */
export function compactActivity(a) {
  const pace = (mps) => (mps ? Math.round(1000 / mps) : null); // s/km
  return {
    nom: a.name,
    sport: a.sport_type,
    date: a.start_date_local,
    distance_km: Math.round(a.distance / 10) / 100,
    duree_mouvement_s: a.moving_time,
    duree_totale_s: a.elapsed_time,
    denivele_m: a.total_elevation_gain,
    vitesse_moy_kmh: a.average_speed ? Math.round(a.average_speed * 36) / 10 : null,
    allure_moy_s_km: isRun(a.sport_type) ? pace(a.average_speed) : null,
    fc_moy: a.average_heartrate || null,
    fc_max: a.max_heartrate || null,
    cadence_moy: a.average_cadence || null,
    puissance_moy_w: a.average_watts || null,
    effort_relatif: a.suffer_score || null,
    type_seance: a.workout_type ?? null,
    description: a.description || null,
    splits_km: (a.splits_metric || []).map((s) => ({
      km: s.split, allure_s_km: pace(s.average_speed), fc: s.average_heartrate || null, deniv: s.elevation_difference,
    })),
    tours: (a.laps || []).slice(0, 30).map((l) => ({
      nom: l.name, distance_m: Math.round(l.distance), duree_s: l.moving_time,
      allure_s_km: isRun(a.sport_type) ? pace(l.average_speed) : null, fc: l.average_heartrate || null,
    })),
    records_sortie: (a.best_efforts || []).filter((e) => e.pr_rank).map((e) => ({ distance: e.name, temps_s: e.elapsed_time, rang: e.pr_rank })),
  };
}

/** Résumé d'une activité de liste (pour le contexte des semaines passées). */
export function summaryActivity(a) {
  return {
    date: (a.start_date_local || '').slice(0, 10),
    sport: a.sport_type,
    km: Math.round(a.distance / 100) / 10,
    duree_min: Math.round(a.moving_time / 60),
    deniv: Math.round(a.total_elevation_gain || 0),
    fc_moy: a.average_heartrate ? Math.round(a.average_heartrate) : null,
    effort: a.suffer_score || null,
    nom: a.name,
  };
}
