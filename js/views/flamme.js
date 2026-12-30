// Page « Défi » (v6.3 « La Flamme », renommée en v6.4) : la série pompes + tractions en cours, le prochain palier, le chemin parcouru et la suite.
import { todayKey, addDays, mondayOf, weekKeys, fmtDayMonth, fmtShort, JOURS } from '../dates.js';
import { PUSHUPS, lastWeekBest, allTimeBestPullups } from '../data/daily.js';
import { LADDERS, currentVariant, moveLevel } from '../data/variants.js';
import { currentStreak, dayValidated, getDaily, updateDaily } from '../streak.js';
import { challenge, totals, weeklyPullups } from '../challenge.js';
import { esc, refresh, haptic, toast, ICON_FLAME, ICON_RENFO } from '../ui/components.js';
import { chart, attachTooltips } from '../ui/chart.js';

const nf = (n) => n.toLocaleString('fr-FR');
const pl = (n, w) => `${nf(n)} ${w}${n > 1 ? 's' : ''}`;
/** Date avec l'année si ce n'est pas celle en cours. */
const when = (k, today) => `${fmtDayMonth(k)}${k.slice(0, 4) === today.slice(0, 4) ? '' : ` ${k.slice(0, 4)}`}`;

function hero(c, today) {
  const { count, next, todayOk } = c;
  const left = next.n - count;
  const R = 88;
  const C = 2 * Math.PI * R;
  const on = Math.min(1, count / next.n) * C;
  let line;
  if (!count) line = c.pastBest ? `Ton record : ${pl(c.pastBest, 'jour')}. On repart pour le battre ?` : '20 pompes et 1 traction suffisent pour la lancer.';
  else line = `Commencée le ${when(c.start, today)}${c.isRecord ? '' : ` · record ${c.pastBest} j`}`;
  return `<section class="card fl-hero ${count ? 'lit' : ''}">
    <div class="fl-ring">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle class="fl-track" cx="100" cy="100" r="${R}"/>
        ${count ? `<circle class="fl-arc" cx="100" cy="100" r="${R}" stroke-dasharray="${on.toFixed(1)} ${C.toFixed(1)}"/>` : ''}
      </svg>
      <div class="fl-num">${ICON_FLAME}<b>${count}</b><small>${count > 1 ? 'jours' : 'jour'} d’affilée</small></div>
    </div>
    ${c.isRecord && c.pastBest ? '<span class="tag fl-rec">🏆 Ta plus longue série</span>' : ''}
    <p class="fl-line">${line}</p>
    <div class="fl-next">
      <span>Prochain objectif</span>
      <b>${next.icon} ${next.n} jours</b>
      <small>${esc(next.label)} · ${left === 1 ? (todayOk ? 'c’est demain !' : 'c’est aujourd’hui !') : `plus que ${left} jours, le ${when(next.date, today)}`}</small>
    </div>
  </section>`;
}

function todayBox(c, today) {
  const d = getDaily(today);
  const pulls = d.pullups || 0;
  const lw = lastWeekBest(today);
  const vp = currentVariant('push', today);
  const vt = currentVariant('pull', today);
  let msg;
  if (c.todayOk) msg = `✓ C’est fait. Rendez-vous demain pour le jour ${c.count + 1}.`;
  else if (d.pushups) msg = 'Encore 1 traction pour valider la journée.';
  else if (pulls) msg = 'Encore les pompes pour valider la journée.';
  else msg = c.count ? `À faire avant minuit pour passer à ${c.count + 1}.` : 'Jour 1 : c’est maintenant.';
  return `<h2 class="section-title">Aujourd’hui</h2>
    <div class="card j-rt">
      <button class="rt-push ${d.pushups ? 'on' : ''}" data-act="pushups" aria-pressed="${!!d.pushups}">
        <span class="rt-box">${d.pushups ? '✓' : ''}</span><span class="rt-txt"><b>${PUSHUPS} pompes</b><small>dont ${vp.dose} : ${vp.title.toLowerCase()}</small></span>
      </button>
      <div class="rt-pull ${pulls ? 'on' : ''}">
        <span class="rt-txt"><b>Tractions</b><small>${lw ? `vise ${lw + 1}, ` : ''}dont ${vt.dose} : ${vt.title.toLowerCase()}</small></span>
        <div class="stepper sm">
          <button data-act="pull-" aria-label="Moins une traction">−</button>
          <span class="val">${pulls}</span>
          <button data-act="pull+" aria-label="Plus une traction">+</button>
        </div>
      </div>
      <div class="j-rt-msg ${c.todayOk ? 'ok' : ''}">${msg}</div>
    </div>`;
}

function path(c, today) {
  const done = c.reached.slice(-2);
  const row = (g, cls, right) => `<li class="${cls}">
    <span class="fp-n">${g.n}</span>
    <div class="fp-main"><b>${cls === 'done' ? '' : `${g.icon} `}${esc(g.label)}</b><small>${right}</small></div>
  </li>`;
  return `<h2 class="section-title">Les objectifs à venir</h2>
    <div class="card"><ol class="fl-path">
      ${done.map((g) => row(g, 'done', `✓ atteint le ${when(g.date, today)}`)).join('')}
      ${c.coming.map((g, i) => row(g, i ? '' : 'next', `${when(g.date, today)} · ${nf(g.n * PUSHUPS)} pompes sur la série`)).join('')}
    </ol></div>
    <p class="hint">Dates calculées si tu ne rates aucun jour.</p>`;
}

const openLists = new Set(); // listes de niveaux dépliées (gardées ouvertes au rafraîchissement)

/** Défi dans le défi : une variante plus dure, glissée à petite dose dans la routine. */
function levelCard(kind, today) {
  const L = LADDERS[kind];
  const v = currentVariant(kind, today);
  const best = kind === 'pull' ? allTimeBestPullups() : 0;
  const dose = kind === 'push'
    ? (v.dose >= PUSHUPS ? `tes ${PUSHUPS} pompes` : `${v.dose} de tes ${PUSHUPS} pompes`)
    : (v.dose > 1 ? `${v.dose} de tes tractions` : '1 de tes tractions');
  return `<div class="card fl-lvl">
    <div class="ll-top"><span>${L.name}${best ? ` · max ${best} par jour` : ''}</span><span>Niveau ${v.i + 1} sur ${v.total}</span></div>
    <div class="ll-dots" aria-hidden="true">${L.levels.map((_, i) => `<i class="${i < v.i ? 'done' : i === v.i ? 'cur' : ''}"></i>`).join('')}</div>
    <b class="ll-name">${v.title}</b>
    <p class="ll-cue">${v.cue}</p>
    <div class="ll-dose"><b>Cette semaine : ${dose} par jour</b><small>Le reste comme d’habitude.</small></div>
    ${v.next ? `<button class="btn full" data-act="lvl+" data-kind="${kind}">J’en fais ${v.goal} propres d’affilée</button>
    <small class="ll-next">Débloque : ${v.next.title.toLowerCase()}</small>` : `<small class="ll-next">Dernier niveau. Objectif : ${v.goal} propres d’affilée.</small>`}
    <details data-kind="${kind}" ${openLists.has(kind) ? 'open' : ''}>
      <summary>Voir les ${v.total} niveaux</summary>
      <ol>${L.levels.map((x, i) => `<li class="${i < v.i ? 'done' : i === v.i ? 'cur' : ''}"><b>${x.title}</b><small>${i < v.i ? (v.done[x.id] ? `✓ réussi le ${when(v.done[x.id], today)}` : '✓ acquis') : x.cue}</small></li>`).join('')}</ol>
      ${v.i ? `<button class="btn link" data-act="lvl-" data-kind="${kind}">‹ Trop dur, revenir au niveau ${v.i}</button>` : ''}
    </details>
  </div>`;
}

function levels(today) {
  return `<h2 class="section-title">Le défi dans le défi</h2>
    ${levelCard('push', today)}
    ${levelCard('pull', today)}
    <p class="hint">La série compte pareil, avec ou sans variante. Si un coude ou une épaule tire, reste aux classiques.</p>`;
}

/** Six dernières semaines, une case par jour (nombre = tractions du jour). */
function grid(today) {
  const mon = mondayOf(today);
  const rows = Array.from({ length: 6 }, (_, i) => addDays(mon, (i - 5) * 7));
  while (rows.length > 2 && !weekKeys(rows[0]).some(dayValidated)) rows.shift();
  return `<div class="fl-grid" role="img" aria-label="Jours validés des ${rows.length} dernières semaines">
    <span></span>${JOURS.map((j) => `<span class="flg-h">${j[0]}</span>`).join('')}
    ${rows.map((m) => `<span class="flg-w">${fmtDayMonth(m)}</span>${weekKeys(m).map((k) => {
      const ok = dayValidated(k);
      const p = getDaily(k).pullups || 0;
      const cls = ok ? 'on' : k > today ? 'future' : k === today ? 'today' : '';
      return `<i class="${cls}" title="${fmtShort(k)}">${ok ? p || '✓' : ''}</i>`;
    }).join('')}`).join('')}
  </div>
  <p class="hint fl-key">Case dorée = jour validé, chiffre = tractions. <a href="#/journal">Un oubli ? Corrige-le dans le Journal ›</a></p>`;
}

function streakBars(c, today) {
  const list = [...c.past].sort((a, b) => b.count - a.count).slice(0, 4).filter((s) => s.count > 1);
  if (!list.length) return '';
  const cur = c.count ? [{ from: c.start, to: today, count: c.count, cur: true }] : [];
  const max = Math.max(c.count, list[0].count);
  return `<div class="grid-label">Tes plus longues séries</div>
    ${[...cur, ...list].sort((a, b) => b.count - a.count).map((s) => `<div class="fl-bar ${s.cur ? 'cur' : ''}">
      <small>${s.cur ? `En cours, depuis le ${when(s.from, today)}` : `${when(s.from, today)} – ${when(s.to, today)}`}</small>
      <div><i style="width:${Math.max(3, (s.count / max) * 82).toFixed(0)}%"></i><b>${s.count} j</b></div>
    </div>`).join('')}`;
}

export function render(el) {
  const today = todayKey();
  const c = challenge(today);
  const t = totals();
  const weeks = weeklyPullups(today);
  const ch = weeks.length > 1 ? chart({
    points: weeks, from: weeks[0].date, to: addDays(weeks[weeks.length - 1].date, 6), step: 7, bars: true,
    color: 'var(--flame)', height: 120, fmt: (v) => pl(Math.round(v), 'traction'), axisFmt: (v) => String(Math.round(v)),
  }) : null;

  el.innerHTML = `
    <h1 class="brand fl-title">Défi</h1>
    <p class="page-sub">${PUSHUPS} pompes et des tractions, tous les jours.</p>
    ${hero(c, today)}
    ${todayBox(c, today)}
    ${levels(today)}
    ${path(c, today)}
    ${t.days ? `<h2 class="section-title">Le chemin parcouru</h2>
    <div class="stats3">
      <div class="card"><small>Pompes</small><b>${nf(t.push)}</b></div>
      <div class="card"><small>Tractions</small><b>${nf(t.pulls)}</b></div>
      <div class="card"><small>Jours validés</small><b>${nf(t.days)}</b></div>
    </div>
    <div class="card fl-past">
      ${grid(today)}
      ${streakBars(c, today)}
      ${ch ? `<div class="grid-label">Tractions par semaine</div>${ch.html}` : ''}
    </div>` : ''}
    <a class="card fl-renfo" href="#/renfo"><span class="tr-ico renfo">${ICON_RENFO}</span><span><b>Séances de renfo A à E</b><small>Mode guidé et progression</small></span><span class="muted">›</span></a>
  `;
  el.querySelectorAll('.fl-lvl details').forEach((d) => d.addEventListener('toggle', () => openLists[d.open ? 'add' : 'delete'](d.dataset.kind)));
  if (ch) attachTooltips(el, [ch.data]);

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const wasOk = currentStreak(today).todayOk;
    const d = getDaily(today);
    const act = b.dataset.act;
    if (act === 'lvl+' || act === 'lvl-') {
      const { kind } = b.dataset;
      const up = act === 'lvl+';
      moveLevel(kind, up ? 1 : -1, today);
      const v = currentVariant(kind, today);
      haptic(up ? [30, 60, 30] : 10);
      toast(`${up ? '💪 Niveau débloqué' : 'Retour au niveau'} : ${v.title.toLowerCase()}`, up ? { action: 'Annuler', onAction: () => { moveLevel(kind, -1, today); refresh(); }, ms: 6000 } : {});
      return refresh();
    }
    if (act === 'pushups') updateDaily(today, { pushups: !d.pushups });
    else updateDaily(today, { pullups: Math.max(0, (d.pullups || 0) + (act === 'pull+' ? 1 : -1)) });
    haptic(10);
    const now = challenge(today);
    if (!wasOk && now.todayOk) {
      haptic([30, 60, 30]);
      const hit = now.reached.find((g) => g.n === now.count);
      toast(hit ? `🏆 Objectif ${hit.n} jours atteint !` : `🔥 ${pl(now.count, 'jour')} d’affilée ! Plus que ${now.next.n - now.count} avant le prochain objectif.`);
    }
    refresh();
  });
}
