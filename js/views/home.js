// Accueil : tout l'essentiel du jour sur un seul écran, sans défiler.
import { getMeta, setMeta } from '../db.js';
import { todayKey, mondayOf, weekKeys, addDays, weekday, fmtShort, fmtKm, JOURS } from '../dates.js';
import { ensureWeek, sessionsOn, weekKm, weekBikeEq, getSession, markPlanned, restoreSession, setVariant, easeSession, restoreQuality } from '../planner.js';
import { canBike, bikeEq, fmtMin } from '../bike.js';
import { readiness } from '../readiness.js';
import { SUNDAY_VARIANTS, SLOT_LABEL } from '../data/program.js';
import { weekTarget } from '../plan.js';
import { phaseChip, openPlan } from '../ui/plan-sheet.js';
import { PUSHUPS, phaseInfo, lastWeekBest } from '../data/daily.js';
import { currentStreak, bestStreak, dayValidated, getDaily, updateDaily } from '../streak.js';
import { esc, refresh, haptic, toast, openSheet, sessionIcon, ICON_GEAR, ICON_REST, ICON_FLAME, ICON_COACH } from '../ui/components.js';
import { doneFlow, openActions, openAdd, openFeel, openBike } from '../ui/session-sheet.js';
import { isConnected } from '../strava/auth.js';
import { summaryCard } from './forme.js';
import { unreadInsights } from '../server.js';
import { getWeather, getWeatherLoc, weatherIcon, weatherLabel, windDir } from '../weather.js';
import { setWeek } from './week.js';

function connectCard() {
  if (isConnected() || getMeta('stravaCardDismissed')) return '';
  return `<div class="card connect-card">
    <div class="sess-ico">🔗</div>
    <div class="sess-main"><b>Connecte Strava</b><div class="sess-detail">Coche auto des sorties, vrais km, records et KOM.</div>
      <div class="actions" style="margin-top:8px"><a class="btn small flame" href="#/reglages">Configurer</a><button class="btn small" data-act="dismiss-strava">Plus tard</button></div>
    </div>
  </div>`;
}

// ---------- Séances du jour (lignes compactes) ----------

function sessionRow(s) {
  const isRun = s.kind === 'run';
  const meta = [SLOT_LABEL[s.slot]];
  if (isRun) meta.push(`${s.status === 'done' ? '' : '~'}${fmtKm(s.km)} km`);
  if (s.kind === 'bike') meta.push(fmtMin(s.min), `≈ ${fmtKm(bikeEq(s))} km de course`);
  if (s.status === 'done' && s.stravaId) meta.push('Strava ✓');
  if (s.kind === 'renfo') meta.push(s.detail.split('·').pop().trim());
  if (s.optional && s.status === 'planned') meta.push('facultatif');
  if (s.status === 'cancelled') meta.push('annulée');
  if (s.status === 'done' && s.rpe) meta.push(`${s.rpe}/10${s.pain ? ' 🩹' : ''}`);

  const feelChip = s.status === 'done' && !s.rpe ? '<button class="tr-chip feel" data-act="feel">Ressenti ?</button>' : '';
  const chip = s.variant && s.status === 'planned'
    ? `<button class="tr-chip" data-act="variant" aria-label="Changer solo / groupe">${SUNDAY_VARIANTS[s.variant].label} ⇄</button>`
    : '';

  let right;
  if (s.status === 'cancelled') right = '<button class="tr-btn" data-act="restore" aria-label="Rétablir">↩</button>';
  else {
    right = `${s.kind === 'renfo' && s.status === 'planned' ? `<a class="tr-btn play" href="#/renfo/${s.renfo}" aria-label="Lancer en mode guidé">▶</a>` : ''}
      <button class="tr-check" data-act="toggle" aria-label="${s.status === 'done' ? 'Annuler' : 'Marquer comme faite'}">✓</button>`;
  }

  return `<div class="trow ${s.kind} ${s.status} ${s.optional ? 'optional' : ''}" data-id="${s.id}">
    <span class="tr-ico">${sessionIcon(s.kind)}</span>
    <div class="tr-main" data-act="menu">
      <div class="tr-title">${esc(s.title)}</div>
      <div class="tr-meta">${meta.filter(Boolean).map(esc).join(' · ')}${chip}${feelChip}</div>
      ${(s.quality || s.kind === 'bike') && s.status === 'planned' ? `<div class="tr-q">${esc(s.detail)}</div>` : ''}
    </div>
    ${right}
  </div>`;
}

function todayCard(today, sessions) {
  if (!sessions.length) {
    const sat = weekday(today) === 6;
    return `<div class="card today"><div class="trow rest">
      <span class="tr-ico">${ICON_REST}</span>
      <div class="tr-main"><div class="tr-title">Repos</div><div class="tr-meta">${sat ? 'Rien au programme (famille)' : 'Rien de prévu'}</div></div>
      <button class="tr-btn" data-act="add" aria-label="Ajouter une séance">＋</button>
    </div></div>`;
  }
  return `<div class="card today">${sessions.map(sessionRow).join('')}</div>`;
}

// ---------- Accueil simplifié (v5.3) : l'essentiel en grand, le reste replié ----------

let moreOpen = false;

function simpleBody(today, sessions) {
  const r = readiness(today);
  return `<h2 class="section-title">Aujourd'hui</h2>
    ${todayCard(today, sessions)}
    ${r.level === 'unknown' ? '' : `<button class="card ready-card big ${r.level}" data-act="ready"><b>${r.icon} ${r.label}</b><span>${esc(r.advice)}</span></button>`}
    <h2 class="section-title">Routine du jour</h2>
    ${routineCard(today)}
    <details class="home-more" ${moreOpen ? 'open' : ''}>
      <summary>Forme, semaine et météo</summary>
      <h2 class="section-title">Forme <a class="sec-link" href="#/forme">Détails ›</a></h2>
      ${summaryCard(today)}
      <h2 class="section-title">Cette semaine</h2>
      ${weekCard(today)}
      ${nextWeekCard(today)}
    </details>`;
}

// ---------- Feu du jour ----------

function readyPill(today) {
  const r = readiness(today);
  if (r.level === 'unknown') return '';
  return `<button class="ready-pill ${r.level}" data-act="ready">${r.icon} ${r.label}</button>`;
}

function openReady(today) {
  const r = readiness(today);
  const q = sessionsOn(today).find((s) => s.kind === 'run' && s.status === 'planned' && (s.quality || s.eased));
  const run = sessionsOn(today).find(canBike);
  const html = `<h3>${r.icon} ${r.label}</h3>
    <div class="sub">${esc(r.advice || '')}</div>
    <div class="ready-list">${r.reasons.map((x) => `<div class="rl ${x.level}"><span>${x.icon}</span><span>${esc(x.text)}</span></div>`).join('') || '<p class="muted">Pas assez de données pour l’instant.</p>'}</div>
    ${q && q.quality && r.level !== 'green' ? `<button class="btn primary full" data-a="ease">Remplacer « ${esc(q.title)} » par un footing</button>` : ''}
    ${run && r.level !== 'green' ? '<button class="btn full" data-a="bike" style="margin-top:8px">🚴 Passer la séance à vélo…</button>' : ''}
    ${q && q.eased ? `<button class="btn full" data-a="unease">↩ Remettre « ${esc(q.eased.title)} »</button>` : ''}
    <p class="hint">Basé sur ta VFC, ton sommeil, ta FC de repos (Garmin), ta charge d'entraînement (Strava) et tes ressentis. Un repère, pas un ordre : écoute aussi tes sensations.</p>`;
  openSheet(html, (a, _el, sh) => {
    sh.close();
    if (a === 'bike') return openBike(run);
    if (a === 'ease') { easeSession(q.id); toast('Séance allégée : footing facile aujourd’hui', { action: 'Annuler', onAction: () => { restoreQuality(q.id); refresh(); } }); }
    if (a === 'unease') restoreQuality(q.id);
    refresh();
  });
}

// ---------- Routine : anneau des 7 derniers jours + pompes + tractions ----------

function ring(today, count) {
  const R = 40;
  const C = 2 * Math.PI * R;
  const seg = C / 7;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const arcs = days.map((k, i) => {
    const cls = dayValidated(k) ? 'on' : k === today ? 'pending' : 'off';
    return `<circle class="rg ${cls}" cx="48" cy="48" r="${R}" stroke-dasharray="${(seg - 5).toFixed(2)} ${(C - seg + 5).toFixed(2)}" stroke-dashoffset="${(-i * seg).toFixed(2)}"/>`;
  }).join('');
  return `<div class="rt-ring">
    <svg viewBox="0 0 96 96" aria-hidden="true">${arcs}</svg>
    <div class="rt-num"><b>${count}</b><small>${count > 1 ? 'jours' : 'jour'}</small></div>
  </div>`;
}

function routineCard(today) {
  const d = getDaily(today);
  const { count, todayOk } = currentStreak(today);
  const best = Math.max(bestStreak(), count);
  const ph = phaseInfo(getMeta('pullStart', today), today);
  const lw = lastWeekBest(today);
  const pulls = d.pullups || 0;
  // Pompes cumulées sur la série en cours (+ celles du jour si pas encore validé).
  const pushTotal = (count + (d.pushups && !todayOk ? 1 : 0)) * PUSHUPS;

  let msg;
  if (todayOk) msg = count >= best && count > 1 ? '🏆 Record' : '✓ Journée validée';
  else if (count > 0) msg = `Valide pour passer à ${count + 1}`;
  else msg = 'Lance la chaîne';

  return `<article class="card rt ${todayOk ? 'ok' : ''}">
    <div class="rt-left">
      ${ring(today, count)}
      <div class="rt-best">${todayOk ? `<span class="ok">${msg}</span>` : `Record ${best} j`}</div>
    </div>
    <div class="rt-right">
      <button class="rt-push ${d.pushups ? 'on' : ''}" data-act="pushups" aria-pressed="${!!d.pushups}">
        <span class="rt-box">${d.pushups ? '✓' : ''}</span>
        <span class="rt-txt"><b>${PUSHUPS} pompes</b>${pushTotal ? `<small><span class="rt-sum">${pushTotal.toLocaleString('fr-FR')} cumulées</span></small>` : ''}</span>
      </button>
      <div class="rt-pull ${pulls > 0 ? 'on' : ''}">
        <span class="rt-txt"><b>Tractions</b><small>Ph. ${ph.n} · ${lw ? `vise ${lw + 1}` : esc(ph.target)}</small></span>
        <div class="stepper sm">
          <button data-act="pull-" aria-label="Moins une traction">−</button>
          <span class="val">${pulls}</span>
          <button data-act="pull+" aria-label="Plus une traction">+</button>
        </div>
      </div>
    </div>
  </article>`;
}

// ---------- Semaine ----------

// ---------- Météo ----------

/** Météo du midi (12h-14h) sur les cartes semaine ; grisée au-delà de J+5, peu fiable. */
function wxCell(k) {
  const w = getWeather().days[k];
  if (!w) return '<span class="wx empty"></span>';
  const m = w.mid || { code: w.code, temp: w.tmax, wind: w.wind, gust: w.gust };
  const far = k > addDays(todayKey(), 5);
  const windy = m.wind >= 30 || m.gust >= 50;
  return `<button class="wx ${far ? 'far' : ''}" data-act="wx" data-day="${k}" aria-label="Météo du ${fmtShort(k)} à midi">
    <span class="wx-i">${weatherIcon(m.code)}</span>
    <span class="wx-t">${far ? '~' : ''}${Math.round(m.temp)}°</span>
    <span class="wx-w ${windy ? 'hi' : ''}"><i>💨</i>${Math.round(m.wind)}</span>
  </button>`;
}

const wxSetup = () => '<a class="wx-setup" href="#/reglages">🌦️ Ajoute ta ville pour la météo ›</a>';

function openWeather(day) {
  const days = getWeather().days;
  const today = todayKey();
  const from = day && day < today ? day : today;
  const keys = Array.from({ length: 16 }, (_, i) => addDays(from, i)).filter((k) => days[k]);
  const loc = getWeatherLoc();
  const html = `<h3>Météo${loc ? ` · ${esc(loc.name)}` : ''}</h3>
    <div class="sub">Open-Meteo, mise à jour toutes les 3 h. Météo-France jusqu'à J+3. Au-delà de J+5 (~), simple tendance.</div>
    ${keys.map((k) => {
      const w = days[k];
      const m = w.mid;
      const far = k > addDays(today, 5);
      return `<div class="wxd ${k === day ? 'on' : ''} ${far ? 'far' : ''}">
        <span class="wxd-d">${fmtShort(k)}</span>
        <span class="wxd-i">${weatherIcon(w.code)}</span>
        <span class="wxd-m"><b>${Math.round(w.tmin)}° / ${Math.round(w.tmax)}°</b><small>${weatherLabel(w.code)}${w.rainProb != null ? ` · pluie ${w.rainProb} %` : ''}${w.rain ? ` (${String(Math.round(w.rain * 10) / 10).replace('.', ',')} mm)` : ''}</small></span>
        <span class="wxd-w ${w.wind >= 30 || w.gust >= 50 ? 'hi' : ''}">${Math.round(w.wind)} km/h<small>${windDir(w.dir)} · raf. ${Math.round(w.gust)}</small></span>
        ${m ? `<span class="wxd-mid">À midi : ${weatherIcon(m.code)} ${weatherLabel(m.code).toLowerCase()}, ${Math.round(m.temp)}°${m.rainProb != null ? `, pluie ${m.rainProb} %` : ''}, vent ${Math.round(m.wind)} km/h (raf. ${Math.round(m.gust)})${m.src === 'mf' ? ' · Météo-France' : ''}</span>` : ''}
      </div>`;
    }).join('')}`;
  openSheet(html, () => {});
}

// ---------- Semaine en cours (barres + météo) ----------

function weekCard(today) {
  const mon = mondayOf(today);
  const keys = weekKeys(mon);
  const km = weekKm(mon);
  const bike = weekBikeEq(mon);
  const days = keys.map((k) => {
    const ss = sessionsOn(k).filter((s) => s.status !== 'cancelled');
    return {
      k,
      km: ss.filter((s) => s.kind === 'run' && s.status === 'done').reduce((t, s) => t + (Number(s.km) || 0), 0),
      bike: ss.filter((s) => s.status === 'done').reduce((t, s) => t + bikeEq(s), 0),
      renfo: ss.some((s) => s.kind === 'renfo' && s.status === 'done'),
      routine: dayValidated(k),
    };
  });
  const max = Math.max(16, ...days.map((d) => d.km + d.bike));
  const KM_TARGET = weekTarget(mon);
  const pct = Math.min(100, (km / KM_TARGET.max) * 100);
  const bikePct = Math.min(100 - pct, (bike / KM_TARGET.max) * 100);
  const markPct = (KM_TARGET.min / KM_TARGET.max) * 100;
  const reached = km + bike >= KM_TARGET.min;
  const hasWx = !!getWeatherLoc();

  return `<div class="card wk wk2">
    <a class="wk2-link" href="#/semaine">
      <div class="wk2-top">
        <div class="wk2-total"><b>${fmtKm(km)}</b><span>km course${bike ? ` <em class="bk">+ ${fmtKm(bike)} à vélo</em>` : ''}</span></div>
        <div class="wk2-goal">
          <span class="wk2-gl">${phaseChip(mon, today)}${reached ? '✓ objectif atteint' : `objectif ${KM_TARGET.min}-${KM_TARGET.max} km`}</span>
          <div class="wk2-prog ${reached ? 'ok' : ''}"><i style="width:${pct}%"></i>${bike ? `<i class="bk" style="width:${bikePct}%"></i>` : ''}<b style="left:${markPct}%"></b></div>
        </div>
      </div>
      <div class="wk2-bars">${days.map((d, i) => `
        <div class="wb ${d.k === today ? 'today' : ''} ${d.k > today ? 'future' : ''}">
          <span class="wb-km">${d.km ? fmtKm(d.km) : ''}</span>
          <div class="wb-track">
            ${d.bike ? `<i class="wb-fill bk" style="height:${Math.max(8, ((d.km + d.bike) / max) * 100).toFixed(0)}%"></i>` : ''}
            ${d.km ? `<i class="wb-fill" style="height:${Math.max(8, (d.km / max) * 100).toFixed(0)}%"></i>` : ''}
          </div>
          <span class="wb-d">${JOURS[i].slice(0, 1)}</span>
          <span class="wb-dots"><i class="${d.renfo ? 'renfo' : ''}"></i><i class="${d.routine ? 'flame' : ''}"></i></span>
        </div>`).join('')}
      </div>
    </a>
    <div class="wk-codes">${keys.map((k) => {
      const ss = sessionsOn(k).filter((s) => s.status !== 'cancelled');
      const codes = ss.map((s) => {
        const c = sessionCode(s);
        const state = s.status === 'done' ? 'done' : k < today ? 'missed' : s.optional ? 'opt' : '';
        return `<i class="sc ${c.cls} ${state}">${s.status === 'done' ? '✓' : ''}${c.c}</i>`;
      });
      return `<button class="wn-tap wn-s" data-act="nw-day" data-day="${k}" aria-label="Séances du ${fmtShort(k)}">${codes.length ? codes.join('') : '<i class="sc rest">—</i>'}</button>`;
    }).join('')}</div>
    ${hasWx ? `<div class="wx-row">${keys.map(wxCell).join('')}</div>` : wxSetup()}
  </div>`;
}

// ---------- Semaine prochaine (codes de séance + météo) ----------

/** Code court d'une séance : SL, SG, EF, LD, EFc… ou la lettre du renfo. */
function sessionCode(s) {
  if (s.kind === 'renfo') return { c: s.renfo || 'R', cls: 'renfo' };
  if (s.kind === 'bike') return { c: 'VÉ', cls: 'bike' };
  if (s.quality) return { c: s.code || 'Q', cls: 'run q' };
  if (s.variant === 'solo') return { c: 'SL', cls: 'run main' };
  if (s.variant === 'groupe') return { c: 'SG', cls: 'run main' };
  const t = (s.title || '').toLowerCase();
  if (t.includes('ligne')) return { c: 'LD', cls: 'run' };
  if (t.includes('court')) return { c: 'EFc', cls: 'run' };
  if (t.includes('fraction') || t.includes('vma')) return { c: 'VMA', cls: 'run' };
  if (t.includes('seuil')) return { c: 'SE', cls: 'run' };
  return { c: 'EF', cls: 'run' };
}

/** Jour d'une carte semaine : ouvre la séance (ou propose le choix / l'ajout). */
function openDay(k) {
  const ss = sessionsOn(k).filter((s) => s.status !== 'cancelled');
  if (ss.length === 1) return openActions(ss[0]);
  if (!ss.length) return openAdd(k);
  const html = `<h3>${fmtShort(k)}</h3>
    <div class="sub">Choisis la séance</div>
    ${ss.map((s) => `<button class="opt" data-a="pick" data-id="${s.id}"><span class="oi ${s.kind}">${sessionIcon(s.kind)}</span><span>${esc(s.title)}<small class="muted" style="display:block;font-weight:400;font-size:13px">${esc(s.detail)}</small></span></button>`).join('')}
    <button class="opt" data-a="add"><span class="oi">＋</span>Ajouter une séance</button>`;
  openSheet(html, (a, el, sh) => {
    sh.close();
    if (a === 'pick') openActions(getSession(el.dataset.id));
    if (a === 'add') openAdd(k);
  });
}

// Légende : seulement les codes présents cette semaine-là, en pastilles comme dans la grille.
const CODE_TXT = {
  SL: 'sortie longue', SG: 'groupe', EF: 'footing', EFc: 'footing court', LD: 'lignes droites',
  SE: 'seuil', VMA: 'vitesse', AS: 'allure course', 'CÔ': 'côtes', 'VÉ': 'vélo', FK: 'fartlek', '🏁': 'course',
};

function legend(keys) {
  const seen = new Map();
  let renfo = false;
  keys.forEach((k) => sessionsOn(k).filter((s) => s.status !== 'cancelled').forEach((s) => {
    const c = sessionCode(s);
    if (s.kind === 'renfo') renfo = true;
    else if (!seen.has(c.c)) seen.set(c.c, c);
  }));
  const items = [...seen.values()].map((c) => `<span><i class="sc ${c.cls}">${c.c}</i>${CODE_TXT[c.c] || 'qualité'}</span>`);
  if (renfo) items.push('<span><i class="sc renfo">A–E</i>renfo</span>');
  return items.length ? `<div class="wn-legend">${items.join('')}</div>` : '';
}

function nextWeekCard(today) {
  const mon = addDays(mondayOf(today), 7);
  ensureWeek(mon);
  const keys = weekKeys(mon);
  const hasWx = !!getWeatherLoc();
  return `<div class="card wk-next">
    <div class="wn-head"><span>Semaine prochaine</span><button class="btn link" data-act="next-week">Voir ›</button></div>
    <div class="wn-grid">${keys.map((k, i) => {
      const ss = sessionsOn(k).filter((s) => s.status !== 'cancelled');
      const codes = ss.map((s) => ({ ...sessionCode(s), opt: s.optional }));
      return `<div class="wn">
        <button class="wn-tap" data-act="nw-day" data-day="${k}" aria-label="Séances du ${fmtShort(k)}">
        <span class="wn-d">${JOURS[i].slice(0, 1)} <small>${Number(k.slice(8))}</small></span>
        <span class="wn-s">${codes.length ? codes.map((c) => `<i class="sc ${c.cls} ${c.opt ? 'opt' : ''}">${c.c}</i>`).join('') : '<i class="sc rest">—</i>'}</span>
        </button>
        ${hasWx ? wxCell(k) : ''}
      </div>`;
    }).join('')}</div>
    ${legend(keys)}
  </div>`;
}

export function render(el) {
  const today = todayKey();
  ensureWeek(mondayOf(today));
  const sessions = sessionsOn(today);
  const { count } = currentStreak(today);

  const simple = getMeta('homeSimple', false);
  el.innerHTML = `<div class="home ${simple ? 'simple' : ''}">
    <header class="topbar">
      <div>
        <h1 class="brand">Coach Claudia</h1>
        <div class="date">${fmtShort(today)}</div>
      </div>
      <div class="top-right">
        <a class="streak-pill" href="#/defi" aria-label="Série de ${count} j, voir le Défi">${ICON_FLAME}${count}</a>
        <a class="icon-btn coach-btn" href="#/coach" aria-label="Analyses du coach">${ICON_COACH}${unreadInsights() ? '<i class="dot"></i>' : ''}</a>
        <a class="icon-btn" href="#/reglages" aria-label="Réglages">${ICON_GEAR}</a>
      </div>
    </header>
    ${connectCard()}
    ${simple ? simpleBody(today, sessions) : `
    <h2 class="section-title">Aujourd'hui ${readyPill(today)}</h2>
    ${todayCard(today, sessions)}
    <h2 class="section-title">Forme <a class="sec-link" href="#/forme">Détails ›</a></h2>
    ${summaryCard(today)}
    <h2 class="section-title sec-routine">Routine du jour</h2>
    ${routineCard(today)}
    <h2 class="section-title sec-tall">Cette semaine</h2>
    ${weekCard(today)}
    ${nextWeekCard(today)}`}
  </div>`;

  if (simple) {
    const det = el.querySelector('.home-more');
    if (det) det.addEventListener('toggle', () => { moreOpen = det.open; });
  }

  // Filet de sécurité : si l'accueil dépasse l'écran, on resserre d'un ou deux crans.
  const fit = () => {
    if (simple) return; // accueil simplifié : on peut défiler, pas de resserrage
    const home = el.querySelector('.home');
    const tab = document.querySelector('.tabbar');
    if (!home || !tab) return;
    home.classList.remove('fit1', 'fit2', 'fit3', 'fit4', 'fit5', 'fit6');
    const over = () => home.lastElementChild.getBoundingClientRect().bottom - tab.getBoundingClientRect().top + 8;
    if (over() > 0) home.classList.add('fit1');
    if (over() > 0) home.classList.add('fit2');
    if (over() > 0) home.classList.add('fit3');
    if (over() > 0) home.classList.add('fit4');
    if (over() > 0) home.classList.add('fit5');
    if (over() > 0) home.classList.add('fit6');
    // Même tassé au maximum ça déborde : autant défiler un peu et rester lisible (v6).
    if (over() > 0) home.classList.remove('fit1', 'fit2', 'fit3', 'fit4', 'fit5', 'fit6');
  };
  requestAnimationFrame(fit);
  setTimeout(fit, 60);
  window.addEventListener('resize', fit);

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const row = btn.closest('[data-id]');
    const s = row && getSession(row.dataset.id);

    switch (act) {
      case 'menu': return s && openActions(s);
      case 'toggle':
        if (s.status === 'done') { markPlanned(s.id); haptic(10); return refresh(); }
        return doneFlow(s);
      case 'restore': restoreSession(s.id); return refresh();
      case 'variant': setVariant(s.id, s.variant === 'solo' ? 'groupe' : 'solo'); haptic(10); return refresh();
      case 'add': return openAdd(today);
      case 'plan': e.preventDefault(); return openPlan();
      case 'ready': return openReady(today);
      case 'feel': return s && openFeel(s);
      case 'wx': return openWeather(btn.dataset.day);
      case 'nw-day': return openDay(btn.dataset.day);
      case 'next-week': setWeek(addDays(mondayOf(today), 7)); location.hash = '#/semaine'; return;
      case 'dismiss-strava': setMeta('stravaCardDismissed', true); return refresh();
      case 'pushups': {
        const before = currentStreak(today).todayOk;
        const d = updateDaily(today, { pushups: !getDaily(today).pushups });
        haptic(d.pushups ? 25 : 10);
        celebrate(before);
        return refresh();
      }
      case 'pull+':
      case 'pull-': {
        const before = currentStreak(today).todayOk;
        const cur = getDaily(today).pullups || 0;
        updateDaily(today, { pullups: Math.max(0, cur + (act === 'pull+' ? 1 : -1)) });
        haptic(10);
        celebrate(before);
        return refresh();
      }
    }
  });

  function celebrate(wasOk) {
    const { count: n, todayOk } = currentStreak(today);
    if (!wasOk && todayOk) {
      haptic([30, 60, 30]);
      toast(`🔥 ${n} ${n > 1 ? 'jours' : 'jour'} d'affilée ! La chaîne tient.`);
    }
  }

  return () => window.removeEventListener('resize', fit);
}
