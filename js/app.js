// Démarrage + navigation par onglets (#/, #/semaine, #/renfo, #/renfo/A, #/journal, #/perfs, #/reglages).
import { initDB, getMeta, setMeta } from './db.js';
import { todayKey, mondayOf } from './dates.js';
import { closeSheets, toast } from './ui/components.js';
import * as home from './views/home.js';
import * as week from './views/week.js';
import * as renfoList from './views/renfo-list.js';
import * as player from './views/renfo-player.js';
import * as settings from './views/settings.js';
import * as placeholder from './views/placeholder.js';

const ROUTES = {
  '': home,
  semaine: week,
  renfo: renfoList,
  journal: placeholder,
  perfs: placeholder,
  reglages: settings,
};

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
    t.classList.toggle('active', r === name || (r === 'renfo' && name === 'renfo'));
  });
}

window.addEventListener('hashchange', () => {
  closeSheets();
  render();
  window.scrollTo(0, 0);
});

// Redessine l'écran courant après une modification (sans perdre le défilement).
window.addEventListener('app:refresh', () => {
  if (current === player) return;
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
});

window.addEventListener('app:error', (e) => toast(e.detail));

// Retour sur l'appli (ex. le lendemain matin) : on rafraîchit la date du jour.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && current !== player) window.dispatchEvent(new Event('app:refresh'));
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
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Nouvelle version installée', { action: 'Recharger', onAction: () => location.reload(), ms: 10000 });
  });
}

async function boot() {
  try {
    await initDB();
  } catch (e) {
    view.innerHTML = '<div class="card">Impossible d’ouvrir le stockage local (navigation privée ?).</div>';
    return;
  }
  if (!getMeta('startWeek')) {
    const t = todayKey();
    setMeta('startWeek', mondayOf(t));
    setMeta('pullStart', t);
    setMeta('installedAt', t);
  }
  render();
  registerSW();
}

boot();
