// Serveur Cloudflare de l'appli « Mon entraînement ».
//  - Strava : jetons détenus ici, webhook « nouvelle activité » → analyse par Claude + notification.
//  - Coucher : les soirs de semaine, notification 10 min avant l'heure conseillée.
//  - Renfo : chaque matin de séance, notification à l'heure choisie (6h45 par défaut).
//  - Coach : bilan de progression chaque dimanche soir (ou à la demande).
//  - Notifications Web Push vers le téléphone.
import { sendPush } from './push.js';
import { exchangeCode, accessToken, stravaApi, ensureWebhook, compactActivity, summaryActivity, ANALYSED_SPORTS, isRun } from './strava.js';
import { wellness, targetSleepSecs, fmtClock, fmtHours } from './health.js';
import { analyseActivity, weeklyReview, answerQuestion } from './coach.js';

const DAY = 86400;
const WEEKDAYS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

// ---------- Utilitaires ----------

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = [env.APP_ORIGIN, 'http://localhost:8080'];
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : env.APP_ORIGIN,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

function withCors(res, cors) {
  const r = new Response(res.body, res);
  Object.entries(cors).forEach(([k, v]) => r.headers.set(k, v));
  return r;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Date / heure locales (fuseau de l'athlète). */
function local(env, date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: env.TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute), wd: WEEKDAYS[p.weekday] };
}

function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

const mondayOf = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(key, -wd);
};

async function isAuthorized(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  const stored = await env.KV.get('app:token');
  return !!token && !!stored && (await sha256(token)) === stored;
}

async function saveInsight(env, insight) {
  const list = (await env.KV.get('insights', 'json')) || [];
  const next = [insight, ...list.filter((i) => i.id !== insight.id)].slice(0, 80);
  await env.KV.put('insights', JSON.stringify(next));
}

const pickWellness = (w) => ({
  date: w.id,
  sommeil_score: w.sleepScore ?? null,
  sommeil_h: w.sleepSecs ? Math.round(w.sleepSecs / 360) / 10 : null,
  vfc_ms: w.hrv ?? null,
  fc_repos: w.restingHR ?? null,
});

// ---------- Analyses ----------

async function analyse(env, id, { force = false } = {}) {
  if (!force && (await env.KV.get(`done:${id}`))) return null;
  const a = await stravaApi(env, `/activities/${id}`);
  const owner = await env.KV.get('strava:tokens', 'json');
  if (!ANALYSED_SPORTS.has(a.sport_type) || (a.athlete && owner && a.athlete.id !== owner.athleteId)) {
    await env.KV.put(`done:${id}`, 'skip', { expirationTtl: 90 * DAY });
    return null;
  }
  const day = a.start_date_local.slice(0, 10);

  // Sans clé API Claude : la sortie attend dans la file « à analyser » ; une routine
  // Claude (abonnement) la récupère via /coach/inbox et renvoie l'analyse.
  if (!env.ANTHROPIC_API_KEY) {
    const pending = ((await env.KV.get('pending', 'json')) || []).filter((p) => p.id !== a.id);
    pending.push({ id: a.id, sport: a.sport_type, name: a.name, date: day, km: Math.round(a.distance / 100) / 10 });
    await env.KV.put('pending', JSON.stringify(pending.slice(-20)));
    await env.KV.put(`done:${id}`, 'pending', { expirationTtl: 90 * DAY });
    return null;
  }

  const after = Math.floor(Date.parse(a.start_date) / 1000) - 28 * DAY;
  const list = await stravaApi(env, '/athlete/activities', { after, per_page: 100 });
  const recent = list.filter((x) => x.id !== a.id).map(summaryActivity);
  let w = [];
  try { w = (await wellness(env, addDays(day, -6), day)).map(pickWellness); } catch (e) { console.warn(e); }
  const ctx = (await env.KV.get('ctx', 'json')) || {};

  const r = await analyseActivity(env, { activity: compactActivity(a), recent, wellness: w, ctx });
  const insight = {
    id: `act-${id}`, type: 'activity', activityId: id, sport: a.sport_type, date: day,
    title: a.name, km: Math.round(a.distance / 100) / 10, headline: r.headline, body: r.body, createdAt: Date.now(),
  };
  await saveInsight(env, insight);
  await env.KV.put(`done:${id}`, '1', { expirationTtl: 90 * DAY });
  await sendPush(env, {
    title: `${isRun(a.sport_type) ? '🏃' : '🚴'} ${a.name}`,
    body: r.headline,
    url: `${env.APP_URL}#/coach`,
    tag: insight.id,
  });
  return insight;
}

/** Données des 8 dernières semaines (activités Strava par semaine + sommeil / VFC Garmin). */
async function reviewData(env) {
  const now = local(env);
  const since = addDays(mondayOf(now.date), -49); // 8 semaines (celle-ci comprise)
  const after = Math.floor(Date.parse(`${since}T00:00:00Z`) / 1000);
  const list = await stravaApi(env, '/athlete/activities', { after, per_page: 200 });
  const acts = list.map(summaryActivity);

  const weeks = {};
  for (const a of acts) {
    const k = mondayOf(a.date);
    const w = (weeks[k] ||= { semaine_du: k, course_km: 0, sorties: 0, plus_longue_km: 0, velo_km: 0, temps_min: 0, deniv: 0, effort: 0 });
    w.temps_min += a.duree_min; w.deniv += a.deniv; w.effort += a.effort || 0;
    if (isRun(a.sport)) { w.course_km += a.km; w.sorties++; w.plus_longue_km = Math.max(w.plus_longue_km, a.km); }
    else if (ANALYSED_SPORTS.has(a.sport)) w.velo_km += a.km;
  }
  Object.values(weeks).forEach((w) => { w.course_km = Math.round(w.course_km * 10) / 10; w.velo_km = Math.round(w.velo_km * 10) / 10; });

  let wellnessWeeks = [];
  try {
    const rows = await wellness(env, since, now.date);
    const byWeek = {};
    for (const r of rows) (byWeek[mondayOf(r.id)] ||= []).push(r);
    const avg = (arr, f) => { const v = arr.map(f).filter((x) => x != null); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
    wellnessWeeks = Object.entries(byWeek).map(([k, arr]) => ({
      semaine_du: k,
      vfc_moy: avg(arr, (r) => r.hrv), fc_repos_moy: avg(arr, (r) => r.restingHR),
      sommeil_score_moy: avg(arr, (r) => r.sleepScore), sommeil_h_moy: avg(arr, (r) => (r.sleepSecs ? r.sleepSecs / 3600 : null)),
    }));
  } catch (e) { console.warn(e); }

  return {
    weeks: Object.values(weeks).sort((a, b) => a.semaine_du.localeCompare(b.semaine_du)),
    activities: acts,
    wellnessWeeks: wellnessWeeks.sort((a, b) => a.semaine_du.localeCompare(b.semaine_du)),
  };
}

async function review(env) {
  const now = local(env);
  const data = await reviewData(env);
  const ctx = (await env.KV.get('ctx', 'json')) || {};
  const r = await weeklyReview(env, { ...data, ctx });
  const insight = { id: `week-${mondayOf(now.date)}`, type: 'review', date: now.date, title: 'Bilan du coach', headline: r.headline, body: r.body, createdAt: Date.now() };
  await saveInsight(env, insight);
  await sendPush(env, { title: '🧠 Bilan du coach', body: r.headline, url: `${env.APP_URL}#/coach`, tag: insight.id });
  return insight;
}

// ---------- Tâche planifiée (toutes les 5 min) ----------

const FALL_ASLEEP_MIN = 15; // temps d'endormissement (même valeur que l'appli)
const BED_NOTICE_MIN = 10; // la notification part 10 min avant l'heure du coucher

async function bedtimeTick(env, now) {
  if (![7, 1, 2, 3, 4].includes(now.wd)) return; // soirs du dimanche au jeudi
  const ctx = (await env.KV.get('ctx', 'json')) || {};
  if (ctx.notifyBedtime === false) return;
  const key = `bed:${now.date}`;
  let plan = await env.KV.get(key, 'json');
  if (!plan) {
    if (now.mins < 17 * 60) return; // calcul en fin d'après-midi
    const rows = await wellness(env, addDays(now.date, -180), now.date);
    const secs = targetSleepSecs(rows);
    const [h, m] = (ctx.wakeTime || '06:45').split(':').map(Number);
    const bedMins = h * 60 + m - secs / 60 - FALL_ASLEEP_MIN;
    plan = { bedMins, sleep: fmtHours(secs), wake: fmtClock(h * 60 + m), sent: false };
    await env.KV.put(key, JSON.stringify(plan), { expirationTtl: 2 * DAY });
  }
  // Arrondi aux 5 min précédentes (rythme de la tâche planifiée) : jamais moins de 10 min de préavis.
  const notify = ((Math.floor((plan.bedMins - BED_NOTICE_MIN) / 5) * 5) % 1440 + 1440) % 1440;
  if (!plan.sent && now.mins >= notify && now.mins < notify + BED_NOTICE_MIN + FALL_ASLEEP_MIN) {
    const r = await sendPush(env, {
      title: `🌙 Dors à ${fmtClock(plan.bedMins + FALL_ASLEEP_MIN)} pour viser ≥ 90`,
      body: `Au lit à ${fmtClock(plan.bedMins)}, le temps de t'endormir. Lever ${plan.wake}, soit ${plan.sleep} de sommeil.`,
      url: `${env.APP_URL}#/forme`,
      tag: key,
    });
    if (!r.sent) return; // aucun téléphone abonné : on réessaiera au prochain passage
    plan.sent = true;
    await env.KV.put(key, JSON.stringify(plan), { expirationTtl: 2 * DAY });
  }
}

/** Matin : notification à l'heure du renfo (6h45 par défaut) avec lien vers la séance du jour. */
async function renfoTick(env, now) {
  const ctx = (await env.KV.get('ctx', 'json')) || {};
  if (ctx.notifyRenfo === false) return;
  const [h, m] = (ctx.renfoTime || '06:45').split(':').map(Number);
  const at = h * 60 + m;
  if (now.mins < at || now.mins >= at + 30) return;
  const key = `renfo:${now.date}`;
  if (await env.KV.get(key)) return; // déjà envoyée aujourd'hui
  // Séance prévue ce jour-là (envoyée par l'appli), sinon la semaine type.
  const s = (ctx.sessions || []).find((x) => x.date === now.date && x.type === 'renfo' && x.statut !== 'cancelled');
  if (s && s.statut === 'done') return;
  const jour = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'][now.wd - 1];
  const letter = s ? (s.renfo || (s.titre || '').match(/Renfo ([A-E])/)?.[1]) : ctx.program?.[jour]?.renfo?.[0];
  if (!letter) return; // pas de renfo prévu (week-end)
  const title = s?.titre || `Renfo ${ctx.program?.[jour]?.renfo?.replace(/\s*\(optionnel\)$/, '') || letter}`;
  const r = await sendPush(env, {
    title: '💪 Renfo du jour',
    body: `${title}. Touche pour démarrer la séance guidée.`,
    url: `${env.APP_URL}#/renfo/${letter}`,
    tag: key,
  });
  if (!r.sent) return;
  await env.KV.put(key, '1', { expirationTtl: 2 * DAY });
}

async function queueTick(env) {
  const queue = (await env.KV.get('queue', 'json')) || [];
  if (!queue.length) return;
  const rest = [...queue];
  for (let n = 0; n < 3 && rest.length; n++) {
    const id = rest.shift();
    try { await analyse(env, id); } catch (e) { console.warn('analyse', id, e.message); }
  }
  await env.KV.put('queue', JSON.stringify(rest));
}

async function enqueue(env, id) {
  const queue = (await env.KV.get('queue', 'json')) || [];
  if (!queue.includes(id)) queue.push(id);
  await env.KV.put('queue', JSON.stringify(queue));
}

/** Filet de sécurité si un webhook se perd : contrôle horaire des activités récentes. */
async function pollTick(env, now) {
  if (now.mins % 60 >= 5) return;
  if (!(await env.KV.get('strava:tokens'))) return;
  const nowS = Math.floor(Date.now() / 1000);
  const after = Number(await env.KV.get('poll:after')) || nowS - DAY;
  const list = await stravaApi(env, '/athlete/activities', { after, per_page: 30 });
  for (const a of list) {
    if (ANALYSED_SPORTS.has(a.sport_type) && !(await env.KV.get(`done:${a.id}`))) await enqueue(env, a.id);
  }
  await env.KV.put('poll:after', String(nowS - 2 * 3600));
}

async function reviewTick(env, now) {
  if (!env.ANTHROPIC_API_KEY) return; // sans clé API : le bilan est fait par la routine Claude
  if (now.wd !== 7 || now.mins < 19 * 60) return;
  const key = `review:${now.date}`;
  if (await env.KV.get(key)) return;
  await env.KV.put(key, '1', { expirationTtl: 3 * DAY });
  await review(env);
}

async function tick(env) {
  const now = local(env);
  for (const [name, fn] of [['coucher', bedtimeTick], ['renfo', renfoTick], ['file', queueTick], ['contrôle', pollTick], ['bilan', reviewTick]]) {
    try { await fn(env, now); } catch (e) { console.warn(name, e.message); }
  }
}

// ---------- Routes ----------

async function route(request, env, ctx, url) {
  const { pathname } = url;
  const method = request.method;
  const body = method === 'POST' ? await request.json().catch(() => ({})) : {};

  // Publiques
  if (pathname === '/' && method === 'GET') return json({ ok: true, app: 'entrainement' });
  if (pathname === '/vapid' && method === 'GET') return json({ publicKey: env.VAPID_PUBLIC });

  if (pathname === '/strava/webhook' && method === 'GET') {
    if (url.searchParams.get('hub.verify_token') !== env.STRAVA_VERIFY_TOKEN) return json({ error: 'verify_token' }, 403);
    return json({ 'hub.challenge': url.searchParams.get('hub.challenge') });
  }
  if (pathname === '/strava/webhook' && method === 'POST') {
    const t = await env.KV.get('strava:tokens', 'json');
    if (body.object_type === 'activity' && body.aspect_type === 'create' && t && body.owner_id === t.athleteId) {
      await enqueue(env, body.object_id);
    }
    return json({ ok: true });
  }

  if (pathname === '/pair' && method === 'POST') {
    // Protection : appairage fermé après succès ; 5 essais ratés → blocage 1 h.
    if (await env.KV.get('pair:locked')) return json({ error: 'Appairage fermé : un téléphone est déjà relié. Demande sa réouverture.' }, 403);
    const fails = Number(await env.KV.get('pair:fails')) || 0;
    if (fails >= 5) return json({ error: 'Trop d’essais ratés : réessaie dans une heure.' }, 429);
    const code = String(body.code || '').replace(/\s/g, '');
    if (!env.PAIRING_CODE || code !== env.PAIRING_CODE.replace(/\s/g, '')) {
      await env.KV.put('pair:fails', String(fails + 1), { expirationTtl: 3600 });
      return json({ error: `Code d’appairage incorrect (${4 - fails} essai${4 - fails > 1 ? 's' : ''} restant${4 - fails > 1 ? 's' : ''}).` }, 403);
    }
    if (!body.token || String(body.token).length < 32) return json({ error: 'Jeton invalide.' }, 400);
    await env.KV.put('app:token', await sha256(body.token));
    await env.KV.put('pair:locked', '1');
    await env.KV.delete('pair:fails');
    return json({ ok: true });
  }

  // Routine Claude (abonnement) : récupère le travail et dépose les analyses.
  if (pathname.startsWith('/coach/inbox') || pathname.startsWith('/coach/insight')) {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!env.COACH_TOKEN || token !== env.COACH_TOKEN) return json({ error: 'Non autorisé.' }, 401);

    if (pathname === '/coach/inbox' && method === 'GET') {
      const now = local(env);
      const insights = (await env.KV.get('insights', 'json')) || [];
      const weekId = `week-${mondayOf(now.date)}`;
      let nights = [];
      try { nights = (await wellness(env, addDays(now.date, -56), now.date)).map(pickWellness); } catch (e) { console.warn(e); }

      // Détail de chaque sortie en attente + 4 semaines d'historique (le serveur détient l'accès Strava).
      const pending = (await env.KV.get('pending', 'json')) || [];
      const work = [];
      for (const p of pending.slice(0, 5)) {
        try {
          const a = await stravaApi(env, `/activities/${p.id}`);
          const after = Math.floor(Date.parse(a.start_date) / 1000) - 28 * DAY;
          const recent = (await stravaApi(env, '/athlete/activities', { after, per_page: 100 })).filter((x) => x.id !== a.id).map(summaryActivity);
          work.push({ ...p, details: compactActivity(a), recent_4_semaines: recent });
        } catch (e) { work.push({ ...p, erreur: e.message }); }
      }
      const reviewDue = now.wd === 7 && now.mins >= 17 * 60 && !insights.some((i) => i.id === weekId);
      let review8 = null;
      if (reviewDue || url.searchParams.get('review') === '1') {
        try { review8 = await reviewData(env); } catch (e) { review8 = { erreur: e.message }; }
      }

      return json({
        a_analyser: work,
        bilan_8_semaines: review8,
        wellness_56_nuits: nights,
        now: now.date,
        timezone: env.TIMEZONE,
        context: (await env.KV.get('ctx', 'json')) || {},
        pending: (await env.KV.get('pending', 'json')) || [],
        reviewDue,
        reviewId: weekId,
        recent: insights.slice(0, 8).map((i) => ({ id: i.id, type: i.type, date: i.date, title: i.title, headline: i.headline })),
      });
    }
    if (pathname === '/coach/insight' && method === 'POST') {
      const type = body.type === 'review' ? 'review' : 'activity';
      if (!body.headline || !body.body) return json({ error: 'headline et body requis.' }, 400);
      const now = local(env);
      const insight = {
        id: type === 'review' ? `week-${mondayOf(now.date)}` : `act-${body.activityId}`,
        type,
        activityId: body.activityId || null,
        sport: body.sport || null,
        date: body.date || now.date,
        title: body.title || (type === 'review' ? 'Bilan du coach' : 'Sortie'),
        km: body.km || null,
        headline: String(body.headline).slice(0, 160),
        body: String(body.body).slice(0, 6000),
        createdAt: Date.now(),
        source: 'routine',
      };
      await saveInsight(env, insight);
      if (type === 'activity') {
        const pending = ((await env.KV.get('pending', 'json')) || []).filter((p) => String(p.id) !== String(body.activityId));
        await env.KV.put('pending', JSON.stringify(pending));
        await env.KV.put(`done:${body.activityId}`, '1', { expirationTtl: 90 * DAY });
      }
      const icon = type === 'review' ? '🧠' : /Ride/.test(insight.sport || '') ? '🚴' : '🏃';
      // Notification dépliable : résumé + début du texte (Markdown simplifié en texte brut).
      const plain = insight.body.replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/^[-•*]\s+/gm, '• ').trim();
      const excerpt = plain.length > 380 ? `${plain.slice(0, 377).replace(/\s+\S*$/, '')}…` : plain;
      const push = await sendPush(env, {
        title: `${icon} ${type === 'review' ? 'Bilan du coach' : insight.title}`,
        body: `${insight.headline}\n\n${excerpt}`,
        url: `${env.APP_URL}#/coach`,
        tag: insight.id,
      });
      return json({ ok: true, id: insight.id, push });
    }
    return json({ error: 'Introuvable' }, 404);
  }

  // Protégées (appli appairée)
  if (!(await isAuthorized(request, env))) return json({ error: 'Non autorisé : appaire l’appli dans les réglages.' }, 401);

  // Sauvegarde automatique des données du téléphone : la dernière + une par jour (30 jours).
  if (pathname === '/backup' && method === 'POST') {
    if (!body || body.app !== 'entrainement') return json({ error: 'Sauvegarde non reconnue.' }, 400);
    const text = JSON.stringify(body);
    if (text.length > 20 * 1024 * 1024) return json({ error: 'Sauvegarde trop grosse.' }, 413);
    const day = local(env).date;
    const meta = { at: Date.now(), size: text.length, sessions: (body.sessions || []).length };
    // Garde-fou : un téléphone neuf (presque vide) n'écrase pas une sauvegarde bien remplie.
    const prev = (await env.KV.getWithMetadata('backup:latest')).metadata;
    if (prev && prev.sessions >= 20 && meta.sessions < prev.sessions / 2 && url.searchParams.get('force') !== '1') {
      return json({ error: `Le serveur a une sauvegarde plus complète (${prev.sessions} séances contre ${meta.sessions}) : restaure-la d'abord.` }, 409);
    }
    await env.KV.put('backup:latest', text, { metadata: meta });
    await env.KV.put(`backup:day:${day}`, text, { metadata: meta, expirationTtl: 30 * DAY });
    return json({ ok: true, ...meta });
  }
  if (pathname === '/backup/list' && method === 'GET') {
    const { keys } = await env.KV.list({ prefix: 'backup:day:' });
    return json(keys.map((k) => ({ day: k.name.slice(11), ...(k.metadata || {}) })).sort((a, b) => b.day.localeCompare(a.day)));
  }
  if (pathname === '/backup' && method === 'GET') {
    const day = url.searchParams.get('day');
    const text = await env.KV.get(day ? `backup:day:${day}` : 'backup:latest');
    if (!text) return json({ error: 'Aucune sauvegarde sur le serveur.' }, 404);
    return new Response(text, { headers: { 'Content-Type': 'application/json' } });
  }

  if (pathname === '/status' && method === 'GET') {
    const subs = (await env.KV.get('push:subs', 'json')) || [];
    return json({
      strava: !!(await env.KV.get('strava:tokens')),
      webhook: await env.KV.get('strava:webhook'),
      notifications: subs.length,
      intervals: !!env.INTERVALS_API_KEY,
      claude: !!env.ANTHROPIC_API_KEY,
      queue: ((await env.KV.get('queue', 'json')) || []).length,
      pending: ((await env.KV.get('pending', 'json')) || []).length,
      routine: !!env.COACH_TOKEN,
    });
  }
  if (pathname === '/push/subscribe' && method === 'POST') {
    const sub = body.subscription;
    if (!sub || !sub.endpoint || !sub.keys) return json({ error: 'Abonnement invalide.' }, 400);
    const subs = ((await env.KV.get('push:subs', 'json')) || []).filter((s) => s.endpoint !== sub.endpoint);
    subs.push({ endpoint: sub.endpoint, keys: sub.keys });
    await env.KV.put('push:subs', JSON.stringify(subs.slice(-5)));
    return json({ ok: true });
  }
  if (pathname === '/push/test' && method === 'POST') {
    return json(await sendPush(env, { title: '✅ Notifications actives', body: 'Le serveur de ton appli peut te prévenir.', url: env.APP_URL, tag: 'test' }));
  }
  if (pathname === '/strava/exchange' && method === 'POST') {
    const { tokens, athlete } = await exchangeCode(env, body.code);
    let webhook;
    try { webhook = await ensureWebhook(env, url.origin); } catch (e) { webhook = `erreur : ${e.message}`; }
    await env.KV.put('poll:after', String(Math.floor(Date.now() / 1000)));
    return json({ athlete, accessToken: tokens.access, expiresAt: tokens.expiresAt, webhook });
  }
  if (pathname === '/strava/token' && method === 'GET') {
    const t = await accessToken(env);
    return json({ accessToken: t.access, expiresAt: t.expiresAt });
  }
  if (pathname === '/context' && method === 'POST') {
    await env.KV.put('ctx', JSON.stringify(body).slice(0, 200000));
    return json({ ok: true });
  }
  if (pathname === '/insights' && method === 'GET') {
    return json((await env.KV.get('insights', 'json')) || []);
  }
  if (pathname === '/coach/ask' && method === 'POST') {
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'Questions au coach : clé API Claude nécessaire sur le serveur.' }, 400);
    const question = String(body.question || '').trim().slice(0, 1500);
    if (question.length < 3) return json({ error: 'Pose ta question en quelques mots.' }, 400);
    const insights = (await env.KV.get('insights', 'json')) || [];
    const history = insights.filter((i) => i.type === 'qa').slice(0, 4).map((i) => ({ question: i.question, reponse: i.body.slice(0, 800) }));
    const data = await reviewData(env);
    const ctx = (await env.KV.get('ctx', 'json')) || {};
    const r = await answerQuestion(env, { question, history, ...data, ctx });
    const now = local(env);
    const insight = { id: `qa-${Date.now()}`, type: 'qa', date: now.date, title: 'Ta question', question, headline: r.headline, body: r.body, createdAt: Date.now() };
    await saveInsight(env, insight);
    return json(insight);
  }
  if (pathname === '/coach/review' && method === 'POST') {
    return json(await review(env));
  }
  if (pathname === '/coach/analyze' && method === 'POST') {
    let id = body.id;
    if (!id) {
      const list = await stravaApi(env, '/athlete/activities', { per_page: 10 });
      const last = list.find((a) => ANALYSED_SPORTS.has(a.sport_type));
      if (!last) return json({ error: 'Aucune sortie running ou vélo récente.' }, 404);
      id = last.id;
    }
    return json(await analyse(env, id, { force: true }));
  }
  return json({ error: 'Introuvable' }, 404);
}

// Secrets saisis en ligne de commande : on retire espaces et retours à la ligne parasites.
const clean = (env) => Object.fromEntries(Object.entries(env).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));

export default {
  async fetch(request, rawEnv, ctx) {
    const env = clean(rawEnv);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    try {
      return withCors(await route(request, env, ctx, new URL(request.url)), cors);
    } catch (e) {
      console.error(e);
      return withCors(json({ error: e.message }, 500), cors);
    }
  },
  async scheduled(event, rawEnv, ctx) {
    ctx.waitUntil(tick(clean(rawEnv)));
  },
};
