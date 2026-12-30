// Liste des séances de renfo A → E.
import { state } from '../db.js';
import { todayKey, fmtDuration, fmtDayMonth } from '../dates.js';
import { RENFO, LETTERS, sessionDuration, exerciseSummary, repExercises } from '../data/renfo.js';
import { progressSummary } from '../renfo-progress.js';
import { suggestedRenfo } from '../planner.js';

function lastDone(letter) {
  const logs = state.logs.filter((l) => l.letter === letter).sort((a, b) => (a.date < b.date ? 1 : -1));
  return logs[0] ? logs[0].date : null;
}

/** « Dips 12 (+3 en 3 mois) · Pompes 15 » : progression des exercices en répétitions. */
function progLine(letter, today) {
  const parts = repExercises(letter).map((x) => {
    const p = progressSummary(x.ex, today);
    if (!p) return null;
    const name = x.name.replace(' sur chaise romaine', '').replace(' suspendu', '').replace(/\s*\(.*\)/, '');
    return `${name} <b>${p.last}</b>${p.delta > 0 ? ` <span class="up">+${p.delta}</span>` : ''}`;
  }).filter(Boolean);
  return parts.length ? `<div class="rc-prog">📈 ${parts.join(' · ')}</div>` : '';
}

export function render(el) {
  const today = todayKey();
  const sugg = suggestedRenfo(today);
  const count = state.logs.length;

  el.innerHTML = `
    <a class="btn link" href="#/defi">‹ Défi</a>
    <h1 class="page-h">Renfo matin</h1>
    <p class="page-sub">Chaque séance commence par tes pompes et tractions du jour, d’une traite. Chaise romaine + tapis · zéro haltère · optionnel — si la journée est chargée, on saute sans culpabiliser.${count ? ` · ${count} séance${count > 1 ? 's' : ''} guidée${count > 1 ? 's' : ''} au compteur` : ''}</p>
    ${LETTERS.map((l) => {
      const r = RENFO[l];
      const dur = sessionDuration(l);
      const last = lastDone(l);
      return `<a class="card renfo-card ${l === sugg ? 'suggest' : ''}" href="#/renfo/${l}">
        <div class="letter">${l}</div>
        <div class="rc-main">
          <b>${r.title}</b>${l === sugg ? ' <span class="tag c renfo">du jour</span>' : ''}
          <div class="rc-focus">${r.focus}</div>
          <div class="ex">${exerciseSummary(l)}</div>
          ${progLine(l, today)}
        </div>
        <div class="dur">⏱ ${fmtDuration(dur)}<small>${last ? `fait le ${fmtDayMonth(last)}` : 'jamais faite'}</small></div>
      </a>`;
    }).join('')}
    <p class="hint">Mode guidé : animation, compte à rebours par exercice et global, bip + vibration, passage automatique. Écran maintenu allumé pendant la séance.</p>
  `;
}
