// Démarrage + navigation par onglets (#/, #/semaine, #/defi, #/renfo, #/renfo/A, #/journal, #/perfs, #/reglages).
import { initDB, getMeta, setMeta, state, saveSession } from './db.js';
import { todayKey, mondayOf } from './dates.js';
import { closeSheets, toast } from './ui/components.js';
import * as home from './views/home.js';
import * as week from './views/week.js';
import * as flamme from './views/flamme.js';
import * as renfoList from './views/renfo-list.js';
import * as player from './views/renfo-player.js';
import * as settings from './views/settings.js';
import * as journal from './views/journal.js';
import * as perfs from './views/perfs.js';
import * as forme from './views/forme.js';
import * as coach from './views/coach.js';
import { syncCoach } from './coach-context.js';
import { resetFutureWeeks, getRaces, setRaces, weeksAround } from './plan.js';
import { renfoDetail } from './planner.js';
import { RENFO } from './data/renfo.js';
import { refreshWeather, weatherOutdated } from './weather.js';
import { syncHealthIfStale } from './health/intervals.js';
import { handleCallback } from './strava/auth.js';
import { sync, syncIfStale } from './strava/sync.js';
import { backupIfStale } from './backup.js';
import { newTrophies } from './trophies.js';

const ROUTES = {
  '': home,
  semaine: week,
  defi: flamme,
  flamme, // ancien nom (v6.3)
  renfo: renfoList,
  journal,
  perfs,
  forme,
  coach,
  reglages: settings,
};

const autoRefresh = () => window.dispatchEvent(new CustomEvent('app:refresh', { detail: { auto: true } }));

/** Synchro Strava en tâche de fond (si connectée et pas faite depuis 15 min). */
async function autoSync(force = false) {
  // Données de forme (Intervals.icu) : en parallèle, sans message sauf erreur de clé.
  // Contexte du coach (programme, routine, séances) + analyses de Claude.
  syncCoach().then((list) => { if (list) autoRefresh(); });
  backupIfStale();
  refreshWeather(!!weatherOutdated()).then((d) => { if (d) autoRefresh(); });
  const h = syncHealthIfStale();
  if (h) h.then((r) => { if (r.error && /refusée/.test(r.error)) toast(r.error); autoRefresh(); });
  const p = force ? sync() : syncIfStale();
  if (!p) return;
  autoRefresh();
  const r = await p;
  if (r.matched) toast(`✓ ${r.matched} séance${r.matched > 1 ? 's' : ''} Strava cochée${r.matched > 1 ? 's' : ''}`);
  else if (r.error && (force || !r.rateLimited)) toast(r.error);
  autoRefresh();
}

/** Félicite pour chaque nouveau trophée (une fois). */
function celebrateTrophies() {
  try {
    const fresh = newTrophies();
    if (fresh.length) setTimeout(() => toast(`🏆 Nouveau trophée : ${fresh.map((t) => `${t.icon} ${t.label}`).join(', ')}`, { ms: 7000 }), 2500);
  } catch (e) { console.warn(e); }
}
window.addEventListener('app:refresh', () => { if (current !== player) celebrateTrophies(); });

const view = document.getElementById('view');
let cleanup = null;
let current = null;

function parse() {
  const [name = '', arg] = location.hash.replace(/^#\/?/, '').split('/');
  return { name, arg };
}

function render() {
  const { name, arg } = parse();
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;

  const mod = name === 'renfo' && arg ? player : ROUTES[name] || home;
  current = mod;
  const page = document.createElement('div');
  view.replaceChildren(page);
  try {
    cleanup = mod.render(page, arg, name) || null;
  } catch (e) {
    console.error(e);
    page.innerHTML = `<div class="card">Oups, erreur d'affichage : ${String(e.message || e)}</div>`;
  }

  document.body.classList.toggle('immersive', mod === player);
  document.querySelectorAll('.tab').forEach((t) => {
    const r = t.dataset.route;
    t.classList.toggle('active', r === name || (r === 'defi' && ['renfo', 'flamme'].includes(name)));
  });
}

window.addEventListener('hashchange', () => {
  closeSheets();
  render();
  window.scrollTo(0, 0);
});

// Redessine l'écran courant après une modification (sans perdre le défilement).
window.addEventListener('app:refresh', (e) => {
  if (current === player) return;
  // Un rafraîchissement automatique ne doit pas effacer une saisie en cours.
  const focused = document.activeElement;
  if (e.detail && e.detail.auto && focused && view.contains(focused) && /INPUT|TEXTAREA/.test(focused.tagName)) return;
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
});

window.addEventListener('app:error', (e) => toast(e.detail));

// Notification touchée alors que l'appli était ouverte : aller à l'écran visé.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.goto) location.href = e.data.goto;
  });
}

// Retour sur l'appli (ex. le lendemain matin) : on rafraîchit la date du jour.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && current !== player) {
    autoRefresh();
    autoSync();
  }
});

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local && !location.search.includes('sw=1')) {
    // En développement local : pas de cache, pour voir les modifs tout de suite.
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    return;
  }
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // Cherche une mise à jour à chaque retour sur l'appli (pas seulement au lancement).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('SW', e));
  let pendingReload = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    // Appli en arrière-plan : on recharge au prochain retour, sans rien demander.
    if (document.visibilityState === 'hidden') { pendingReload = true; return; }
    toast('Nouvelle version installée', { action: 'Recharger', onAction: () => location.reload(), ms: 10000 });
  });
  document.addEventListener('visibilitychange', () => {
    if (pendingReload && document.visibilityState === 'visible' && current !== player) location.reload();
  });
}

async function boot() {
  try {
    await initDB();
  } catch (e) {
    view.innerHTML = '<div class="card">Impossible d’ouvrir le stockage local (navigation privée ?).</div>';
    window.__booted = true;
    return;
  }
  if (!getMeta('startWeek')) {
    const t = todayKey();
    setMeta('planRev', 6); // nouvelle installation : rien à migrer
    setMeta('startWeek', mondayOf(t));
    setMeta('pullStart', t);
    setMeta('installedAt', t);
  }
  // v5.4 : nouveau calcul du plan (début de prépa, volume progressif) → on recalcule les semaines à venir.
  if (getMeta('planRev', 0) < 2) {
    resetFutureWeeks();
    setMeta('planRev', 2);
  }
  // v6.2 : courses test pendant la prépa ; la première est ajoutée d'office.
  if (getMeta('planRev', 0) < 3) {
    const race = { id: 'cote112-2027', name: 'Côte 112 (Esquay)', date: '2027-04-04', dist: '10K', note: 'course nature, ~100 m D+, à l’effort plutôt qu’au chrono' };
    if (!getRaces().some((r) => r.date === race.date)) setRaces([...getRaces(), race]);
    resetFutureWeeks(todayKey(), weeksAround(race.date));
    setMeta('planRev', 3);
  }
  // v6.4 à v6.4.2 : chaque renfo commence par les pompes et tractions → description et durée des séances à venir.
  if (getMeta('planRev', 0) < 6) {
    for (const s of [...state.sessions.values()]) {
      if (s.kind === 'renfo' && s.status === 'planned' && s.date >= todayKey() && RENFO[s.renfo]) saveSession({ ...s, detail: renfoDetail(s.renfo) });
    }
    setMeta('planRev', 6);
  }
  // Retour de la page d'autorisation Strava ? (nettoie l'URL avant d'afficher)
  const callback = handleCallback();
  render();
  window.__booted = true;
  registerSW();

  const cb = await callback;
  if (cb) {
    if (!cb.ok) toast(cb.message, { ms: 8000 });
    else {
      toast(cb.partial ? 'Strava connecté, mais accès partiel aux activités.' : cb.viaServer ? 'Strava relié au serveur ✓ Les analyses de Claude sont actives.' : 'Strava connecté ✓ Première synchro en cours…', { ms: 6000 });
      return autoSync(true);
    }
  }
  autoSync();
}

boot();
