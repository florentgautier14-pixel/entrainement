// Coach : analyses de Claude (chaque sortie running / vélo) et bilan de progression.
import { fmtShort, fmtKm } from '../dates.js';
import { isPaired, getServer, getInsights, fetchInsights, markInsightsSeen, requestReview, requestAnalyze, askCoach } from '../server.js';
import { syncCoach } from '../coach-context.js';
import { esc, refresh, toast, ICON_COACH } from '../ui/components.js';

/** Mini rendu Markdown sûr (titres ##, puces -, gras **), texte échappé d'abord. */
export function md(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = [];
  let list = false;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const bullet = /^[-•*]\s+/.test(line);
    if (list && !bullet) { out.push('</ul>'); list = false; }
    if (!line) continue;
    if (/^#{1,4}\s/.test(line)) out.push(`<h4>${inline(line.replace(/^#{1,4}\s+/, ''))}</h4>`);
    else if (bullet) {
      if (!list) { out.push('<ul>'); list = true; }
      out.push(`<li>${inline(line.replace(/^[-•*]\s+/, ''))}</li>`);
    } else out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}

const SPORT_ICON = (s) => (/Ride/.test(s || '') ? '🚴' : '🏃');

function insightCard(i) {
  if (i.type === 'qa') {
    return `<article class="card coach-qa">
      <div class="qa-q"><span>🙋</span><p>${esc(i.question)}</p><small>${fmtShort(i.date)}</small></div>
      <p class="ca-headline">${esc(i.headline)}</p>
      <div class="md">${md(i.body)}</div>
    </article>`;
  }
  if (i.type === 'review') {
    return `<article class="card coach-review">
      <div class="cr-head"><span class="cr-ico">${ICON_COACH}</span><div><b>${esc(i.title)}</b><small>${fmtShort(i.date)}</small></div></div>
      <p class="cr-headline">${esc(i.headline)}</p>
      <div class="md">${md(i.body)}</div>
    </article>`;
  }
  return `<article class="card coach-act">
    <div class="ca-head"><span class="ca-ico">${SPORT_ICON(i.sport)}</span>
      <div class="ca-t"><b>${esc(i.title)}</b><small>${fmtShort(i.date)}${i.km ? ` · ${fmtKm(i.km)} km` : ''}</small></div>
    </div>
    <p class="ca-headline">${esc(i.headline)}</p>
    <div class="md">${md(i.body)}</div>
  </article>`;
}

let busy = '';
let draft = '';
let lastFetch = 0;

export function render(el) {
  // Récupère les dernières analyses en arrière-plan (au plus une fois par minute).
  if (isPaired() && Date.now() - lastFetch > 60000) {
    lastFetch = Date.now();
    fetchInsights().then(refresh).catch(() => {});
  }
  const list = getInsights();
  const reviews = list.filter((i) => i.type === 'review');
  const acts = list.filter((i) => i.type === 'activity');
  const qas = list.filter((i) => i.type === 'qa');
  markInsightsSeen();

  el.innerHTML = `
    <div class="wk-head">
      <a class="icon-btn" href="#/" aria-label="Retour">‹</a>
      <div class="wk-title"><h1 class="brand">Coach Claudia</h1><small>Analyses par Claude</small></div>
      ${isPaired() ? '<button class="icon-btn" data-act="reload" aria-label="Actualiser">↻</button>' : '<span style="width:42px"></span>'}
    </div>
    ${isPaired() && !getServer().claudeApi ? `<p class="hint" style="margin:0 4px 12px">🧠 Analyses rédigées par ta routine Claude (abonnement), deux fois par jour, et bilan chaque dimanche soir. Une notification arrive à chaque nouvelle analyse.</p>` : ''}
    ${isPaired() && getServer().claudeApi ? `
      <div class="actions" style="margin:0 0 12px">
        <button class="btn" data-act="review" ${busy ? 'disabled' : ''}>${busy === 'review' ? '⏳ Bilan en cours…' : '🧠 Bilan maintenant'}</button>
        <button class="btn" data-act="analyze" ${busy ? 'disabled' : ''}>${busy === 'analyze' ? '⏳ Analyse…' : '🏃 Dernière sortie'}</button>
      </div>` : isPaired() ? '' : `
      <a class="card connect-card" href="#/reglages"><div class="sess-ico" style="color:var(--gold)">${ICON_COACH}</div><div class="sess-main"><b>Relie le serveur</b><div class="sess-detail">Réglages → Serveur : analyses de Claude après chaque sortie, bilan du dimanche, notifications.</div></div></a>`}
    ${isPaired() && getServer().claudeApi ? `
      <div class="card ask-card">
        <textarea id="askQ" rows="2" placeholder="Pose une question au coach : « Je cours un trail dimanche, j'adapte comment ma semaine ? »">${esc(draft)}</textarea>
        <button class="btn flame full" data-act="ask" ${busy ? 'disabled' : ''}>${busy === 'ask' ? '⏳ Le coach réfléchit… (≈ 30 s)' : '💬 Demander'}</button>
      </div>
      ${qas.slice(0, 3).map(insightCard).join('')}` : ''}
    ${reviews[0] ? `<h2 class="section-title">Dernier bilan</h2>${insightCard(reviews[0])}` : ''}
    ${acts.length ? `<h2 class="section-title">Sorties analysées</h2>${acts.slice(0, 20).map(insightCard).join('')}` : ''}
    ${reviews.length > 1 ? `<h2 class="section-title">Bilans précédents</h2>${reviews.slice(1, 6).map(insightCard).join('')}` : ''}
    ${!list.length && isPaired() ? '<div class="card placeholder"><div class="big">🏃</div><p>Pas encore d’analyse. Ta prochaine sortie sera analysée automatiquement, et le bilan arrive chaque dimanche soir.</p></div>' : ''}
  `;

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || busy) return;
    const act = b.dataset.act;
    try {
      if (act === 'reload') { await syncCoach({ force: true }); await fetchInsights(); return refresh(); }
      if (act === 'ask') {
        draft = el.querySelector('#askQ').value;
        if (draft.trim().length < 3) return toast('Écris ta question d’abord.');
      }
      busy = act;
      refresh();
      if (act === 'review') { await syncCoach({ force: true }); await requestReview(); }
      if (act === 'analyze') await requestAnalyze();
      if (act === 'ask') { await syncCoach({ force: true }); await askCoach(draft.trim()); draft = ''; }
      await fetchInsights();
      toast(act === 'review' ? 'Bilan prêt ✓' : act === 'ask' ? 'Réponse du coach ✓' : 'Analyse prête ✓');
    } catch (err) {
      toast(err.message, { ms: 6000 });
    } finally {
      busy = '';
      refresh();
    }
  });
}
