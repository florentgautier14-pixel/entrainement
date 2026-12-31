// Journal : vue mois en calendrier. Chaque jour montre ce qui a été fait
// (course, renfo, routine) avec un code couleur et les km de course.
// Avant le début du suivi, les sorties Strava remplissent l'historique.
import { state, getMeta } from '../db.js';
import { todayKey, toKey, fromKey, addDays, weekday, mondayOf, fmtShort, fmtKm, fmtDuration, JOURS, MOIS } from '../dates.js';
import { sessionsOn } from '../planner.js';
import { fmtMin, bikeEq } from '../bike.js';
import { isValidated, currentStreak, getDaily, updateDaily } from '../streak.js';
import { PUSHUPS } from '../data/daily.js';
import { esc, openSheet, refresh, haptic } from '../ui/components.js';
import { setWeek } from './week.js';
import { yearCompareHtml, attachYearCompare, setYearSport } from './year-compare.js';
import { trophies } from '../trophies.js';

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
  const bikes = ss.filter((s) => s.kind === 'bike' && s.status === 'done');
  const planned = ss.filter((s) => s.status === 'planned');
  const acts = idx.byDate.get(k) || [];
  const extraRuns = acts.filter((a) => a.run && !idx.linked.has(a.id));
  const others = acts.filter((a) => !a.run && !bikes.some((s) => s.stravaId === a.id));
  const daily = state.daily.get(k);
  const km = runs.reduce((t, s) => t + (Number(s.km) || 0), 0) + extraRuns.reduce((t, a) => t + a.km, 0);
  return {
    runs, bikes, renfos, planned, extraRuns, others, daily, km,
    ran: runs.length + extraRuns.length > 0,
    bike: bikes.length > 0,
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

// Intensité de la case selon les km courus (une seule teinte, du clair au foncé).
const heat = (km) => (km ? Math.min(1, km / 16) : 0);

function cell(k, info, today, inMonth) {
  if (!inMonth) return '<span class="jc out"></span>';
  const h = heat(info.km);
  const style = h ? ` style="--h:${(0.18 + 0.62 * h).toFixed(2)}"` : '';
  const cls = ['jc', info.ran ? 'ran' : '', k === today ? 'today' : '', k > today ? 'future' : ''].join(' ');
  return `<button class="${cls}" data-day="${k}"${style}>
    <span class="jc-n">${fromKey(k).getDate()}</span>
    <span class="jc-km">${info.km ? fmtKm(info.km) : ''}</span>
    <span class="jc-tags">${info.bike ? '<i class="bike"></i>' : ''}<i class="${info.renfo ? 'renfo' : ''}"></i><i class="${info.routine ? 'flame' : ''}"></i></span>
  </button>`;
}

/** Pompes + tractions du jour, modifiables après coup (oubli de saisie). */
function routineEditor(k, today) {
  const d = getDaily(k);
  const pulls = d.pullups || 0;
  const { count } = currentStreak(today);
  let msg = '';
  if (isValidated(d)) msg = `✓ Jour validé · série en cours : ${count} jour${count > 1 ? 's' : ''}`;
  else if (d.pushups) msg = 'Ajoute au moins 1 traction pour valider le jour';
  else if (pulls) msg = 'Coche les pompes pour valider le jour';
  return `<div class="grid-label">Routine</div>
    <div class="j-rt">
      <button class="rt-push ${d.pushups ? 'on' : ''}" data-a="push" aria-pressed="${!!d.pushups}">
        <span class="rt-box">${d.pushups ? '✓' : ''}</span>
        <span class="rt-txt"><b>${PUSHUPS} pompes</b></span>
      </button>
      <div class="rt-pull ${pulls ? 'on' : ''}">
        <span class="rt-txt"><b>Tractions</b></span>
        <div class="stepper sm">
          <button data-a="pull-" aria-label="Moins une traction">−</button>
          <span class="val">${pulls}</span>
          <button data-a="pull+" aria-label="Plus une traction">+</button>
        </div>
      </div>
      <small class="j-rt-msg ${isValidated(d) ? 'ok' : ''}" role="status">${msg}</small>
    </div>`;
}

function dayHtml(k, idx) {
  const today = todayKey();
  const info = dayInfo(k, idx);
  const lines = [];
  info.runs.forEach((s) => lines.push(`<div class="jr run"><span>🏃</span><div><b>${esc(s.title)}</b><small>${fmtKm(s.km)} km${s.stravaName && s.stravaName !== s.title ? ` · « ${esc(s.stravaName)} »` : ''}${s.stravaId ? ' · Strava ✓' : ''}</small></div></div>`));
  info.extraRuns.forEach((a) => lines.push(`<div class="jr run"><span>🏃</span><div><b>${esc(a.name)}</b><small>${fmtKm(a.km)} km · ${fmtDuration(a.moving)} · Strava</small></div></div>`));
  info.bikes.forEach((s) => lines.push(`<div class="jr"><span>🚴</span><div><b>${esc(s.title)}</b><small>${fmtMin(s.min)} · ≈ ${fmtKm(bikeEq(s))} km de course${s.stravaId ? ' · Strava ✓' : ''}</small></div></div>`));
  info.renfos.forEach((s) => {
    const log = state.logs.find((l) => l.date === k && l.letter === s.renfo);
    lines.push(`<div class="jr renfo"><span>💪</span><div><b>${esc(s.title)}</b><small>${log ? `Guidée · ${fmtDuration(log.durationSec)}` : 'Faite'}</small></div></div>`);
  });
  info.others.forEach((a) => lines.push(`<div class="jr other"><span>${SPORT_ICON[a.sport] || '•'}</span><div><b>${esc(a.name)}</b><small>${a.km ? `${fmtKm(a.km)} km · ` : ''}${fmtDuration(a.moving)} · hors course</small></div></div>`));
  info.planned.forEach((s) => lines.push(`<div class="jr planned"><span>${s.kind === 'run' ? '🏃' : s.kind === 'bike' ? '🚴' : '💪'}</span><div><b>${esc(s.title)}</b><small>${k < todayKey() ? 'prévue, non faite' : 'prévue'}</small></div></div>`));

  return `
    <h3>${fmtShort(k)}</h3>
    <div class="sub">${info.km ? `${fmtKm(info.km)} km de course` : 'Pas de course'}</div>
    ${lines.length ? lines.join('') : '<p class="muted">Aucune séance ce jour-là.</p>'}
    ${k <= today ? routineEditor(k, today) : ''}
    <button class="btn full" data-a="week" style="margin-top:12px">Voir la semaine</button>`;
}

function openDay(k, idx) {
  openSheet(dayHtml(k, idx), (a, _el, sh) => {
    if (a === 'push' || a === 'pull-' || a === 'pull+') {
      const d = getDaily(k);
      // Décocher les pompes annule aussi un jour complété depuis les réglages (filled).
      if (a === 'push') updateDaily(k, d.pushups ? { pushups: false, filled: false } : { pushups: true });
      else updateDaily(k, { pullups: Math.max(0, (d.pullups || 0) + (a === 'pull+' ? 1 : -1)) });
      haptic(10);
      sh.set(dayHtml(k, idx));
      refresh();
      return;
    }
    if (a === 'week') {
      sh.close();
      setWeek(mondayOf(k));
      location.hash = '#/semaine';
    }
  });
}

function monthTotals(ym, idx, today) {
  const days = monthDays(ym);
  const infos = days.map((k) => dayInfo(k, idx));
  const past = days.filter((k) => k <= today);
  let longest = null;
  infos.forEach((inf, n) => {
    [...inf.runs.map((s) => ({ km: Number(s.km) || 0, name: s.stravaName || s.title })), ...inf.extraRuns.map((a) => ({ km: a.km, name: a.name }))]
      .forEach((r) => { if (!longest || r.km > longest.km) longest = { ...r, date: days[n] }; });
  });
  return {
    km: infos.reduce((t, i) => t + i.km, 0),
    runs: infos.reduce((t, i) => t + i.runs.length + i.extraRuns.length, 0),
    renfos: infos.reduce((t, i) => t + i.renfos.length, 0),
    routine: past.filter((k, n) => infos[days.indexOf(k)].routine).length,
    elapsed: past.length,
    longest,
  };
}

/** Sorties de course du mois, enrichies des données Strava (durée, dénivelé). */
function monthRuns(days, idx) {
  const out = [];
  for (const k of days) {
    const inf = dayInfo(k, idx);
    inf.runs.forEach((s) => {
      const a = s.stravaId ? state.activities.get(s.stravaId) : null;
      out.push({ date: k, name: s.stravaName || s.title, km: Number(s.km) || 0, moving: a ? a.moving : null, elev: a ? a.elev : null });
    });
    inf.extraRuns.forEach((a) => out.push({ date: k, name: a.name, km: a.km, moving: a.moving, elev: a.elev }));
  }
  return out;
}

const paceTxt = (sec, km) => {
  if (!sec || !km) return '—';
  const p = Math.round(sec / km);
  return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`;
};

function extrasHtml(ym, idx, today, days) {
  const runs = monthRuns(days, idx);
  const timed = runs.filter((r) => r.moving);
  const time = timed.reduce((t, r) => t + r.moving, 0);
  const timedKm = timed.reduce((t, r) => t + r.km, 0);
  const elev = runs.reduce((t, r) => t + (r.elev || 0), 0);

  // 6 derniers mois (km de course par mois).
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(ym, i - 5));
  const kms = months.map((mo) => monthTotals(mo, idx, today).km);
  const max = Math.max(1, ...kms);

  const stats = runs.length ? `
    <div class="j-stats3">
      <div><small>Temps de course</small><b>${time ? fmtDuration(time) : '—'}</b></div>
      <div><small>Dénivelé +</small><b>${elev ? `${Math.round(elev)} m` : '—'}</b></div>
      <div><small>Allure moyenne</small><b>${paceTxt(time, timedKm)}<span>${time ? ' /km' : ''}</span></b></div>
    </div>` : '';

  const chart = `
    <h2 class="section-title">6 derniers mois</h2>
    <div class="card j-months">${months.map((mo, i) => `
      <div class="jm ${mo === ym ? 'cur' : ''}">
        <span class="jm-v">${kms[i] ? Math.round(kms[i]) : ''}</span>
        <div class="jm-track"><i style="height:${kms[i] ? Math.max(6, (kms[i] / max) * 100).toFixed(0) : 0}%"></i></div>
        <span class="jm-l">${MOIS[Number(mo.slice(5)) - 1].replace('.', '')}</span>
      </div>`).join('')}
    </div>`;

  const list = runs.length ? `
    <h2 class="section-title">Sorties du mois</h2>
    <div class="card j-list">${runs.slice().reverse().map((r) => `
      <button class="jl" data-day="${r.date}">
        <span class="jl-d"><b>${fromKey(r.date).getDate()}</b>${JOURS[weekday(r.date) - 1]}</span>
        <span class="jl-n">${esc(r.name)}<small>${r.moving ? `${fmtDuration(r.moving)} · ${paceTxt(r.moving, r.km)} /km${r.elev ? ` · ${Math.round(r.elev)} m D+` : ''}` : 'saisie manuelle'}</small></span>
        <span class="jl-km">${fmtKm(r.km)}<small>km</small></span>
      </button>`).join('')}
    </div>` : '';

  return stats + chart + yearCompareHtml(today) + list;
}

function trophiesHtml(today) {
  const list = trophies(today);
  if (!list.length) return '';
  const got = list.filter((t) => t.got);
  const next = list.filter((t) => !t.got);
  return `<h2 class="section-title">Trophées <span class="sec-link">${got.length} obtenu${got.length > 1 ? 's' : ''}</span></h2>
    <div class="card trophies">
      ${got.length ? `<div class="tro-got">${got.map((t) => `<div class="tro" title="${esc(t.label)}"><span>${t.icon}</span><small>${esc(t.label)}</small></div>`).join('')}</div>` : ''}
      ${next.length ? `<div class="grid-label">Prochains paliers</div>${next.map((t) => `<div class="tro-next"><span>${t.icon}</span><div><small>${esc(t.label)}</small><div class="tro-bar"><i style="width:${Math.round(t.progress * 100)}%"></i></div></div><b>${t.value}/${t.target}</b></div>`).join('')}` : ''}
    </div>`;
}

export function render(el) {
  const today = todayKey();
  if (!month) month = today.slice(0, 7);
  const idx = buildIndex();
  const days = monthDays(month);
  const infos = new Map();
  const [y, m] = month.split('-').map(Number);
  const tot = monthTotals(month, idx, today);
  const prev = monthTotals(shiftMonth(month, -1), idx, today);
  const kmDelta = tot.km - prev.km;
  const isCurrent = month === today.slice(0, 7);

  // Semaines complètes (lundi → dimanche) qui couvrent le mois.
  const first = mondayOf(days[0]);
  const last = addDays(mondayOf(days[days.length - 1]), 6);
  const rows = [];
  for (let mon = first; mon <= last; mon = addDays(mon, 7)) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    week.forEach((k) => infos.set(k, dayInfo(k, idx)));
    const wkKm = week.reduce((t, k) => t + infos.get(k).km, 0);
    rows.push(`${week.map((k) => cell(k, infos.get(k), today, k.slice(0, 7) === month)).join('')}
      <span class="jc sum ${wkKm ? 'on' : ''}">${wkKm ? fmtKm(wkKm) : '–'}</span>`);
  }
  const bestWeek = Math.max(0, ...rows.map((_, n) => {
    const mon = addDays(first, n * 7);
    return Array.from({ length: 7 }, (_, i) => infos.get(addDays(mon, i)).km).reduce((a, b) => a + b, 0);
  }));

  el.innerHTML = `
    <div class="j-head">
      <button class="icon-btn" data-act="prev" aria-label="Mois précédent">‹</button>
      <div class="j-title"><b>${MOIS_LONG[m - 1]}</b><span>${y}</span></div>
      <button class="icon-btn" data-act="next" aria-label="Mois suivant">›</button>
    </div>
    ${isCurrent ? '' : '<button class="btn small full" data-act="now" style="margin-bottom:10px">Revenir à ce mois-ci</button>'}

    <div class="j-stats">
      <div class="js run"><small>Course</small><b>${fmtKm(tot.km)}<span> km</span></b><em class="${kmDelta >= 0 ? 'up' : 'down'}">${prev.km || tot.km ? `${kmDelta >= 0 ? '↑' : '↓'} ${fmtKm(Math.abs(kmDelta))} km vs ${MOIS[(m + 10) % 12]}` : '&nbsp;'}</em></div>
      <div class="js"><small>Sorties</small><b>${tot.runs}</b><em>&nbsp;</em></div>
      <div class="js renfo"><small>Renfos</small><b>${tot.renfos}</b><em>&nbsp;</em></div>
      <div class="js flame"><small>Routine</small><b>${tot.routine}<span>/${tot.elapsed || days.length}</span></b><em>&nbsp;</em></div>
    </div>

    <div class="card jcal" id="cal">
      <div class="jg jg-h">${JOURS.map((j) => `<span>${j.slice(0, 1)}</span>`).join('')}<span>Σ km</span></div>
      <div class="jg">${rows.join('')}</div>
      <div class="j-legend">
        <span class="j-scale">0 <i style="--h:.18"></i><i style="--h:.4"></i><i style="--h:.6"></i><i style="--h:.8"></i> 16+ km</span>
        <span><i class="bike"></i>Vélo</span><span><i class="renfo"></i>Renfo</span><span><i class="flame"></i>Routine</span>
      </div>
    </div>

    <div class="j-facts">
      ${tot.longest ? `<div><span>🏔️</span><div><small>Plus longue sortie</small><b>${fmtKm(tot.longest.km)} km</b><small>${esc(tot.longest.name)} · ${fmtShort(tot.longest.date)}</small></div></div>` : ''}
      ${bestWeek ? `<div><span>📈</span><div><small>Meilleure semaine</small><b>${fmtKm(bestWeek)} km</b></div></div>` : ''}
    </div>
    ${extrasHtml(month, idx, today, days)}
    ${trophiesHtml(today)}
    <p class="hint">Touche un jour pour le détail ou compléter ta routine · glisse à gauche / droite pour changer de mois.</p>
  `;

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.dataset.act === 'prev') month = shiftMonth(month, -1);
      if (b.dataset.act === 'next') month = shiftMonth(month, 1);
      if (b.dataset.act === 'now') month = today.slice(0, 7);
      if (b.dataset.act === 'ysport') setYearSport(b.dataset.v);
      return window.dispatchEvent(new Event('app:refresh'));
    }
    const d = e.target.closest('[data-day]');
    if (d) openDay(d.dataset.day, idx);
  });

  attachYearCompare(el);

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
