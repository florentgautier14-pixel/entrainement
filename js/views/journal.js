// Journal : vue mois en calendrier. Chaque jour montre ce qui a été fait
// (course, renfo, routine) avec un code couleur et les km de course.
// Avant le début du suivi, les sorties Strava remplissent l'historique.
import { state, getMeta } from '../db.js';
import { todayKey, toKey, fromKey, addDays, weekday, mondayOf, fmtShort, fmtKm, fmtDuration, JOURS } from '../dates.js';
import { sessionsOn } from '../planner.js';
import { isValidated } from '../streak.js';
import { esc, openSheet } from '../ui/components.js';
import { setWeek } from './week.js';

const MOIS_LONG = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const SPORT_ICON = { Ride: '🚴', VirtualRide: '🚴', EBikeRide: '🚴', Walk: '🚶', Hike: '🥾', Swim: '🏊', Elliptical: '⚙️', WeightTraining: '🏋️', Workout: '🏋️', Yoga: '🧘' };

let month = null; // 'YYYY-MM' affiché

function buildIndex() {
  const ignored = new Set(getMeta('stravaIgnored', []));
  const linked = new Set([...state.sessions.values()].map((s) => s.stravaId).filter(Boolean));
  const byDate = new Map();
  for (const a of state.activities.values()) {
    if (ignored.has(a.id)) continue;
    if (!byDate.has(a.date)) byDate.set(a.date, []);
    byDate.get(a.date).push(a);
  }
  return { linked, byDate };
}

function dayInfo(k, idx) {
  const ss = sessionsOn(k);
  const runs = ss.filter((s) => s.kind === 'run' && s.status === 'done');
  const renfos = ss.filter((s) => s.kind === 'renfo' && s.status === 'done');
  const planned = ss.filter((s) => s.status === 'planned');
  const acts = idx.byDate.get(k) || [];
  const extraRuns = acts.filter((a) => a.run && !idx.linked.has(a.id));
  const others = acts.filter((a) => !a.run);
  const daily = state.daily.get(k);
  const km = runs.reduce((t, s) => t + (Number(s.km) || 0), 0) + extraRuns.reduce((t, a) => t + a.km, 0);
  return {
    runs, renfos, planned, extraRuns, others, daily, km,
    ran: runs.length + extraRuns.length > 0,
    renfo: renfos.length > 0,
    routine: isValidated(daily),
  };
}

function monthDays(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = toKey(new Date(y, m - 1, 1, 12));
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => addDays(first, i));
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function cell(k, info, today) {
  const future = k > today;
  const cls = ['cal-d', info.ran ? 'ran' : '', k === today ? 'today' : '', future ? 'future' : ''].join(' ');
  return `<button class="${cls}" data-day="${k}">
    <span class="cal-n">${fromKey(k).getDate()}</span>
    <span class="cal-km">${info.km ? fmtKm(info.km) : ''}</span>
    <span class="cal-dots">
      <i class="${info.ran ? 'run' : ''}"></i><i class="${info.renfo ? 'renfo' : ''}"></i><i class="${info.routine ? 'flame' : ''}"></i>
    </span>
  </button>`;
}

function openDay(k, idx) {
  const info = dayInfo(k, idx);
  const lines = [];
  info.runs.forEach((s) => lines.push(`<div class="jr run"><span>🏃</span><div><b>${esc(s.title)}</b><small>${fmtKm(s.km)} km${s.stravaName && s.stravaName !== s.title ? ` · « ${esc(s.stravaName)} »` : ''}${s.stravaId ? ' · Strava ✓' : ''}</small></div></div>`));
  info.extraRuns.forEach((a) => lines.push(`<div class="jr run"><span>🏃</span><div><b>${esc(a.name)}</b><small>${fmtKm(a.km)} km · ${fmtDuration(a.moving)} · Strava</small></div></div>`));
  info.renfos.forEach((s) => {
    const log = state.logs.find((l) => l.date === k && l.letter === s.renfo);
    lines.push(`<div class="jr renfo"><span>💪</span><div><b>${esc(s.title)}</b><small>${log ? `Guidée · ${fmtDuration(log.durationSec)}` : 'Faite'}</small></div></div>`);
  });
  if (info.daily && (info.daily.pushups || info.daily.pullups)) {
    lines.push(`<div class="jr flame"><span>🔥</span><div><b>Routine${info.routine ? ' validée' : ''}</b><small>${info.daily.pushups ? '20 pompes ✓' : 'pompes —'} · ${info.daily.pullups || 0} traction${info.daily.pullups > 1 ? 's' : ''}</small></div></div>`);
  }
  info.others.forEach((a) => lines.push(`<div class="jr other"><span>${SPORT_ICON[a.sport] || '•'}</span><div><b>${esc(a.name)}</b><small>${a.km ? `${fmtKm(a.km)} km · ` : ''}${fmtDuration(a.moving)} · hors course</small></div></div>`));
  info.planned.forEach((s) => lines.push(`<div class="jr planned"><span>${s.kind === 'run' ? '🏃' : '💪'}</span><div><b>${esc(s.title)}</b><small>${k < todayKey() ? 'prévue, non faite' : 'prévue'}</small></div></div>`));

  const html = `
    <h3>${fmtShort(k)}</h3>
    <div class="sub">${info.km ? `${fmtKm(info.km)} km de course` : 'Pas de course'}</div>
    ${lines.length ? lines.join('') : '<p class="muted">Rien d’enregistré ce jour-là.</p>'}
    <button class="btn full" data-a="week" style="margin-top:12px">Voir la semaine</button>`;
  openSheet(html, (a, _el, sh) => {
    if (a === 'week') {
      sh.close();
      setWeek(mondayOf(k));
      location.hash = '#/semaine';
    }
  });
}

export function render(el) {
  const today = todayKey();
  if (!month) month = today.slice(0, 7);
  const idx = buildIndex();
  const days = monthDays(month);
  const infos = new Map(days.map((k) => [k, dayInfo(k, idx)]));
  const [y, m] = month.split('-').map(Number);
  const offset = weekday(days[0]) - 1;

  const past = days.filter((k) => k <= today);
  const totalKm = days.reduce((t, k) => t + infos.get(k).km, 0);
  const runs = days.reduce((t, k) => t + infos.get(k).runs.length + infos.get(k).extraRuns.length, 0);
  const renfos = days.reduce((t, k) => t + infos.get(k).renfos.length, 0);
  const routineDays = past.filter((k) => infos.get(k).routine).length;
  const isCurrent = month === today.slice(0, 7);

  el.innerHTML = `
    <div class="wk-head">
      <button class="icon-btn" data-act="prev" aria-label="Mois précédent">‹</button>
      <div class="wk-title"><b>${MOIS_LONG[m - 1]} ${y}</b><small>${fmtKm(totalKm)} km · ${runs} sortie${runs > 1 ? 's' : ''} · ${renfos} renfo</small></div>
      <button class="icon-btn" data-act="next" aria-label="Mois suivant">›</button>
    </div>
    ${isCurrent ? '' : '<button class="btn small full" data-act="now" style="margin-bottom:10px">Revenir à ce mois-ci</button>'}

    <div class="card cal" id="cal">
      <div class="cal-h">${JOURS.map((j) => `<span>${j.slice(0, 1)}</span>`).join('')}</div>
      <div class="cal-g">
        ${'<span></span>'.repeat(offset)}
        ${days.map((k) => cell(k, infos.get(k), today)).join('')}
      </div>
      <div class="cal-legend">
        <span><i class="run"></i>Course</span><span><i class="renfo"></i>Renfo</span><span><i class="flame"></i>Routine</span><span class="muted">chiffre = km</span>
      </div>
    </div>

    <div class="stats3">
      <div class="card"><small>Km course</small><b>${fmtKm(totalKm)}</b></div>
      <div class="card"><small>Renfos</small><b>${renfos}</b></div>
      <div class="card"><small>Routine</small><b>${routineDays}<span class="muted">/${past.length || days.length}</span></b></div>
    </div>
    <p class="hint">Touche un jour pour le détail · glisse à gauche / droite pour changer de mois.</p>
  `;

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.dataset.act === 'prev') month = shiftMonth(month, -1);
      if (b.dataset.act === 'next') month = shiftMonth(month, 1);
      if (b.dataset.act === 'now') month = today.slice(0, 7);
      return window.dispatchEvent(new Event('app:refresh'));
    }
    const d = e.target.closest('[data-day]');
    if (d) openDay(d.dataset.day, idx);
  });

  // Glisser horizontalement sur le calendrier pour changer de mois.
  const cal = el.querySelector('#cal');
  let sx = 0;
  let sy = 0;
  cal.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  cal.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      month = shiftMonth(month, dx < 0 ? 1 : -1);
      window.dispatchEvent(new Event('app:refresh'));
    }
  });
}
