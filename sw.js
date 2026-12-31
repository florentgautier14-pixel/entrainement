// Service worker : met toute l'appli en cache pour qu'elle marche hors-ligne.
// ⚠️ À chaque mise à jour des fichiers, incrémente VERSION pour que le téléphone
// récupère la nouvelle version.
// ⚠️ Ne jamais supprimer un module JS : une ancienne version en cache peut encore l'importer.
const VERSION = 'v6.5';
const CACHE = `entrainement-${VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './fonts/figtree.woff2',
  './fonts/yellowtail.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/app.js',
  './js/db.js',
  './js/dates.js',
  './js/planner.js',
  './js/streak.js',
  './js/challenge.js',
  './js/data/program.js',
  './js/data/renfo.js',
  './js/data/daily.js',
  './js/data/variants.js',
  './js/ui/components.js',
  './js/ui/session-sheet.js',
  './js/ui/figures.js',
  './js/views/home.js',
  './js/views/week.js',
  './js/views/flamme.js',
  './js/views/renfo-list.js',
  './js/views/renfo-player.js',
  './js/views/settings.js',
  './js/views/journal.js',
  './js/views/year-compare.js',
  './js/views/placeholder.js',
  './js/views/perfs.js',
  './js/strava/auth.js',
  './js/strava/api.js',
  './js/strava/sync.js',
  './js/strava/stats.js',
  './js/views/forme.js',
  './js/health/intervals.js',
  './js/health/stats.js',
  './js/ui/chart.js',
  './js/health/sleep.js',
  './js/server.js',
  './js/coach-context.js',
  './js/views/coach.js',
  './js/weather.js',
  './js/paces.js',
  './js/backup.js',
  './js/version.js',
  './js/plan.js',
  './js/bike.js',
  './js/ui/plan-sheet.js',
  './js/readiness.js',
  './js/renfo-progress.js',
  './js/trophies.js',
  './js/ui/share.js',
  './js/health/watch.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache: 'reload' = on ignore le cache HTTP (GitHub Pages garde les fichiers 10 min),
    // sinon on risque d'enregistrer un mélange d'anciens et de nouveaux fichiers.
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Uniquement nos propres fichiers : Strava & co passent directement par le réseau.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});

// ---------- Notifications (envoyées par le serveur Cloudflare) ----------
self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { title: 'Mon entraînement', body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(msg.title || 'Mon entraînement', {
    body: msg.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: msg.tag || undefined,
    data: { url: msg.url || './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : './', self.location.href).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        await w.focus();
        return w.navigate(target).catch(() => w.postMessage({ goto: target }));
      }
    }
    return self.clients.openWindow(target);
  })());
});
