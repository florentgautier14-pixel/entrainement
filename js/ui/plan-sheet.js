// Panneau « Mon plan » : objectif de course, phase en cours, semaines à venir (v5.0).
import { todayKey, mondayOf, addDays, fmtDayMonth, fmtDuration } from '../dates.js';
import { parseTime } from '../strava/api.js';
import {
  DISTANCES, getGoal, setGoal, phaseOf, weekTarget, qualityFor, goalPrediction,
  resetFutureWeeks, defaultPrepStart, defaultPeakKm, getBaseKm,
  getRaces, setRaces, weeksAround, TEST_DISTANCES,
} from '../plan.js';
import { syncCoach } from '../coach-context.js';
import { openSheet, toast, refresh, esc } from './components.js';

const daysTo = (k, today) => Math.round((Date.parse(k) - Date.parse(today)) / 86400000);

/** Petit badge de phase, pour l'accueil et la semaine. */
export function phaseChip(mon, today = todayKey()) {
  const p = phaseOf(mon);
  const g = getGoal();
  const next = p.race && p.race.date >= today ? p.race : g; // semaine d'une course test : compte à rebours vers elle
  const left = next && next.date >= today ? daysTo(next.date, today) : null;
  return `<button class="phase-chip ${p.color}" data-act="plan">${p.icon} ${p.label}${left != null ? ` · J-${left}` : ''}</button>`;
}

function weeksList(today) {
  const g = getGoal();
  const mon = mondayOf(today);
  const end = g && g.date >= today ? addDays(mondayOf(g.date), 7) : addDays(mon, 7 * 5);
  const rows = [];
  for (let m = mon; m <= end && rows.length < 32; m = addDays(m, 7)) {
    const t = weekTarget(m);
    const q = qualityFor(m);
    rows.push(`<div class="pl-week ${m === mon ? 'now' : ''}">
      <span class="pw-d">${fmtDayMonth(m)}</span>
      <span class="pw-ph ${t.phase.color}">${t.phase.icon} ${t.phase.label}</span>
      <span class="pw-km">${t.min}-${t.max} km</span>
      <span class="pw-q">${t.phase.race ? esc(t.phase.race.name) : q ? esc(q.title) : '—'}</span>
    </div>`);
  }
  return rows.join('');
}

function goalSummary(today) {
  const g = getGoal();
  if (!g) {
    return `<p class="muted" style="margin:0 0 10px">Pas d'objectif : la semaine type reste en <b>entretien</b>. Ajoute une course pour que l'appli prépare les phases (foncier, spécifique, affûtage) et les séances de qualité avec tes allures.</p>`;
  }
  const d = DISTANCES[g.dist];
  const pred = goalPrediction();
  const left = daysTo(g.date, today);
  return `<div class="goal-box">
    <b>🏁 ${esc(g.name || d.label)}</b>
    <span>${d.label} · ${fmtDayMonth(g.date)} ${g.date.slice(0, 4)}${left >= 0 ? ` · dans ${left} jours` : ' · passée'}</span>
    <span>${g.target ? `Temps visé <b>${fmtDuration(g.target)}</b>` : 'Pas de temps visé'}${pred ? ` · prédit aujourd'hui <b>${fmtDuration(pred)}</b>` : ''}</span>
    <span>Prépa à partir du <b>${fmtDayMonth(g.start || defaultPrepStart(g))}</b> · pic à <b>~${g.peak || defaultPeakKm(g.dist)} km</b>/sem.</span>
  </div>`;
}

function racesList(today) {
  const list = getRaces().filter((r) => r.date >= today);
  return `<div class="pl-races">${list.map((r) => `<button data-a="race" data-id="${esc(r.id)}">
      <b>🏁 ${esc(r.name)}</b>
      <span>Course test · ${DISTANCES[r.dist].label} · ${fmtDayMonth(r.date)} ${r.date.slice(0, 4)} · dans ${daysTo(r.date, today)} jours</span>
    </button>`).join('')}
    <button data-a="race" class="add">＋ Ajouter une course test</button></div>`;
}

export function openPlan() {
  const today = todayKey();
  const p = phaseOf(mondayOf(today));
  const html = () => `<h3>Mon plan</h3>
    ${goalSummary(today)}
    ${racesList(today)}
    <div class="phase-now ${p.color}"><b>${p.icon} Cette semaine : ${p.label}</b><span>${esc(p.text)}</span></div>
    <div class="pl-weeks">${weeksList(today)}</div>
    <div class="actions">
      <button class="btn" data-a="edit">${getGoal() ? '✏️ Modifier l’objectif' : '＋ Ajouter un objectif'}</button>
      <a class="btn" href="#/reglages" data-a="close">Semaine type ›</a>
    </div>`;
  openSheet(html(), (a, el, sh) => {
    if (a === 'close') return sh.close();
    if (a === 'edit') return editGoal(sh);
    if (a === 'race') return editRace(sh, getRaces().find((r) => r.id === el.dataset.id));
  });
}

function editGoal(sh) {
  const g = getGoal() || { dist: '10K' };
  let dist = g.dist;
  const today = todayKey();
  const form = () => `<h3>Objectif de course</h3>
    <div class="sub">Les semaines à partir de lundi prochain seront recalculées (les séances déjà faites ou ajoutées à la main ne bougent pas).</div>
    <div class="field"><div class="fl-l">Nom</div><input type="text" id="gName" value="${esc(g.name || '')}" placeholder="Ex. Semi de Caen"></div>
    <div class="field"><div class="fl-l">Date</div><input type="date" id="gDate" value="${g.date || ''}" min="${addDays(today, 7)}"></div>
    <div class="seg run">${Object.entries(DISTANCES).map(([k, d]) => `<button data-a="dist" data-v="${k}" class="${k === dist ? 'on' : ''}">${k === 'Semi' || k === 'Marathon' ? k : d.label}</button>`).join('')}</div>
    <div class="field"><div class="fl-l">Temps visé<small>Facultatif · mm:ss ou h:mm:ss</small></div><input type="text" inputmode="numeric" id="gTime" value="${g.target ? fmtDuration(g.target) : ''}" placeholder="1:22:00"></div>
    <div class="field"><div class="fl-l">Début de la prépa<small>Avant : ton rythme habituel (entretien). Vide = ${DISTANCES[dist].prep} semaines avant la course</small></div><input type="date" id="gStart" value="${g.start || ''}"></div>
    <div class="field"><div class="fl-l">Volume au pic<small>Km/semaine les plus grosses semaines · conseillé ~${defaultPeakKm(dist)} (ta référence ${getBaseKm().min}-${getBaseKm().max})</small></div><input type="number" id="gPeak" value="${g.peak || ''}" placeholder="${defaultPeakKm(dist)}" min="10" max="250" style="width:80px"></div>
    <div class="actions">
      ${getGoal() ? '<button class="btn" data-a="del">Supprimer</button>' : ''}
      <button class="btn primary" data-a="save">Enregistrer</button>
    </div>`;
  sh.set(form());
  // Les données saisies survivent au changement de distance.
  const $ = (id) => document.getElementById(id);
  const keep = () => ({ name: $('gName').value, date: $('gDate').value, time: $('gTime').value, start: $('gStart').value, peak: $('gPeak').value });
  const restore = (v) => { $('gName').value = v.name; $('gDate').value = v.date; $('gTime').value = v.time; $('gStart').value = v.start; $('gPeak').value = v.peak; };

  const apply = (msg) => {
    const n = resetFutureWeeks(today);
    syncCoach({ force: true });
    sh.close();
    refresh();
    toast(`${msg}${n ? ' · semaines à venir recalculées' : ''}`);
  };

  const body = document.querySelector('.sheet-body');
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    e.stopImmediatePropagation();
    const a = b.dataset.a;
    if (a === 'dist') { const v = keep(); dist = b.dataset.v; sh.set(form()); restore(v); return; }
    if (a === 'del') { setGoal(null); return apply('Objectif supprimé'); }
    if (a === 'save') {
      const v = keep();
      if (!v.date) return toast('Choisis la date de la course.');
      const t = v.time.trim() ? parseTime(v.time) : null;
      if (v.time.trim() && !t) return toast('Temps invalide (ex. 1:22:00)');
      if (v.start && v.start >= v.date) return toast('La prépa doit commencer avant la course.');
      const peak = v.peak ? Math.round(Number(v.peak)) : null;
      if (v.peak && !(peak >= 10 && peak <= 250)) return toast('Volume au pic invalide (ex. 70).');
      setGoal({ name: v.name.trim(), date: v.date, dist, target: t, start: v.start ? mondayOf(v.start) : null, peak });
      return apply('Objectif enregistré 🎯');
    }
  }, true);
}

/** Ajout ou modification d'une course test (une course pendant la prépa). */
function editRace(sh, old) {
  const today = todayKey();
  const r = old || { name: '', date: '', dist: '10K', note: '' };
  sh.set(`<h3>Course test</h3>
    <div class="sub">Semaine allégée avant, quelques jours faciles après, sans toucher à l'objectif principal.</div>
    <div class="field"><div class="fl-l">Nom</div><input type="text" id="rName" value="${esc(r.name)}" placeholder="Ex. 10 km de Caen"></div>
    <div class="field"><div class="fl-l">Date</div><input type="date" id="rDate" value="${r.date}" min="${today}"></div>
    <div class="field"><div class="fl-l">Distance</div><select id="rDist">${TEST_DISTANCES.map((k) => `<option value="${k}" ${k === r.dist ? 'selected' : ''}>${DISTANCES[k].label}</option>`).join('')}</select></div>
    <div class="field"><div class="fl-l">Note<small>Facultatif</small></div><input type="text" id="rNote" value="${esc(r.note || '')}" placeholder="Départ, dénivelé…"></div>
    <div class="actions">
      ${old ? '<button class="btn" data-a="rdel">Supprimer</button>' : ''}
      <button class="btn primary" data-a="rsave">Enregistrer</button>
    </div>`);
  const others = getRaces().filter((x) => !old || x.id !== old.id);
  const apply = (list, dates, msg) => {
    setRaces(list);
    const n = resetFutureWeeks(today, dates.flatMap(weeksAround));
    syncCoach({ force: true });
    sh.close();
    refresh();
    toast(`${msg}${n ? ' · semaines autour recalculées' : ''}`);
  };
  document.querySelector('.sheet-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    e.stopImmediatePropagation();
    if (b.dataset.a === 'rdel') return apply(others, [old.date], 'Course supprimée');
    if (b.dataset.a !== 'rsave') return;
    const val = (id) => document.getElementById(id).value.trim();
    const date = val('rDate');
    const g = getGoal();
    if (!date || date < today) return toast('Choisis une date à venir.');
    if (g && g.date === date) return toast('C’est déjà la date de ton objectif.');
    if (others.some((x) => x.date === date)) return toast('Il y a déjà une course ce jour-là.');
    const dist = val('rDist');
    const race = { id: r.id || String(Date.now()), name: val('rName') || DISTANCES[dist].label, date, dist, note: val('rNote') };
    apply([...others, race], old ? [old.date, date] : [date], 'Course enregistrée 🏁');
  }, true);
}
