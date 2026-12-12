// Panneau « Mon plan » : objectif de course, phase en cours, semaines à venir (v5.0).
import { todayKey, mondayOf, addDays, fmtDayMonth, fmtDuration } from '../dates.js';
import { parseTime } from '../strava/api.js';
import {
  DISTANCES, getGoal, setGoal, phaseOf, weekTarget, qualityFor, goalPrediction,
  resetFutureWeeks,
} from '../plan.js';
import { syncCoach } from '../coach-context.js';
import { openSheet, toast, refresh, esc } from './components.js';

const daysTo = (k, today) => Math.round((Date.parse(k) - Date.parse(today)) / 86400000);

/** Petit badge de phase, pour l'accueil et la semaine. */
export function phaseChip(mon, today = todayKey()) {
  const p = phaseOf(mon);
  const g = getGoal();
  const left = g && g.date >= today ? daysTo(g.date, today) : null;
  return `<button class="phase-chip ${p.color}" data-act="plan">${p.icon} ${p.label}${left != null ? ` · J-${left}` : ''}</button>`;
}

function weeksList(today) {
  const g = getGoal();
  const mon = mondayOf(today);
  const end = g && g.date >= today ? addDays(mondayOf(g.date), 7) : addDays(mon, 7 * 5);
  const rows = [];
  for (let m = mon; m <= end && rows.length < 26; m = addDays(m, 7)) {
    const t = weekTarget(m);
    const q = qualityFor(m);
    rows.push(`<div class="pl-week ${m === mon ? 'now' : ''}">
      <span class="pw-d">${fmtDayMonth(m)}</span>
      <span class="pw-ph ${t.phase.color}">${t.phase.icon} ${t.phase.label}</span>
      <span class="pw-km">${t.min}-${t.max} km</span>
      <span class="pw-q">${q ? esc(q.title) : '—'}</span>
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
  </div>`;
}

export function openPlan() {
  const today = todayKey();
  const p = phaseOf(mondayOf(today));
  const html = () => `<h3>Mon plan</h3>
    ${goalSummary(today)}
    <div class="phase-now ${p.color}"><b>${p.icon} Cette semaine : ${p.label}</b><span>${esc(p.text)}</span></div>
    <div class="pl-weeks">${weeksList(today)}</div>
    <div class="actions">
      <button class="btn" data-a="edit">${getGoal() ? '✏️ Modifier l’objectif' : '＋ Ajouter un objectif'}</button>
      <a class="btn" href="#/reglages" data-a="close">Semaine type ›</a>
    </div>`;
  openSheet(html(), (a, _el, sh) => {
    if (a === 'close') return sh.close();
    if (a === 'edit') return editGoal(sh);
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
    <div class="actions">
      ${getGoal() ? '<button class="btn" data-a="del">Supprimer</button>' : ''}
      <button class="btn primary" data-a="save">Enregistrer</button>
    </div>`;
  sh.set(form());
  // Les données saisies survivent au changement de distance.
  const keep = () => ({ name: document.getElementById('gName').value, date: document.getElementById('gDate').value, time: document.getElementById('gTime').value });
  const restore = (v) => { document.getElementById('gName').value = v.name; document.getElementById('gDate').value = v.date; document.getElementById('gTime').value = v.time; };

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
      setGoal({ name: v.name.trim(), date: v.date, dist, target: t });
      return apply('Objectif enregistré 🎯');
    }
  }, true);
}

