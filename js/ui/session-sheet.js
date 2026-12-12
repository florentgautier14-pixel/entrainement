// Actions sur une séance : faite, décaler, annuler, km, ajout.
import {
  markDone, markPlanned, cancelSession, restoreSession, moveSession, setKm, deleteSession,
  ensureWeek, addRun, addSundayLike, addRenfo, suggestedRenfo, setFeel, getSession, markWatch,
} from '../planner.js';
import { SUNDAY_VARIANTS } from '../data/program.js';
import { LETTERS } from '../data/renfo.js';
import { JOURS, fromKey, weekday, weekKeys, mondayOf, addDays, todayKey, fmtShort, fmtWeekRange, fmtKm } from '../dates.js';
import { openSheet, toast, refresh, esc, haptic } from './components.js';
import { canSendToWatch, sendToWatch } from '../health/watch.js';

const opt = (a, icon, label, cls = '') => `<button class="opt ${cls}" data-a="${a}"><span class="oi">${icon}</span>${label}</button>`;

/** Menu complet d'une séance (tap sur une séance dans la semaine). */
export function openActions(s) {
  const o = [];
  if (s.status === 'planned') o.push(opt('done', '✓', 'Marquer comme faite'));
  if (s.status === 'done') o.push(opt('undone', '↺', 'Marquer comme non faite'));
  if (s.kind === 'renfo' && s.status !== 'cancelled') o.push(opt('guide', '▶', 'Lancer en mode guidé'));
  if (s.status === 'planned' && canSendToWatch(s)) o.push(opt('watch', '⌚', s.watchAt ? 'Renvoyer sur ma montre (déjà envoyée)' : 'Envoyer sur ma montre'));
  if (s.kind === 'run' && s.status === 'done') o.push(opt('km', '📏', 'Modifier les km'));
  if (s.status === 'done') o.push(opt('feel', '🥵', s.rpe ? `Ressenti : ${s.rpe}/10${s.pain ? ` · douleur ${s.pain}` : ''}` : 'Noter le ressenti'));
  if (s.status !== 'cancelled') o.push(opt('move', '📅', 'Décaler à un autre jour…'));
  if (s.status === 'cancelled') o.push(opt('restore', '↩', 'Rétablir la séance'));
  else o.push(opt('cancel', '✕', 'Annuler la séance', 'danger'));
  if (s.source === 'manual' || s.source === 'strava') o.push(opt('delete', '🗑', 'Supprimer', 'danger'));

  const html = `<h3>${esc(s.title)}</h3><div class="sub">${fmtShort(s.date)} · ${esc(s.detail)}</div>${o.join('')}`;
  openSheet(html, (a, _el, sh) => {
    sh.close();
    if (a === 'done') doneFlow(s);
    else if (a === 'undone') { markPlanned(s.id); refresh(); }
    else if (a === 'guide') location.hash = `#/renfo/${s.renfo}`;
    else if (a === 'km') openKm(s, false);
    else if (a === 'feel') openFeel(s);
    else if (a === 'watch') {
      toast('Envoi vers Intervals.icu…');
      sendToWatch(s).then(() => {
        markWatch(s.id);
        toast('Séance envoyée ✓ Elle arrive sur ta montre à la prochaine synchro Garmin.', { ms: 7000 });
        refresh();
      }).catch((e) => toast(e.message, { ms: 7000 }));
    }
    else if (a === 'move') openMove(s);
    else if (a === 'cancel') cancelFlow(s);
    else if (a === 'restore') { restoreSession(s.id); refresh(); }
    else if (a === 'delete') {
      deleteSession(s.id);
      refresh();
      toast('Séance supprimée');
    }
  });
}

/** Coche une séance. Pour une course, on demande les km (pré-remplis). */
export function doneFlow(s) {
  haptic(20);
  if (s.kind === 'run') return openKm(s, true);
  markDone(s.id);
  refresh();
  toast('Bravo, séance faite 💪', { action: 'Annuler', onAction: () => { markPlanned(s.id); refresh(); } });
  openFeel(getSession(s.id));
}

export const PAIN_ZONES = ['mollet', 'genou', "tendon d'Achille", 'pied', 'hanche', 'ischio', 'dos', 'épaule'];
const RPE_LABEL = { 1: 'Très facile', 3: 'Facile', 5: 'Moyen', 7: 'Dur', 9: 'Très dur', 10: 'Maximal' };

/** Ressenti après une séance : effort perçu 1-10 + douleur éventuelle (pour le coach et le feu du jour). */
export function openFeel(s) {
  if (!s) return;
  let rpe = s.rpe || null;
  let pain = s.pain || null;
  const html = () => `<h3>Comment c'était ?</h3>
    <div class="sub">${esc(s.title)} · effort ressenti de 1 (très facile) à 10 (maximal)</div>
    <div class="rpe">${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<button data-a="rpe" data-v="${n}" class="r${n} ${n === rpe ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="rpe-l">${rpe ? `${rpe}/10 · ${RPE_LABEL[Object.keys(RPE_LABEL).map(Number).filter((k) => k <= rpe).pop()]}` : '&nbsp;'}</div>
    <div class="grid-label">Une douleur ?</div>
    <div class="chips pain">${['aucune', ...PAIN_ZONES].map((z) => `<button data-a="pain" data-v="${esc(z)}" class="${(pain || 'aucune') === z ? 'on' : ''}">${esc(z)}</button>`).join('')}</div>
    <div class="actions"><button class="btn" data-a="skip">Plus tard</button><button class="btn primary" data-a="ok" ${rpe ? '' : 'disabled'}>✓ Enregistrer</button></div>`;
  openSheet(html(), (a, el, sh) => {
    if (a === 'rpe') rpe = Number(el.dataset.v);
    else if (a === 'pain') pain = el.dataset.v === 'aucune' ? null : el.dataset.v;
    else if (a === 'skip') return sh.close();
    else if (a === 'ok') {
      sh.close();
      setFeel(s.id, { rpe, pain });
      refresh();
      return toast(pain ? `Noté : ${rpe}/10, douleur ${pain}. Le coach en tiendra compte.` : `Ressenti noté : ${rpe}/10`);
    }
    haptic(8);
    sh.set(html());
  });
}

export function cancelFlow(s) {
  cancelSession(s.id);
  refresh();
  toast('Séance annulée', { action: 'Rétablir', onAction: () => { restoreSession(s.id); refresh(); } });
}

export function openKm(s, marking) {
  let km = Number(s.km) || 8;
  const html = () => `
    <h3>${marking ? 'Bien joué ! 🏃' : 'Distance'}</h3>
    <div class="sub">Distance courue. Strava la remplira tout seul dans la v2.</div>
    <div class="km-edit">
      <button data-a="minus" aria-label="Moins 0,5 km">−</button>
      <div class="val">${fmtKm(km)}<small> km</small></div>
      <button data-a="plus" aria-label="Plus 0,5 km">+</button>
    </div>
    <div class="chips">${[5, 8, 10, 12, 15, 21].map((v) => `<button data-a="set" data-v="${v}">${v}</button>`).join('')}</div>
    <button class="btn primary full" data-a="ok">✓ Valider</button>`;

  openSheet(html(), (a, el, sh) => {
    if (a === 'minus') km = Math.max(0, km - 0.5);
    else if (a === 'plus') km += 0.5;
    else if (a === 'set') km = Number(el.dataset.v);
    else if (a === 'ok') {
      sh.close();
      if (marking) {
        markDone(s.id, { km });
        toast(`Séance faite · ${fmtKm(km)} km`, { action: 'Annuler', onAction: () => { markPlanned(s.id); refresh(); } });
        refresh();
        return openFeel(getSession(s.id));
      } else {
        setKm(s.id, km);
      }
      refresh();
      return;
    }
    sh.set(html());
  });
}

function dayGrid(mon, s) {
  const today = todayKey();
  return `<div class="day-grid ${s.kind}">${weekKeys(mon).map((k) => `
    <button data-a="to" data-d="${k}" class="${k === s.date ? 'cur' : ''} ${k === today ? 'today' : ''}">
      <span>${JOURS[weekday(k) - 1]}</span><b>${fromKey(k).getDate()}</b>
    </button>`).join('')}</div>`;
}

export function openMove(s) {
  const mon = mondayOf(s.date);
  const html = `
    <h3>Décaler « ${esc(s.title)} »</h3>
    <div class="sub">Actuellement : ${fmtShort(s.date)}</div>
    <div class="grid-label">Semaine du ${fmtWeekRange(mon)}</div>
    ${dayGrid(mon, s)}
    <div class="grid-label">Semaine du ${fmtWeekRange(addDays(mon, 7))}</div>
    ${dayGrid(addDays(mon, 7), s)}
    <div style="height:10px"></div>
    ${opt('cancel', '✕', 'Plutôt annuler la séance', 'danger')}`;

  openSheet(html, (a, el, sh) => {
    sh.close();
    if (a === 'cancel') return cancelFlow(s);
    const d = el.dataset.d;
    if (!d || d === s.date) return;
    ensureWeek(mondayOf(d));
    moveSession(s.id, d);
    haptic(15);
    refresh();
    toast(`Décalée au ${fmtShort(d)}`, { action: 'Annuler', onAction: () => { moveSession(s.id, s.date); refresh(); } });
  });
}

/** Ajouter une séance sur un jour donné. */
export function openAdd(date) {
  const html = `
    <h3>Ajouter une séance</h3>
    <div class="sub">${fmtShort(date)}</div>
    ${opt('run', '🏃', 'Footing')}
    ${opt('solo', '☀️', SUNDAY_VARIANTS.solo.title)}
    ${opt('groupe', '👥', SUNDAY_VARIANTS.groupe.title)}
    <div class="grid-label">Renfo</div>
    <div class="letters">${LETTERS.map((l) => `<button data-a="renfo" data-l="${l}">${l}</button>`).join('')}</div>`;

  openSheet(html, (a, el, sh) => {
    sh.close();
    if (a === 'run') addRun(date);
    else if (a === 'solo' || a === 'groupe') addSundayLike(date, a);
    else if (a === 'renfo') addRenfo(date, el.dataset.l || suggestedRenfo(date));
    refresh();
    toast('Séance ajoutée');
  });
}
