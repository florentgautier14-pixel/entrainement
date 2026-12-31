# Mon entraînement — PWA perso

Planning course + renfo guidé + routine quotidienne (20 pompes + tractions) avec série.
100 % statique, hors-ligne, données stockées sur le téléphone (IndexedDB).

## Tester sur le PC

```powershell
powershell -ExecutionPolicy Bypass -File dev-server.ps1
```

Puis ouvrir http://localhost:8080. En local, le service worker est désactivé pour voir
les modifs tout de suite (ajouter `?sw=1` à l'adresse pour tester le mode hors-ligne).

## Mettre en ligne (GitHub Pages, gratuit)

Android n'installe une PWA que si elle est servie en **HTTPS**.

1. Créer un dépôt GitHub (ex. `entrainement`), y pousser tous les fichiers de ce dossier.
2. Dépôt → **Settings → Pages** → Source : *Deploy from a branch* → branche `main`, dossier `/ (root)`.
3. L'appli est disponible à `https://<ton-pseudo>.github.io/entrainement/`.

## Installer sur Android

1. Ouvrir l'adresse dans **Chrome**.
2. Menu ⋮ → **Ajouter à l'écran d'accueil** → **Installer**.
3. L'icône 🔥 apparaît ; l'appli s'ouvre en plein écran et marche sans réseau.

## Mettre à jour

Après avoir modifié des fichiers : incrémenter `VERSION` dans `sw.js`, pousser sur GitHub.
Au prochain lancement, l'appli propose « Nouvelle version installée → Recharger ».

## Sauvegarde

- **Automatique** (v4.5, si le serveur est relié) : copie envoyée au serveur Cloudflare deux fois par jour au plus,
  30 jours d'historique. Réglages → Sauvegarde → **Restaurer depuis le serveur…**
- **Fichier** : Réglages → **Exporter** (JSON, sans clés ni jetons), **Importer** pour restaurer.

## Structure

```
index.html, manifest.webmanifest, sw.js, icons/, css/app.css
js/app.js            démarrage + navigation
js/db.js             stockage IndexedDB + export/import
js/dates.js          semaines lun→dim, formats FR
js/planner.js        génération de la semaine, fait/décaler/annuler
js/bike.js           équivalence course → vélo d'intérieur (durée, blocs, km équivalents)
js/streak.js         série pompes + tractions
js/challenge.js      page Défi : paliers, séries passées, cumuls
js/data/             semaine type, séances A→E, phases tractions (contenu du Google Sheet)
js/ui/               composants, menus de séance, silhouettes SVG animées
js/views/            accueil, semaine, défi (flamme.js), renfo, lecteur guidé, réglages
```

## Strava (v2)

- Réglages ⚙️ → Strava : guide pour créer ton app sur https://www.strava.com/settings/api
  (Authorization Callback Domain = `ton-pseudo.github.io`), puis saisie du Client ID / Client Secret.
- Tout se passe dans le navigateur (Strava accepte les appels directs) : pas de serveur.
  Compromis : le Client Secret est stocké sur le téléphone, envoyé uniquement à Strava, exclu des exports.
- Synchro auto à l'ouverture (si > 15 min) : coche les séances de course (km réels), ajoute les sorties
  non prévues, coche le vélo s'il est au programme du jour (v6.5), ignore l'elliptique. Première synchro : depuis le 1er janvier de l'an dernier.
- Perfs : records par distance (best efforts Strava + saisie manuelle), top 3 de l'année,
  segments favoris ⭐ + segments courus souvent, avec écart au KOM (« à portée » ≤ 5 %).
- Limite Strava : 100 requêtes / 15 min. L'analyse détaillée des sorties se fait par lots de 75 (segments rafraîchis une fois l'historique analysé).

Fichiers : `js/strava/auth.js` (OAuth + jetons), `api.js`, `sync.js`, `stats.js`, `js/views/perfs.js`.

## Journal (v2.1)

Vue mois en calendrier : km de course par jour, points course / renfo / routine, détail au toucher
(y compris les autres activités Strava, marquées « hors course »), résumé du mois, swipe pour changer de mois.
Cumul de l'année (v4.4) : courbe de l'année en cours vs l'année précédente, course (km), vélo (km) ou HIIT (temps).
Avant le début du suivi, l'historique vient des sorties Strava.

## Serveur (v4) : notifications + coach Claude

Dossier `worker/` : Cloudflare Worker (offre gratuite) déployé sur
`https://entrainement.entrainement-worker.workers.dev`.

- Strava : jetons détenus par le serveur, webhook « nouvelle activité » → analyse par Claude
  (Opus 5.5, fallbacks serveur activés) → notification + écran Coach.
- Coucher : soirs du dimanche au jeudi, notification 10 min avant l'heure conseillée.
- Bilan de progression par Claude chaque dimanche à 19h (ou bouton « Bilan maintenant »).
- Notifications Web Push (VAPID + aes128gcm, sans service tiers).

Déployer : automatique par GitHub (workflow « Déployer le serveur ») à chaque mise en ligne
sur `main` qui touche `worker/`, ou à la main depuis l'onglet Actions → Run workflow.
Secrets du dépôt requis : `CLOUDFLARE_API_TOKEN` (modèle « Edit Cloudflare Workers ») et
`CLOUDFLARE_ACCOUNT_ID`. Depuis un PC : `cd worker && npx.cmd wrangler deploy`.
Secrets : `npx.cmd wrangler secret put ANTHROPIC_API_KEY` (idem `STRAVA_CLIENT_ID`,
`STRAVA_CLIENT_SECRET`, `INTERVALS_API_KEY`, `PAIRING_CODE`). Aucun secret dans le dépôt.
