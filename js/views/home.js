// Accueil : l'info du jour lisible en 2 secondes.
import { getMeta } from '../db.js';
import { todayKey, mondayOf, weekKeys, addDays, weekday, fmtShort, fmtKm, fmtDuration, JOURS } from '../dates.js';
import { ensureWeek, sessionsOn, weekKm, getSession, markPlanned, restoreSession, setVariant } from '../planner.js';
import { SUNDAY_VARIANTS, SLOT_LABEL, KM_TARGET } from '../data/program.js';
import { PUSHUPS, phaseInfo, lastWeekBest } from '../data/daily.js';
import { currentStreak, bestStreak, dayValidated, getDaily, updateDaily } from '../streak.js';
import { esc, refresh, haptic, toast, ICON_GEAR } from '../ui/components.js';
import { doneFlow, openMove, openKm, openAdd } from '../ui/session-sheet.js';
import { getMeta as meta, setMeta } from '../db.js';
import { isConnected, getStrava } from '../strava/auth.js';
import { isSyncing } from '../strava/sync.js';
import { targetSegments, fmtGap } from '../strava/stats.js';
import { ago } from './perfs.js';

function segmentHints() {
  const segs = targetSegments(2);
  if (!segs.length) return '';
  return `<a class="seg-hint" href="#/perfs">🎯 À aller chercher : ${segs.map((s) =>
    `<b>${esc(s.name)}</b> (${s.diff > 0 ? `+${fmtGap(s.diff)} du KOM` : 'KOM'})`).join(', ')}</a>`;
}

function connectCard() {
  if (isConnected() || meta('stravaCardDismissed')) return '';
  return `<div class="card connect-card">
    <div class="sess-ico">🔗</div>
    <div class="sess-main"><b>Connecte Strava</b><div class="sess-detail">Coche auto des sorties, vrais km, records et KOM.</div>
      <div class="actions" style="margin-top:8px"><a class="btn small flame" href="#/reglages">Configurer</a><button class="btn small" data-act="dismiss-strava">Plus tard</button></div>
    </div>
  </div>`;
}

function sessionCard(s) {
  const isRun = s.kind === 'run';
  const tags = [`<span class="tag c">${SLOT_LABEL[s.slot] || ''}</span>`];
  if (isRun) tags.push(`<span class="tag">${s.status === 'done' ? '' : '~'}${fmtKm(s.km)} km</span>`);
  if (s.optional && s.status === 'planned') tags.push('<span class="tag">facultatif</span>');
  if (s.stravaId) tags.push('<span class="tag ok">Strava ✓</span>');
  const hints = isRun && s.status === 'planned' ? segmentHints() : '';
  const detail = s.stravaName && s.stravaName !== s.title ? `${s.detail} · « ${s.stravaName} »` : s.detail;

  const variant = s.variant && s.status !== 'cancelled'
    ? `<div class="seg">${Object.entries(SUNDAY_VARIANTS).map(([k, v]) =>
        `<button data-act="variant" data-v="${k}" class="${s.variant === k ? 'on' : ''}">${v.label}</button>`).join('')}</div>`
    : '';

  let actions;
  if (s.status === 'planned') {
    actions = `<div class="actions">
      <button class="btn" data-act="move">Décaler</button>
      ${s.kind === 'renfo' ? `<a class="btn accent" href="#/renfo/${s.renfo}">▶ Guidé</a>` : ''}
      <button class="btn primary" data-act="done">✓ Fait</button>
    </div>`;
  } else if (s.status === 'done') {
    actions = `<div class="done-line">
      <span class="ok">✓ Fait${isRun ? ` · ${fmtKm(s.km)} km` : ''}</span>
      <span>${isRun ? '<button class="btn link" data-act="km">Modifier km</button>' : ''}<button class="btn link" data-act="undo">Annuler</button></span>
    </div>`;
  } else {
    actions = `<div class="done-line"><span class="muted">Séance annulée</span><button class="btn small" data-act="restore">Rétablir</button></div>`;
  }

  return `<article class="card sess ${s.kind} ${s.status}" data-id="${s.id}">
    <div class="sess-head">
      <div class="sess-ico">${isRun ? '🏃' : '💪'}</div>
      <div class="sess-main">
        <div class="sess-title">${esc(s.title)}</div>
        <div class="sess-detail">${esc(detail)}</div>
        <div class="sess-meta">${tags.join('')}</div>
      </div>
    </div>
    ${hints}
    ${variant}
    ${actions}
  </article>`;
}

function restCard(today) {
  const sat = weekday(today) === 6;
  return `<div class="card rest-card">
    <div class="sess-ico">😌</div>
    <div class="sess-main"><div class="sess-title">Repos</div><div class="sess-detail">${sat ? 'Rien au programme (famille).' : 'Rien de prévu aujourd’hui.'}</div></div>
    <button class="btn small" data-act="add">＋ Ajouter</button>
  </div>`;
}

function routineCard(today) {
  const d = getDaily(today);
  const { count, todayOk } = currentStreak(today);
  const best = Math.max(bestStreak(), count);
  const ph = phaseInfo(getMeta('pullStart', today), today);
  const lw = lastWeekBest(today);

  let msg;
  if (todayOk) msg = count === best && count > 1 ? 'Record égalé ou battu 🏆' : 'Chaîne validée aujourd’hui ✓';
  else if (count > 0) msg = `Valide aujourd'hui → ${count + 1} jours`;
  else msg = 'Lance la chaîne aujourd’hui';

  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const missing = [!d.pushups && `${PUSHUPS} pompes`, !(d.pullups > 0) && 'tractions'].filter(Boolean);

  return `<article class="card routine">
    <div class="streak-hero">
      <div class="streak-num"><span class="fl">🔥</span>${count}</div>
      <div class="streak-txt"><b>${count > 1 ? 'jours d’affilée' : 'jour d’affilée'}</b><small>${msg}<br>Record : ${best} j · Ne casse pas la chaîne</small></div>
    </div>
    <div class="chain">${days.map((k) => `<span class="${dayValidated(k) ? 'on' : ''} ${k === today ? 'today' : ''}"></span>`).join('')}</div>
    <div class="chain-labels">${days.map((k) => `<span>${JOURS[weekday(k) - 1].slice(0, 1)}</span>`).join('')}</div>

    <div class="routine-row">
      <button class="check ${d.pushups ? 'on' : ''}" data-act="pushups" aria-pressed="${d.pushups}">
        <span class="box">${d.pushups ? '✓' : ''}</span>
        <span>${PUSHUPS} pompes<small>Sous-maximal, pas à l'échec</small></span>
      </button>
    </div>
    <div class="routine-row">
      <div class="pull-txt">
        <b>Tractions</b>
        <small>Phase ${ph.n} · sem. ${ph.week} — ${esc(ph.target)}</small>
        ${lw ? `<small>Meilleur sem. dernière : ${lw} → vise ${lw + 1}</small>` : ''}
      </div>
      <div class="stepper">
        <button data-act="pull-" aria-label="Moins une traction">−</button>
        <span class="val">${d.pullups || 0}</span>
        <button data-act="pull+" aria-label="Plus une traction">+</button>
      </div>
    </div>
    <div class="routine-status ${todayOk ? 'ok' : ''}">${todayOk ? '✓ Journée validée — la série continue' : `Il reste : ${missing.join(' + ')}`}</div>
  </article>`;
}

function dayStatus(k, today) {
  const ss = sessionsOn(k).filter((s) => s.status !== 'cancelled');
  if (ss.some((s) => s.kind === 'run' && s.status === 'done')) return ['✓', 'run'];
  if (ss.some((s) => s.kind === 'renfo' && s.status === 'done')) return ['✓', 'renfo'];
  if (k === today) return ['●', 'now'];
  if (!ss.length) return ['repos', 'rest'];
  if (k < today) return ['–', 'miss'];
  return [ss.some((s) => s.kind === 'run') ? '🏃' : '·', 'plan'];
}

function weekCard(today) {
  const mon = mondayOf(today);
  const km = weekKm(mon);
  const pct = Math.min(100, (km / KM_TARGET.max) * 100);
  const markPct = (KM_TARGET.min / KM_TARGET.max) * 100;
  return `<a class="card" href="#/semaine">
    <div class="strip">${weekKeys(mon).map((k, i) => {
      const [sym, cls] = dayStatus(k, today);
      return `<div class="d ${k === today ? 'today' : ''}"><span class="l">${JOURS[i]}</span><span class="s ${cls}">${sym}</span><span class="dot ${dayValidated(k) ? 'on' : ''}"></span></div>`;
    }).join('')}</div>
    <div class="km-line"><span>📊 <b>${fmtKm(km)}</b> km course cette semaine</span><span class="muted">obj. ${KM_TARGET.min}-${KM_TARGET.max}</span></div>
    <div class="bar"><i style="width:${pct}%"></i><span class="mark" style="left:${markPct}%"></span></div>
    <span class="more">${isConnected() ? `<span class="muted-sm">Strava ${isSyncing() ? 'synchro…' : ago(getStrava().lastSync)}</span>` : ''}Ma semaine →</span>
  </a>`;
}

export function render(el) {
  const today = todayKey();
  ensureWeek(mondayOf(today));
  const sessions = sessionsOn(today);
  const { count } = currentStreak(today);

  el.innerHTML = `
    <header class="topbar">
      <div class="date">${fmtShort(today)}</div>
      <div class="top-right">
        <span class="streak-pill">🔥 ${count} ${count > 1 ? 'jours' : 'jour'}</span>
        <a class="icon-btn" href="#/reglages" aria-label="Réglages">${ICON_GEAR}</a>
      </div>
    </header>
    ${connectCard()}
    <h2 class="section-title">Aujourd'hui</h2>
    ${sessions.length ? sessions.map(sessionCard).join('') : restCard(today)}
    <h2 class="section-title">Routine du jour</h2>
    ${routineCard(today)}
    <h2 class="section-title">Cette semaine</h2>
    ${weekCard(today)}
  `;

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const card = btn.closest('[data-id]');
    const s = card && getSession(card.dataset.id);

    switch (act) {
      case 'done': return doneFlow(s);
      case 'move': return openMove(s);
      case 'km': return openKm(s, false);
      case 'undo': markPlanned(s.id); return refresh();
      case 'restore': restoreSession(s.id); return refresh();
      case 'variant': setVariant(s.id, btn.dataset.v); haptic(10); return refresh();
      case 'add': return openAdd(today);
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
}
