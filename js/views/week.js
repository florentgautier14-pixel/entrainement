// Ma semaine : 7 cartes jour, check rapide, menu par séance, glisser-déposer (appui long).
import { getMeta } from '../db.js';
import { todayKey, mondayOf, weekKeys, addDays, fromKey, fmtWeekRange, fmtShort, fmtKm, JOURS_LONG } from '../dates.js';
import { ensureWeek, sessionsOn, weekKm, weekBikeEq, getSession, moveSession, markPlanned } from '../planner.js';
import { SLOT_LABEL } from '../data/program.js';
import { bikeEq, fmtMin } from '../bike.js';
import { weekTarget } from '../plan.js';
import { phaseChip, openPlan } from '../ui/plan-sheet.js';
import { shareWeek } from '../ui/share.js';
import { dayValidated } from '../streak.js';
import { esc, refresh, haptic, toast, sessionIcon, ICON_FLAME } from '../ui/components.js';
import { openActions, openAdd, doneFlow } from '../ui/session-sheet.js';

let weekMon = null; // semaine affichée (gardée entre deux rendus)

/** Affiche une semaine précise (depuis le journal). */
export const setWeek = (mon) => { weekMon = mon; };

function row(s) {
  const meta = [SLOT_LABEL[s.slot]];
  if (s.kind === 'run') meta.push(`${s.status === 'done' ? '' : '~'}${fmtKm(s.km)} km`);
  if (s.kind === 'bike') meta.push(fmtMin(s.min), `≈ ${fmtKm(bikeEq(s))} km de course`);
  if (s.optional && s.status === 'planned') meta.push('facultatif');
  if (s.status === 'cancelled') meta.push('annulée');
  if (s.stravaId) meta.push('Strava ✓');
  if (s.date !== s.origDate && s.status !== 'cancelled') meta.push(`décalée du ${fmtShort(s.origDate)}`);
  return `<div class="row ${s.kind} ${s.status} ${s.optional ? 'optional' : ''}" data-id="${s.id}" data-drag>
    <span class="r-ico">${sessionIcon(s.kind)}</span>
    <div class="r-main"><div class="r-title">${s.quality ? `<i class="sc run q">${esc(s.code || 'Q')}</i> ` : ''}${esc(s.title)}</div><div class="r-meta">${meta.filter(Boolean).join(' · ')}</div>${(s.quality || s.kind === 'bike') && s.status === 'planned' ? `<div class="r-q">${esc(s.detail)}</div>` : ''}</div>
    ${s.status === 'cancelled' ? '' : `<button class="r-check" data-act="toggle" aria-label="Cocher">✓</button>`}
  </div>`;
}

function dayCard(k, today) {
  const ss = sessionsOn(k);
  const d = fromKey(k);
  const wd = (d.getDay() + 6) % 7;
  return `<section class="day ${k === today ? 'today' : ''}" data-day="${k}">
    <div class="day-h">
      <span class="dn">${JOURS_LONG[wd]}</span><span class="dd">${d.getDate()}</span>
      ${k === today ? '<span class="tag c run">aujourd’hui</span>' : ''}
      <span class="sp"></span>
      <span class="fl ${dayValidated(k) ? 'on' : ''}" title="Routine pompes + tractions">${ICON_FLAME}</span>
      <button class="add-btn" data-act="add" aria-label="Ajouter une séance">＋</button>
    </div>
    ${ss.length ? ss.map(row).join('') : `<div class="rest-line">${wd === 5 ? 'Repos (famille)' : 'Repos'}</div>`}
  </section>`;
}

export function render(el) {
  const today = todayKey();
  if (!weekMon) weekMon = mondayOf(today);
  ensureWeek(weekMon);

  const days = weekKeys(weekMon);
  const km = weekKm(weekMon);
  const bike = weekBikeEq(weekMon);
  const all = days.flatMap(sessionsOn);
  const runsDone = all.filter((s) => s.kind === 'run' && s.status === 'done').length;
  const renfoDone = all.filter((s) => s.kind === 'renfo' && s.status === 'done').length;
  const beforeStart = weekMon < getMeta('startWeek', weekMon);
  const isCurrent = weekMon === mondayOf(today);
  const target = weekTarget(weekMon);

  el.innerHTML = `
    <div class="wk-head">
      <button class="icon-btn" data-act="prev" aria-label="Semaine précédente">‹</button>
      <div class="wk-title">
        <b>${fmtWeekRange(weekMon)}</b>
        <small>${fmtKm(km)} km${bike ? ` + ${fmtKm(bike)} à vélo` : ''} (obj. ${target.min}-${target.max}) · ${runsDone} sortie${runsDone > 1 ? 's' : ''} · ${renfoDone} renfo</small>
      </div>
      <button class="icon-btn" data-act="next" aria-label="Semaine suivante">›</button>
    </div>
    <div class="wk-phase">${phaseChip(weekMon, today)}<span>${esc(target.phase.text)}</span></div>
    ${isCurrent ? '' : '<button class="btn small full" data-act="now" style="margin-bottom:10px">Revenir à cette semaine</button>'}
    ${beforeStart ? '<p class="hint">Cette semaine est antérieure au début du suivi.</p>' : '<p class="hint">Touche une séance pour la gérer · appui long pour la glisser vers un autre jour.</p>'}
    ${days.map((k) => dayCard(k, today)).join('')}
    ${beforeStart ? '' : '<button class="btn full" data-act="share" style="margin-top:6px">📤 Partager ma semaine</button>'}
  `;

  let suppressClick = false;

  el.addEventListener('click', (e) => {
    if (suppressClick) return;
    const btn = e.target.closest('[data-act]');
    const rowEl = e.target.closest('.row');
    if (btn) {
      const act = btn.dataset.act;
      if (act === 'prev') { weekMon = addDays(weekMon, -7); return refresh(); }
      if (act === 'plan') return openPlan();
      if (act === 'share') return shareWeek(weekMon, today);
      if (act === 'next') { weekMon = addDays(weekMon, 7); return refresh(); }
      if (act === 'now') { weekMon = mondayOf(today); return refresh(); }
      if (act === 'add') return openAdd(btn.closest('[data-day]').dataset.day);
      if (act === 'toggle') {
        const s = getSession(rowEl.dataset.id);
        if (s.status === 'done') { markPlanned(s.id); haptic(10); return refresh(); }
        return doneFlow(s);
      }
    }
    if (rowEl) openActions(getSession(rowEl.dataset.id));
  });

  // ---------- Glisser-déposer (appui long) ----------
  let timer = null;
  let drag = null;
  let startX = 0;
  let startY = 0;
  let lastY = 0;
  let raf = 0;

  const clearTimer = () => { clearTimeout(timer); timer = null; };

  function startDrag(rowEl, x, y, pointerId) {
    const rect = rowEl.getBoundingClientRect();
    const ghost = rowEl.cloneNode(true);
    ghost.classList.add('ghost');
    ghost.style.width = `${rect.width}px`;
    document.body.appendChild(ghost);
    rowEl.classList.add('dragging');
    drag = { rowEl, ghost, id: rowEl.dataset.id, dx: x - rect.left, dy: y - rect.top, target: null };
    try { el.setPointerCapture(pointerId); } catch { /* ignore */ }
    haptic(30);
    moveGhost(x, y);
    autoScroll();
  }

  function moveGhost(x, y) {
    lastY = y;
    drag.ghost.style.transform = `translate(${x - drag.dx}px, ${y - drag.dy}px)`;
    const under = document.elementFromPoint(x, y);
    const day = under && under.closest('[data-day]');
    if (day !== drag.target) {
      if (drag.target) drag.target.classList.remove('drop');
      drag.target = day;
      if (day) day.classList.add('drop');
    }
  }

  function autoScroll() {
    if (!drag) return;
    const edge = 90;
    if (lastY < edge) window.scrollBy(0, -10);
    else if (lastY > window.innerHeight - edge) window.scrollBy(0, 10);
    raf = requestAnimationFrame(autoScroll);
  }

  function endDrag(commit) {
    cancelAnimationFrame(raf);
    const { ghost, rowEl, target, id } = drag;
    ghost.remove();
    rowEl.classList.remove('dragging');
    if (target) target.classList.remove('drop');
    drag = null;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 50);
    if (!commit || !target) return;
    const s = getSession(id);
    const to = target.dataset.day;
    if (to === s.date) return;
    const from = s.date;
    moveSession(id, to);
    haptic(15);
    refresh();
    toast(`Décalée au ${fmtShort(to)}`, { action: 'Annuler', onAction: () => { moveSession(id, from); refresh(); } });
  }

  el.addEventListener('pointerdown', (e) => {
    const rowEl = e.target.closest('[data-drag]');
    if (!rowEl || e.target.closest('button') || e.button > 0) return;
    startX = e.clientX;
    startY = e.clientY;
    const { pointerId } = e;
    timer = setTimeout(() => { timer = null; startDrag(rowEl, startX, startY, pointerId); }, e.pointerType === 'mouse' ? 250 : 380);
  });

  el.addEventListener('pointermove', (e) => {
    if (drag) return moveGhost(e.clientX, e.clientY);
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 8) clearTimer();
  });

  el.addEventListener('pointerup', () => { clearTimer(); if (drag) endDrag(true); });
  el.addEventListener('pointercancel', () => { clearTimer(); if (drag) endDrag(false); });
  el.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-drag]')) e.preventDefault(); });

  // Empêche le défilement de la page pendant qu'on glisse une séance (Android).
  const blockScroll = (e) => { if (drag) e.preventDefault(); };
  document.addEventListener('touchmove', blockScroll, { passive: false });

  return () => {
    document.removeEventListener('touchmove', blockScroll);
    if (drag) endDrag(false);
    clearTimer();
  };
}
