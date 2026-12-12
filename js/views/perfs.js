// Records & perfs : PR par distance, top 3 de l'année, segments / KOM.
import { state } from '../db.js';
import { fmtDuration, fmtDayMonth, fmtKm } from '../dates.js';
import { records, pace, rankedSegments, LEVELS, setManualPR, fmtGap } from '../strava/stats.js';
import { isConnected, getStrava } from '../strava/auth.js';
import { sync, isSyncing } from '../strava/sync.js';
import { parseTime } from '../strava/api.js';
import { esc, refresh, toast, openSheet } from '../ui/components.js';
import { reference, paceTable, predictions, fmtPace, splitTime } from '../paces.js';

const MEDALS = ['🥇', '🥈', '🥉'];
const year = new Date().getFullYear();

export function ago(ts) {
  if (!ts) return 'jamais';
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

const fmtDate = (k) => (k ? `${fmtDayMonth(k)} ${k.slice(0, 4)}` : '');

function syncCard() {
  if (!isConnected()) {
    return `<a class="card connect-card" href="#/reglages">
      <div class="sess-ico">🔗</div>
      <div class="sess-main"><b>Connecte Strava</b><div class="sess-detail">Pour remplir tes records, ton top 3 de l'année et les segments à aller chercher.</div></div>
    </a>`;
  }
  const s = getStrava();
  const r = s.lastReport || {};
  const left = r.detailsLeft ? ` · ${r.detailsLeft} sorties restent à analyser` : '';
  return `<div class="sync-line">
    <span>Strava : ${isSyncing() ? 'synchro en cours…' : `synchronisé ${ago(s.lastSync)}`}${left}</span>
    <button class="btn small" data-act="sync" ${isSyncing() ? 'disabled' : ''}>↻ Synchro</button>
  </div>
  ${r.error ? `<p class="hint warn">⚠️ ${esc(r.error)}</p>` : ''}`;
}

function recordsCard(recs) {
  return `<div class="card">
    ${recs.map((r) => `
      <button class="rec-row" data-act="pr" data-key="${r.key}">
        <span class="rec-l">${r.label}</span>
        ${r.best
          ? `<span class="rec-t">${fmtDuration(r.best.t)}</span>
             <span class="rec-m">${pace(r.best.t, r.km)}<br>${fmtDate(r.best.date)}${r.best.source === 'manuel' ? ' · saisi' : ''}</span>`
          : '<span class="rec-t muted">—</span><span class="rec-m">Touche pour saisir</span>'}
      </button>`).join('')}
  </div>`;
}

function top3Card(recs) {
  const rows = recs.filter((r) => r.top3.length);
  if (!rows.length) {
    return `<div class="card"><p class="muted" style="margin:0">${isConnected() ? `Aucune perf ${year} analysée pour l'instant.` : 'Disponible après connexion à Strava.'}</p></div>`;
  }
  return `<div class="card">
    ${rows.map((r) => `
      <div class="top-block">
        <div class="top-h">${r.label}</div>
        ${r.top3.map((e, i) => `
          <div class="top-row">
            <span class="medal">${MEDALS[i]}</span>
            <span class="top-t">${fmtDuration(e.t)}</span>
            <span class="top-m">${pace(e.t, r.km)} · ${fmtDayMonth(e.date)}</span>
          </div>`).join('')}
      </div>`).join('')}
  </div>`;
}

function segmentsCard(segs) {
  if (!segs.length) {
    return `<div class="card"><p class="muted" style="margin:0">${isConnected()
      ? 'Aucun segment suivi pour l’instant. Mets des segments en favori (⭐) sur Strava, ou cours tes parcours habituels : ceux que tu cours souvent s’ajoutent tout seuls.'
      : 'Disponible après connexion à Strava.'}</p></div>`;
  }
  return segs.map((s) => {
    const lv = LEVELS[s.level];
    const diff = s.diff == null ? '' : s.diff <= 0 ? 'KOM égalé ou battu' : `+${fmtGap(s.diff)} (+${(s.gap * 100).toFixed(1).replace('.', ',')} %)`;
    return `<div class="card segcard ${s.level}">
      <div class="seg-top">
        <b>${s.starred ? '⭐ ' : ''}${esc(s.name)}</b>
        <span class="tag ${lv.cls}">${lv.label}</span>
      </div>
      <div class="seg-meta">${fmtKm(s.km)} km${s.grade != null ? ` · ${String(s.grade).replace('.', ',')} %` : ''}${s.city ? ` · ${esc(s.city)}` : ''}${s.count ? ` · couru ${s.count}×` : ''}</div>
      <div class="seg-times">
        <div><small>Toi</small><b>${s.mine ? fmtDuration(s.mine) : '—'}</b></div>
        <div><small>KOM</small><b>${s.kom ? fmtDuration(s.kom) : '—'}</b></div>
        <div class="seg-diff"><small>Écart</small><b>${diff || '—'}</b></div>
      </div>
    </div>`;
  }).join('');
}

/** Tes allures, calculées depuis ta meilleure course des 12 derniers mois. */
function pacesCard() {
  const ref = reference();
  if (!ref) {
    return `<div class="card"><p class="muted" style="margin:0">Aucune course de 5 km ou plus depuis un an. Saisis un record récent (avec sa date) dans la carte ci-dessus pour calculer tes allures.</p></div>`;
  }
  const SPLITS = { T: 1000, '10': 1000, I: 400, R: 200 };
  const rows = paceTable(ref.vdot).map((p) => {
    const val = p.pace ? fmtPace(p.pace) : `${fmtPace(p.from)}-${fmtPace(p.to)}`;
    const split = p.pace && SPLITS[p.key] ? ` · ${SPLITS[p.key]} m en ${splitTime(p.pace, SPLITS[p.key])}` : '';
    return `<div class="pace-row pace-${p.key === '10' ? 'X' : p.key}">
      <span class="pace-l">${p.label}</span>
      <span class="pace-v">${val}<small>/km</small></span>
      <span class="pace-u">${esc(p.use)}${split}</span>
    </div>`;
  }).join('');
  const preds = predictions(ref.vdot).map((p) => `<div><small>${p.label}</small><b>${fmtDuration(p.t)}</b><small>${fmtPace(p.pace)}/km</small></div>`).join('');
  return `<div class="card paces">
    <p class="pace-ref">D'après ton <b>${ref.label} en ${fmtDuration(ref.t)}</b> du ${fmtDate(ref.date)}</p>
    ${rows}
    <div class="pace-pred-h">Temps équivalents <small>(estimation, à entraînement adapté)</small></div>
    <div class="pace-pred">${preds}</div>
  </div>`;
}

function openPrEditor(rec) {
  const m = rec.manual;
  const html = `
    <h3>Record ${rec.label}</h3>
    <div class="sub">Saisis un record fait avant ta synchro Strava (ex. ta course de référence). Le meilleur entre ta saisie et Strava est affiché.</div>
    <div class="field"><div class="fl-l">Temps<small>mm:ss ou h:mm:ss</small></div><input type="text" inputmode="numeric" id="prT" placeholder="35:42" value="${m ? fmtDuration(m.t) : ''}"></div>
    <div class="field"><div class="fl-l">Date</div><input type="date" id="prD" value="${m ? m.date : ''}"></div>
    <div class="actions">
      ${m ? '<button class="btn" data-a="del">Effacer</button>' : ''}
      <button class="btn primary" data-a="save">Enregistrer</button>
    </div>`;
  openSheet(html, (a, _el, sh) => {
    if (a === 'del') { setManualPR(rec.key, null); sh.close(); return refresh(); }
    if (a === 'save') {
      const t = parseTime(document.getElementById('prT').value);
      const date = document.getElementById('prD').value;
      if (!t) return toast('Temps invalide (ex. 35:42)');
      setManualPR(rec.key, { t, date: date || null });
      sh.close();
      refresh();
    }
  });
}

export function render(el) {
  const recs = records(year);
  const segs = rankedSegments();
  const runs = [...state.activities.values()].filter((a) => a.run);
  const analysed = runs.filter((a) => a.detail).length;
  const withBE = runs.filter((a) => (a.bestEfforts || []).length).length;
  const names = [...new Set(runs.flatMap((a) => (a.bestEfforts || []).map((e) => e.name)))].slice(0, 8).join(", ");

  el.innerHTML = `
    <h1 class="page-h">Records & perfs</h1>
    ${syncCard()}
    <h2 class="section-title">Records (PR)</h2>
    ${recordsCard(recs)}
    <h2 class="section-title">Tes allures</h2>
    ${pacesCard()}
    <h2 class="section-title">Top 3 ${year}</h2>
    ${top3Card(recs)}
    <h2 class="section-title">Segments / KOM</h2>
    ${segmentsCard(segs)}
    <p class="hint">Records = « best efforts » Strava : ton meilleur temps sur la distance, y compris à l'intérieur d'une sortie plus longue.</p>
    ${runs.length ? `<p class="hint">Diagnostic : ${runs.length} courses · ${analysed} analysées · ${withBE} avec records Strava${names ? ` (${esc(names)})` : ''}</p>` : ''}
  `;

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'pr') return openPrEditor(recs.find((r) => r.key === b.dataset.key));
    if (b.dataset.act === 'sync') {
      const p = sync({ onProgress: (m) => { const s = document.querySelector('.sync-line span'); if (s) s.textContent = m; } });
      refresh();
      const r = await p;
      toast(r.error ? r.error : 'Synchro Strava terminée ✓');
      refresh();
    }
  });
}
