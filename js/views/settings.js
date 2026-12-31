// Réglages : progression tractions, dimanche par défaut, son, sauvegarde.
import { getMeta, setMeta, exportData, importData } from '../db.js';
import { todayKey } from '../dates.js';
import { phaseInfo } from '../data/daily.js';
import { fillStreakFrom } from '../streak.js';
import { refresh, toast, esc, openSheet } from '../ui/components.js';
import { getStrava, saveStrava, isConfigured, isConnected, startAuth, disconnect } from '../strava/auth.js';
import { sync, isSyncing, resetSync } from '../strava/sync.js';
import { ago } from './perfs.js';
import { getIntervals, saveIntervals, isHealthConnected, testKey, syncHealth, isHealthSyncing, resetHealth, disconnectHealth } from '../health/intervals.js';
import { SERVER_DEFAULT, getServer, saveServer, isPaired, pair, unpair, enablePush, testPush, serverStatus } from '../server.js';
import { syncCoach } from '../coach-context.js';
import { lastBackup, backupNow, listBackups, restoreBackup } from '../backup.js';
import { APP_VERSION } from '../version.js';
import { getWeekType, setWeekDay, RUN_TYPES, getQualityDay, getBaseKm, resetFutureWeeks, getGoal } from '../plan.js';
import { openPlan } from '../ui/plan-sheet.js';
import { LETTERS, RENFO } from '../data/renfo.js';
import { getWeatherLoc, searchCity, setWeatherLoc, useGps } from '../weather.js';

let editing = false;

function serverSection() {
  const s = getServer();
  if (!isPaired()) {
    return `<div class="card guide">
      <b>Relier le serveur (notifications + coach Claude)</b>
      <p class="muted" style="font-size:14px;margin:6px 0 4px">Adresse et code d'appairage choisis à l'installation du serveur.</p>
      <div class="field"><div class="fl-l">Adresse</div><input type="text" id="srvUrl" value="${esc(s.url || SERVER_DEFAULT)}" placeholder="https://….workers.dev" autocomplete="off"></div>
      <div class="field"><div class="fl-l">Code d'appairage</div><input type="text" inputmode="numeric" id="srvCode" placeholder="6 chiffres" autocomplete="off"></div>
      <button class="btn flame full" data-act="srv-pair" style="margin-top:8px">Appairer</button>
    </div>`;
  }
  const st = getStrava();
  const bed = getMeta('notifyBedtime', true);
  const renfo = getMeta('notifyRenfo', true);
  return `<div class="card">
    <div class="fl-l">✅ Serveur relié<small>${esc(s.url)}</small></div>
    <div class="srv-status" id="srvStatus">Vérification du serveur…</div>
    ${s.lastError ? `<p class="hint warn">⚠️ ${esc(s.lastError)}</p>` : ''}
    <div class="field"><div class="fl-l">Notifications<small>${s.push ? 'Activées sur ce téléphone' : 'Coucher − 10 min, renfo du matin, analyse de chaque sortie, bilan du dimanche'}</small></div>
      ${s.push ? '<button class="btn small" data-act="srv-test">Tester</button>' : '<button class="btn small flame" data-act="srv-push">Activer</button>'}</div>
    <div class="field"><div class="fl-l">Strava via le serveur<small>${st.viaServer ? 'Oui : analyses automatiques actives' : 'Nécessaire pour analyser chaque sortie'}</small></div>
      ${st.viaServer ? '<span class="tag ok">✓</span>' : '<button class="btn small flame" data-act="srv-strava">Relier</button>'}</div>
    <div class="field"><div class="fl-l">Rappel de coucher<small>Soirs du dimanche au jeudi, 10 min avant, avec l'heure où dormir pour viser ≥ 90</small></div>
      <div class="seg renfo" style="margin:0;min-width:130px">
        <button data-act="srv-bed" data-v="1" class="${bed ? 'on' : ''}">Oui</button>
        <button data-act="srv-bed" data-v="0" class="${!bed ? 'on' : ''}">Non</button>
      </div></div>
    <div class="field"><div class="fl-l">Rappel du renfo<small>Les matins de séance, ouvre le renfo du jour</small></div>
      <div style="display:flex;gap:6px;align-items:center">
        <input type="time" id="renfoTime" value="${getMeta('renfoTime', '06:45')}" ${renfo ? '' : 'disabled'}>
        <div class="seg renfo" style="margin:0;min-width:110px">
          <button data-act="srv-renfo" data-v="1" class="${renfo ? 'on' : ''}">Oui</button>
          <button data-act="srv-renfo" data-v="0" class="${!renfo ? 'on' : ''}">Non</button>
        </div>
      </div></div>
    <div style="padding-top:12px;border-top:1px solid var(--border)">
      <div class="fl-l">Ton profil pour le coach<small>Âge, niveau, records de référence, objectifs, contraintes… Stocké sur ton serveur, jamais dans le code public.</small></div>
      <textarea id="athleteNote" placeholder="Ex. : 37 ans, 10 km en 35:42 (nov. 2026), phase d'entretien hivernal, renfo chaise romaine…">${esc(getMeta('athleteNote', ''))}</textarea>
      <button class="btn small" data-act="srv-note" style="margin-top:8px">Enregistrer le profil</button>
    </div>
    <button class="btn link full" data-act="srv-unpair">Délier ce téléphone</button>
  </div>`;
}

const JOURS_L = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

function planSection() {
  const week = getWeekType();
  const q = getQualityDay();
  const base = getBaseKm();
  const g = getGoal();
  const sel = (wd, cur) => `<select data-wd="${wd}" data-k="run">${Object.entries(RUN_TYPES)
    .filter(([k]) => k !== 'sl' || wd === 7 || cur === 'sl')
    .map(([k, r]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${r.label}</option>`).join('')}</select>`;
  const ren = (wd, cur) => `<select data-wd="${wd}" data-k="renfo"><option value="">—</option>${LETTERS.map((l) => `<option value="${l}" ${l === cur ? 'selected' : ''}>${l} · ${RENFO[l].title}</option>`).join('')}</select>`;
  return `<div class="card">
    <div class="field"><div class="fl-l">Objectif de course<small>${g ? `${esc(g.name || g.dist)} le ${g.date.split('-').reverse().join('/')}` : 'Aucun : semaines d’entretien'}</small></div>
      <button class="btn small flame" data-act="plan-open">${g ? 'Mon plan' : 'Ajouter'}</button></div>
    <div class="field"><div class="fl-l">Jour de la séance de qualité<small>Quand un objectif est fixé (hors semaines de récup)</small></div>
      <select id="qDay">${[1, 2, 3, 4, 5].map((d) => `<option value="${d}" ${d === q ? 'selected' : ''}>${JOURS_L[d]}</option>`).join('')}</select></div>
    <div class="field"><div class="fl-l">Volume de référence<small>Km de course par semaine en entretien ; adapté selon la phase</small></div>
      <div style="display:flex;gap:6px;align-items:center"><input type="number" id="baseMin" value="${base.min}" min="5" max="200" style="width:64px"> à <input type="number" id="baseMax" value="${base.max}" min="5" max="200" style="width:64px"> km</div></div>
    <div class="fl-l" style="display:block;font-weight:600;margin-top:6px">Semaine type<small style="display:block;font-weight:400">Course du midi et renfo du matin, jour par jour. Pour un vélo fixe chaque semaine, choisis « Vélo d'intérieur » : le mercredi est le mieux placé, au lendemain de la séance de qualité.</small></div>
    <div class="wt-grid">${[1, 2, 3, 4, 5, 6, 7].map((wd) => `<span class="wt-d">${JOURS_L[wd].slice(0, 3)}</span>${sel(wd, week[wd].run)}${ren(wd, week[wd].renfo)}`).join('')}</div>
    <button class="btn small full" data-act="plan-apply" style="margin-top:10px">Appliquer aux semaines à venir</button>
  </div>`;
}

function backupSection() {
  const b = lastBackup();
  const auto = isPaired()
    ? `<div class="field"><div class="fl-l">Sauvegarde automatique<small>${b.at ? `Dernière : ${ago(b.at)}` : 'Pas encore faite'} · sur ton serveur, deux fois par jour au plus, 30 jours d'historique</small></div>
        <button class="btn small" data-act="bk-now">Maintenant</button></div>
      ${b.error ? `<p class="hint warn">⚠️ ${esc(b.error)}</p>` : ''}
      <button class="btn full" data-act="bk-restore" style="margin:4px 0 12px">↩ Restaurer depuis le serveur…</button>`
    : '<p class="hint warn" style="margin:0 0 12px">⚠️ Sans serveur relié, tes données ne sont que sur ce téléphone : pense à exporter un fichier de temps en temps.</p>';
  return `<div class="card">
    ${auto}
    <div class="fl-l" style="display:block;font-weight:600">Fichier<small style="display:block;font-weight:400">Une copie à garder où tu veux (sans tes clés ni jetons)</small></div>
    <div class="actions" style="margin-top:8px">
      <button class="btn" data-act="export">⬇ Exporter</button>
      <button class="btn" data-act="import">⬆ Importer</button>
    </div>
    <input type="file" id="importFile" accept="application/json,.json" hidden>
  </div>`;
}

/** Après une restauration : on retélécharge Strava et la forme, puis on recharge l'appli. */
function afterRestore() {
  saveStrava({ cursor: null, lastSync: 0 });
  saveIntervals({ lastSync: 0, lastDate: null });
  toast('Sauvegarde restaurée ✓ Rechargement…');
  setTimeout(() => location.reload(), 900);
}

async function openRestore() {
  let list;
  try { list = await listBackups(); } catch (e) { return toast(e.message); }
  if (!list.length) return toast('Aucune sauvegarde sur le serveur pour l’instant.');
  const fmtDay = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  openSheet(`<h3>Restaurer une sauvegarde</h3>
    <div class="sub">Remplace toutes les données de ce téléphone (séances, routine, renfos, réglages) par celles du jour choisi. Strava et la forme sont ensuite retéléchargés.</div>
    ${list.slice(0, 30).map((b) => `<button class="opt" data-a="pick" data-day="${b.day}"><span class="oi">🗂️</span><span>${fmtDay(b.day)}<small class="muted" style="display:block;font-weight:400;font-size:13px">${b.sessions ?? '?'} séances · ${Math.max(1, Math.round((b.size || 0) / 1024))} Ko</small></span></button>`).join('')}`,
  async (a, el, sh) => {
    if (a !== 'pick') return;
    if (!confirm(`Remplacer toutes les données par la sauvegarde du ${fmtDay(el.dataset.day)} ?`)) return;
    sh.close();
    try {
      await restoreBackup(el.dataset.day);
      afterRestore();
    } catch (e) {
      toast(`Restauration impossible : ${e.message}`);
    }
  });
}

function healthSection() {
  if (!isHealthConnected()) {
    return `<div class="card guide">
      <b>Relier ta montre Garmin (via Intervals.icu)</b>
      <ol>
        <li>Sur <a href="https://intervals.icu/settings" target="_blank" rel="noopener">intervals.icu/settings</a> (compte relié à Garmin Connect), descends tout en bas jusqu'à <b>Developer Settings</b>.</li>
        <li>Clique sur <b>Generate</b> (ou affiche la clé existante) à côté de <b>API Key</b>, puis copie-la.</li>
        <li>Colle-la ci-dessous. L'identifiant d'athlète n'est pas nécessaire.</li>
      </ol>
      <div class="field"><div class="fl-l">Clé API</div><input type="password" id="ivKey" placeholder="clé Intervals.icu" autocomplete="off"></div>
      <button class="btn flame full" data-act="iv-save" style="margin-top:10px">Enregistrer et tester</button>
      <p class="hint" style="margin:12px 0 0">🔒 La clé reste sur ce téléphone, n'est envoyée qu'à intervals.icu et n'est jamais incluse dans les exports. Elle donne accès à tes données Intervals.icu : si besoin, régénère-la sur leur site.</p>
    </div>`;
  }
  const s = getIntervals();
  return `<div class="card">
    <div class="fl-l">✅ Intervals.icu connecté<small id="ivStatus">${isHealthSyncing() ? 'Synchro en cours…' : `Dernière synchro : ${ago(s.lastSync)}`}</small></div>
    ${s.lastError ? `<p class="hint warn">⚠️ ${esc(s.lastError)}</p>` : ''}
    <div class="actions">
      <button class="btn" data-act="iv-sync" ${isHealthSyncing() ? 'disabled' : ''}>↻ Synchroniser</button>
      <button class="btn" data-act="iv-disc">Déconnecter</button>
    </div>
    <button class="btn link full" data-act="iv-reset">Tout re-télécharger depuis zéro</button>
  </div>`;
}

function stravaGuide() {
  const s = getStrava();
  const appUrl = location.origin + location.pathname;
  const host = location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1';
  return `<div class="card guide">
    <b>Créer ton app Strava (gratuit, 2 min)</b>
    <ol>
      <li>Ouvre <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener">strava.com/settings/api</a>, connecté à ton compte Strava.</li>
      <li>Remplis le formulaire :
        <ul>
          <li><b>Application Name</b> : Mon entraînement</li>
          <li><b>Category</b> : Training</li>
          <li><b>Website</b> : <code>${esc(appUrl)}</code></li>
          <li><b>Authorization Callback Domain</b> : <code>${esc(local ? 'ton-pseudo.github.io' : host)}</code> — juste ça, sans https:// ni /</li>
        </ul>
      </li>
      <li>Accepte les conditions et valide. Strava demande ensuite une icône : mets n'importe quelle image.</li>
      <li>Sur la page de ton app, copie le <b>Client ID</b> et le <b>Client Secret</b> (bouton « show ») ci-dessous.</li>
    </ol>
    <div class="field"><div class="fl-l">Client ID</div><input type="text" inputmode="numeric" id="stId" value="${esc(s.clientId || '')}" placeholder="123456" autocomplete="off"></div>
    <div class="field"><div class="fl-l">Client Secret</div><input type="password" id="stSecret" value="${esc(s.clientSecret || '')}" placeholder="40 caractères" autocomplete="off"></div>
    <button class="btn flame full" data-act="st-save" style="margin-top:10px">Enregistrer et se connecter</button>
    ${isConfigured() ? '<button class="btn link full" data-act="st-cancel">Annuler</button>' : ''}
    <p class="hint" style="margin:12px 0 0">🔒 Le Client Secret reste sur ce téléphone : il n'est envoyé qu'à Strava et n'est jamais inclus dans les exports. Compromis acceptable pour une appli perso ; si ton téléphone est compromis, régénère-le sur la page de ton app Strava.${local ? ' En test sur le PC, « localhost » est toujours accepté par Strava.' : ''}</p>
  </div>`;
}

function stravaSection() {
  if (editing || !isConfigured()) return stravaGuide();
  const s = getStrava();
  if (!isConnected()) {
    return `<div class="card">
      <div class="fl-l">Identifiants enregistrés<small>Il reste à autoriser l'appli à lire tes activités.</small></div>
      <button class="btn flame full" data-act="st-connect" style="margin-top:12px">Se connecter à Strava</button>
      <button class="btn link full" data-act="st-edit">Modifier les identifiants</button>
    </div>`;
  }
  const who = s.athlete ? `${s.athlete.firstname || ''} ${s.athlete.lastname || ''}`.trim() : 'ton compte';
  const partial = s.scope && !s.scope.includes('activity:read_all');
  const r = s.lastReport;
  return `<div class="card">
    <div class="fl-l">✅ Connecté à ${esc(who)}<small id="stStatus">${isSyncing() ? 'Synchro en cours…' : `Dernière synchro : ${ago(s.lastSync)}`}</small></div>
    ${partial ? '<p class="hint warn">⚠️ Accès partiel : coche « Voir les données de tes activités privées » lors de la connexion, sinon certaines sorties manqueront.</p>' : ''}
    ${r && r.error ? `<p class="hint warn">⚠️ ${esc(r.error)}</p>` : ''}
    <div class="actions">
      <button class="btn" data-act="st-sync" ${isSyncing() ? 'disabled' : ''}>↻ Synchroniser</button>
      <button class="btn" data-act="st-disc">Déconnecter</button>
    </div>
    <button class="btn link full" data-act="st-reset">Tout re-télécharger depuis zéro</button>
  </div>`;
}

export function render(el) {
  const today = todayKey();
  const pullStart = getMeta('pullStart', today);
  const ph = phaseInfo(pullStart, today);
  const sunday = getMeta('sundayDefault', 'solo');
  const sound = getMeta('sound', true);

  el.innerHTML = `
    <div class="wk-head">
      <a class="icon-btn" href="#/" aria-label="Retour">‹</a>
      <div class="wk-title"><b>Réglages</b></div>
      <span style="width:42px"></span>
    </div>

    <h2 class="section-title">Programme</h2>
    <div class="card">
      <div class="field" style="flex-wrap:wrap">
        <div class="fl-l">Météo<small>${getWeatherLoc() ? `📍 ${esc(getWeatherLoc().name)}${getWeatherLoc().region ? `, ${esc(getWeatherLoc().region)}` : ''}` : 'Choisis ta ville (ou ta position) pour la météo de l’accueil'}</small></div>
        <div style="display:flex;gap:6px;width:100%">
          <input type="text" id="wxCity" placeholder="Ville" autocomplete="off" style="max-width:none;flex:1">
          <button class="btn small" data-act="wx-search">Chercher</button>
          <button class="btn small" data-act="wx-gps" aria-label="Utiliser ma position">📍</button>
        </div>
        <div id="wxResults" style="width:100%"></div>
      </div>
      <div class="field">
        <div class="fl-l">Heure de lever en semaine<small>Sert à calculer l'heure de coucher conseillée (soirs du dimanche au jeudi)</small></div>
        <input type="time" id="wakeTime" value="${getMeta('wakeTime', '06:45')}">
      </div>
      <div class="field">
        <div class="fl-l">Début de ta série pompes + tractions<small>Si ta série a commencé avant l'appli : les jours jusqu'à hier seront comptés comme faits</small></div>
        <div style="display:flex;gap:6px;align-items:center">
          <input type="date" id="streakStart" value="${getMeta('streakStart', '')}" max="${today}">
          <button class="btn small" data-act="streak-fill">OK</button>
        </div>
      </div>
      <div class="field">
        <div class="fl-l">Début de la progression tractions<small>Aujourd'hui : phase ${ph.n} (${ph.title}), semaine ${ph.week}</small></div>
        <input type="date" id="pullStart" value="${pullStart}" max="${today}">
      </div>
      <div class="field">
        <div class="fl-l">Sortie du dimanche par défaut<small>Pour les prochaines semaines générées</small></div>
        <div class="seg run" style="margin:0;min-width:170px">
          <button data-act="sunday" data-v="solo" class="${sunday === 'solo' ? 'on' : ''}">Solo</button>
          <button data-act="sunday" data-v="groupe" class="${sunday === 'groupe' ? 'on' : ''}">Groupe</button>
        </div>
      </div>
      <div class="field">
        <div class="fl-l">Bips du renfo guidé<small>La vibration reste active</small></div>
        <div class="seg renfo" style="margin:0;min-width:140px">
          <button data-act="sound" data-v="1" class="${sound ? 'on' : ''}">Oui</button>
          <button data-act="sound" data-v="0" class="${!sound ? 'on' : ''}">Non</button>
        </div>
      </div>
      <div class="field">
        <div class="fl-l">Accueil<small>Simplifié : la séance du jour et le feu en grand, le reste replié (on peut défiler)</small></div>
        <div class="seg run" style="margin:0;min-width:170px">
          <button data-act="home-simple" data-v="0" class="${!getMeta('homeSimple', false) ? 'on' : ''}">Complet</button>
          <button data-act="home-simple" data-v="1" class="${getMeta('homeSimple', false) ? 'on' : ''}">Simplifié</button>
        </div>
      </div>
      <div class="field">
        <div class="fl-l">Annonces vocales du renfo<small>« Pompes, série 2 sur 3 », « Repos, 60 secondes »… (si le son est activé)</small></div>
        <div class="seg renfo" style="margin:0;min-width:140px">
          <button data-act="voice" data-v="1" class="${getMeta('voice', true) ? 'on' : ''}">Oui</button>
          <button data-act="voice" data-v="0" class="${!getMeta('voice', true) ? 'on' : ''}">Non</button>
        </div>
      </div>
    </div>

    <h2 class="section-title">Plan &amp; semaine type</h2>
    ${planSection()}

    <h2 class="section-title">Serveur (notifications &amp; coach)</h2>
    ${serverSection()}

    <h2 class="section-title">Strava</h2>
    ${stravaSection()}

    <h2 class="section-title">Forme (Garmin)</h2>
    ${healthSection()}

    <h2 class="section-title">Sauvegarde</h2>
    ${backupSection()}
    <p class="hint" style="text-align:center;margin-top:16px">Mon entraînement · ${APP_VERSION}</p>
  `;

  // ----- Météo : ville ou position -----
  let wxFound = [];
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !b.dataset.act.startsWith('wx-')) return;
    const box = el.querySelector('#wxResults');
    try {
      if (b.dataset.act === 'wx-search') {
        const q = el.querySelector('#wxCity').value.trim();
        if (q.length < 2) return toast('Tape au moins 2 lettres.');
        wxFound = await searchCity(q);
        box.innerHTML = wxFound.length
          ? wxFound.map((c, n) => `<button class="opt" data-act="wx-pick" data-n="${n}"><span class="oi">📍</span>${esc(c.name)}<small class="muted" style="margin-left:6px">${esc(c.region)}</small></button>`).join('')
          : '<p class="hint">Aucune ville trouvée.</p>';
      }
      if (b.dataset.act === 'wx-pick') {
        await setWeatherLoc(wxFound[Number(b.dataset.n)]);
        toast('Météo configurée ✓');
        refresh();
      }
      if (b.dataset.act === 'wx-gps') {
        const loc = await useGps();
        await setWeatherLoc(loc);
        toast('Météo configurée sur ta position ✓');
        refresh();
      }
    } catch (err) {
      toast(err.message);
    }
  });

  // ----- Plan & semaine type -----
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.wd) { setWeekDay(Number(t.dataset.wd), { [t.dataset.k]: t.value || null }); return toast('Semaine type modifiée · « Appliquer » pour les semaines à venir'); }
    if (t.id === 'qDay') { setMeta('qualityDay', Number(t.value)); return toast('Jour de qualité modifié · « Appliquer » pour les semaines à venir'); }
    if (t.id === 'baseMin' || t.id === 'baseMax') {
      const min = Number(el.querySelector('#baseMin').value);
      const max = Number(el.querySelector('#baseMax').value);
      if (!(min > 0 && max >= min)) return toast('Volume invalide (ex. 30 à 40).');
      setMeta('baseKm', { min, max });
      return toast(`Volume de référence : ${min}-${max} km`);
    }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'plan-open') openPlan();
    if (b.dataset.act === 'plan-apply') {
      const n = resetFutureWeeks();
      syncCoach({ force: true });
      toast(n ? `${n} semaine${n > 1 ? 's' : ''} à venir recalculée${n > 1 ? 's' : ''} ✓` : 'C’est noté : les prochaines semaines suivront la nouvelle semaine type ✓');
    }
  });

  el.addEventListener('change', (e) => {
    if (e.target.id !== 'renfoTime' || !e.target.value) return;
    setMeta('renfoTime', e.target.value);
    syncCoach({ force: true });
    toast(`Rappel du renfo à ${e.target.value} ✓`);
  });

  el.querySelector('#wakeTime').addEventListener('change', (e) => {
    if (!e.target.value) return;
    setMeta('wakeTime', e.target.value);
    toast(`Lever en semaine : ${e.target.value.replace(':', 'h')}`);
  });

  el.querySelector('#pullStart').addEventListener('change', (e) => {
    if (!e.target.value) return;
    setMeta('pullStart', e.target.value);
    toast('Date de début enregistrée');
    refresh();
  });

  el.addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="streak-fill"]')) return;
    const start = el.querySelector('#streakStart').value;
    if (!start) return toast('Choisis la date de début de ta série.');
    setMeta('streakStart', start);
    const n = fillStreakFrom(start, today);
    toast(n ? `Série mise à jour ✓ ${n} jour${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''}` : 'Ces jours étaient déjà comptés ✓');
    refresh();
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'sunday') { setMeta('sundayDefault', b.dataset.v); return refresh(); }
    if (act === 'sound') { setMeta('sound', b.dataset.v === '1'); return refresh(); }
    if (act === 'export') {
      const blob = new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `entrainement-${today}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return;
    }
    if (act === 'import') el.querySelector('#importFile').click();
    if (act === 'bk-now') {
      b.disabled = true;
      const r = await backupNow();
      toast(r.error ? `Sauvegarde impossible : ${r.error}` : 'Sauvegardé sur le serveur ✓');
      return refresh();
    }
    if (act === 'bk-restore') return openRestore();
    if (act === 'home-simple') { setMeta('homeSimple', b.dataset.v === '1'); return refresh(); }
    if (act === 'voice') { setMeta('voice', b.dataset.v === '1'); return refresh(); }

    // ----- Strava -----
    if (act === 'st-save') {
      const clientId = el.querySelector('#stId').value.trim();
      const clientSecret = el.querySelector('#stSecret').value.trim();
      if (!/^\d+$/.test(clientId)) return toast('Le Client ID est un nombre (ex. 123456).');
      if (!isPaired() && clientSecret.length < 20) return toast('Le Client Secret semble incomplet.');
      saveStrava(clientSecret ? { clientId, clientSecret } : { clientId });
      editing = false;
      return startAuth();
    }
    if (act === 'st-connect') return startAuth();
    if (act === 'st-edit') { editing = true; return refresh(); }
    if (act === 'st-cancel') { editing = false; return refresh(); }
    if (act === 'st-sync') return runSync();
    if (act === 'st-disc') {
      if (!confirm('Déconnecter Strava ? Tes séances déjà cochées restent.')) return;
      await disconnect();
      toast('Strava déconnecté');
      return refresh();
    }
    if (act === 'st-reset') {
      if (!confirm('Effacer la copie locale des activités Strava et tout re-télécharger ?')) return;
      await resetSync();
      return runSync();
    }
  });

  // ----- Intervals.icu (forme) -----
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !b.dataset.act.startsWith('iv-')) return;
    const act = b.dataset.act;
    if (act === 'iv-save') {
      const key = el.querySelector('#ivKey').value.trim();
      if (key.length < 10) return toast('La clé API semble incomplète.');
      b.disabled = true;
      b.textContent = 'Test en cours…';
      try {
        await testKey(key);
      } catch (err) {
        b.disabled = false;
        b.textContent = 'Enregistrer et tester';
        return toast(err.message);
      }
      saveIntervals({ apiKey: key, lastSync: 0, lastDate: null, lastError: null });
      toast('Clé valide ✓ Récupération de l’historique…');
      return runHealthSync();
    }
    if (act === 'iv-sync') return runHealthSync();
    if (act === 'iv-disc') {
      if (!confirm('Déconnecter Intervals.icu ? Les données déjà récupérées restent.')) return;
      disconnectHealth();
      return refresh();
    }
    if (act === 'iv-reset') {
      if (!confirm('Effacer les données de forme et tout re-télécharger ?')) return;
      await resetHealth();
      return runHealthSync();
    }
  });

  // ----- Serveur (notifications & coach) -----
  if (isPaired()) {
    serverStatus().then((st) => {
      const box = document.querySelector('#srvStatus');
      if (!box) return;
      const ok = (v) => (v ? '✓' : '✗');
      saveServer({ claudeApi: !!st.claude });
      box.innerHTML = `Strava <b>${ok(st.strava)}</b> · webhook <b>${ok(st.webhook)}</b> · Garmin <b>${ok(st.intervals)}</b> · Claude <b>${ok(st.claude)}</b> · ${st.notifications} appareil${st.notifications > 1 ? 's' : ''}`;
    }).catch((err) => {
      const box = document.querySelector('#srvStatus');
      if (box) box.textContent = `⚠️ ${err.message}`;
    });
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !b.dataset.act.startsWith('srv-')) return;
    const act = b.dataset.act;
    try {
      if (act === 'srv-pair') {
        const url = el.querySelector('#srvUrl').value.trim();
        const code = el.querySelector('#srvCode').value.trim();
        if (!/^https:\/\//.test(url)) return toast('L’adresse doit commencer par https://');
        if (!code) return toast('Saisis le code d’appairage.');
        b.disabled = true;
        await pair(url, code);
        toast('Serveur relié ✓');
        syncCoach({ force: true });
        return refresh();
      }
      if (act === 'srv-push') {
        b.disabled = true;
        await enablePush();
        toast('Notifications activées ✓');
        return refresh();
      }
      if (act === 'srv-test') {
        const r = await testPush();
        return toast(r.sent ? 'Notification envoyée ✓' : `Aucune notification envoyée (${r.reason || 'abonnement absent'})`);
      }
      if (act === 'srv-strava') {
        if (!getStrava().clientId) return toast('Renseigne d’abord le Client ID Strava (section Strava).');
        return startAuth();
      }
      if (act === 'srv-renfo') {
        setMeta('notifyRenfo', b.dataset.v === '1');
        syncCoach({ force: true });
        return refresh();
      }
      if (act === 'srv-bed') {
        setMeta('notifyBedtime', b.dataset.v === '1');
        syncCoach({ force: true });
        return refresh();
      }
      if (act === 'srv-note') {
        setMeta('athleteNote', el.querySelector('#athleteNote').value.trim());
        await syncCoach({ force: true });
        return toast('Profil enregistré et envoyé au coach ✓');
      }
      if (act === 'srv-unpair') {
        if (!confirm('Délier ce téléphone du serveur ? Les notifications s’arrêteront.')) return;
        unpair();
        return refresh();
      }
    } catch (err) {
      b.disabled = false;
      toast(err.message, { ms: 6000 });
    }
  });

  async function runHealthSync() {
    const p = syncHealth();
    refresh();
    const r = await p;
    toast(r.error || `Forme à jour ✓ (${r.count} jours récupérés)`);
    refresh();
  }

  async function runSync() {
    const p = sync({ onProgress: (m) => { const s = document.querySelector('#stStatus'); if (s) s.textContent = m; } });
    refresh();
    const r = await p;
    toast(r.error ? r.error : `Synchro terminée ✓${r.matched ? ` · ${r.matched} sortie${r.matched > 1 ? 's' : ''} cochée${r.matched > 1 ? 's' : ''}` : ''}`);
    refresh();
  }

  el.querySelector('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm('Remplacer toutes les données de l’appli par ce fichier ?')) return;
    try {
      await importData(JSON.parse(await file.text()));
      afterRestore();
    } catch (err) {
      toast(`Import impossible : ${err.message}`);
    }
  });
}
