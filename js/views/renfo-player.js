// Renfo guidé : animation, compte à rebours par étape + global, bip, vibration,
// passage automatique, écran maintenu allumé.
import { getMeta, setMeta, addLog } from '../db.js';
import { todayKey, fmtDuration, mondayOf } from '../dates.js';
import { RENFO, buildSteps, totalDuration, blockLines, repExercises } from '../data/renfo.js';
import { lastReps, nextTarget } from '../renfo-progress.js';
import { phaseInfo } from '../data/daily.js';
import { completeRenfo, suggestedRenfo, ensureWeek, sessionsOn } from '../planner.js';
import { createFigure } from '../ui/figures.js';
import { esc, haptic, toast, openSheet } from '../ui/components.js';
import { openFeel } from '../ui/session-sheet.js';

const RING_C = 2 * Math.PI * 52;

// ---------- Son ----------
let audioCtx = null;
function beep(freq = 880, dur = 0.12, vol = 0.25, delay = 0) {
  if (!getMeta('sound', true)) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch { /* pas d'audio */ }
}
const sigWorkEnd = () => { beep(660, 0.15); beep(990, 0.35, 0.3, 0.18); haptic([200, 100, 200]); };
const sigGo = () => { beep(990, 0.45, 0.3); haptic(400); };
const sigTick = () => beep(880, 0.07, 0.15);

// ---------- Annonces vocales (synthèse vocale du téléphone) ----------
const voiceOn = () => getMeta('sound', true) && getMeta('voice', true) && 'speechSynthesis' in window;
let voiceTimer = 0;
function say(text, delay = 450) {
  if (!voiceOn() || !text) return;
  clearTimeout(voiceTimer);
  voiceTimer = setTimeout(() => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      u.rate = 1.05;
      const v = speechSynthesis.getVoices().find((x) => /^fr/i.test(x.lang));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch { /* pas de voix */ }
  }, delay);
}
function hush() {
  clearTimeout(voiceTimer);
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* ignore */ }
}
/** « Série 2/3 · côté gauche » → « série 2 sur 3, côté gauche » ; « 12-15 reps » → « 12 à 15 répétitions ». */
const spoken = (t) => String(t || '')
  .replace(/(\d+)\/(\d+)/g, '$1 sur $2')
  .replace(/(\d+)\s*-\s*(\d+)/g, '$1 à $2')
  .replace(/\breps?\b/g, 'répétitions')
  .replace(/\s*·\s*/g, ', ')
  .replace(/\s*—\s*/g, ', ');

// ---------- Écran allumé ----------
let wakeLock = null;
async function lockScreen() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* refusé */ }
}
function unlockScreen() {
  try { if (wakeLock) wakeLock.release(); } catch { /* ignore */ }
  wakeLock = null;
}

// ---------- Phase visible de loin : tout l'écran change de couleur ----------
const PHASES = { prep: 'PRÊT ?', work: 'ACTION', rest: 'REPOS' };
function setPhase(p, paused = false) {
  const b = document.body;
  Object.keys(PHASES).forEach((k) => b.classList.toggle(`ph-${k}`, k === p));
  b.classList.toggle('ph-pause', !!p && paused);
  const banner = document.getElementById('phase');
  if (banner) banner.textContent = p ? (paused ? 'PAUSE' : PHASES[p]) : '';
}

export function render(el, letter) {
  letter = (letter || '').toUpperCase();
  // Raccourci de l'icône « Renfo du jour » : #/renfo/jour → la séance prévue aujourd'hui.
  if (letter === 'JOUR') {
    const t = todayKey();
    ensureWeek(mondayOf(t));
    const planned = sessionsOn(t).find((s) => s.kind === 'renfo' && s.status === 'planned' && s.renfo);
    location.replace(`#/renfo/${planned ? planned.renfo : suggestedRenfo(t)}`);
    return;
  }
  const def = RENFO[letter];
  if (!def) { location.hash = '#/renfo'; return; }

  const today = todayKey();
  const ph = phaseInfo(getMeta('pullStart', today), today);
  const opts = { pullTarget: ph.player };
  const steps = buildSteps(letter, opts);
  const total = totalDuration(steps);

  let mode = 'ready';   // ready | countin | run | pause | done
  let i = 0;            // étape courante
  let stepEnd = 0;      // horodatage (ms) de fin de l'étape courante
  let pausedLeft = 0;
  let lastTickSec = null;
  let startedAt = 0;
  let timer = 0;
  let fig = null;
  let previews = [];      // figures de l'aperçu (écran de départ)

  const remainAfter = (idx) => steps.slice(idx + 1).reduce((a, s) => a + s.duration, 0);
  const lastWork = steps.map((s) => s.kind).lastIndexOf('work');

  /** Annonce vocale du début de l'étape courante. */
  function announce() {
    const s = steps[i];
    if (s.kind === 'rest') {
      say(`Repos, ${s.duration} secondes.${s.nextWork ? ` Ensuite : ${s.nextWork.name}.` : ''}`);
    } else {
      say(`${i === lastWork ? 'Dernière série ! ' : ''}${s.name}. ${spoken(s.sub)}.${s.timed ? ` ${s.duration} secondes.` : s.target ? ` ${spoken(s.target)}.` : ''}`);
    }
  }

  // ---------- Écrans ----------
  function shell(inner) {
    if (fig) { fig.stop(); fig = null; }
    previews.forEach((p) => p.stop());
    previews = [];
    el.innerHTML = `<div class="player">
      <div class="pl-top">
        <button class="icon-btn" data-act="close" aria-label="Quitter">✕</button>
        <div class="pl-title">Séance ${letter}<br>${esc(def.title)}</div>
        <button class="icon-btn sound-btn ${getMeta('sound', true) ? '' : 'off'}" data-act="sound" aria-label="Son">🔊</button>
        <div class="pl-global"><small>Reste</small><b id="g">${fmtDuration(total)}</b></div>
      </div>
      <div class="pl-progress"><i id="prog"></i></div>
      ${inner}
    </div>`;
  }

  /** Écran de départ : aperçu animé de tous les exercices de la séance. */
  function showReady() {
    const lines = blockLines(letter, opts);
    shell(`<div class="pl-ready">
      <h2>${esc(def.title)}</h2>
      <div class="muted">${esc(def.focus)} · ⏱ ${fmtDuration(total)} · ${steps.filter((s) => s.kind === 'work').length} séries</div>
      <div class="ex-grid">${lines.map((l, n) => `
        <div class="ex-card">
          <div class="ex-fig"></div>
          <b>${n + 1}. ${esc(l.name)}</b>
          <span class="ex-what">${esc(l.what)}</span>
          ${!l.timed && lastReps(l.ex) ? `<span class="ex-last">Dernière fois ${lastReps(l.ex)} · vise <b>${nextTarget(l.ex)}</b></span>` : ''}
          <small>${esc(l.cue || '')}</small>
        </div>`).join('')}
      </div>
      <div class="pl-sticky"><button class="btn accent renfo pl-big" data-act="start">▶ Démarrer</button></div>
    </div>`);
    el.querySelectorAll('.ex-fig').forEach((c, n) => {
      const f = createFigure(c);
      f.set(lines[n].fig);
      previews.push(f);
    });
  }

  function showStage() {
    shell(`
      <div class="pl-stage" id="stage">
        <div class="pl-phase" id="phase" aria-live="polite"></div>
        <div class="pl-fig" id="fig"></div>
        <div class="pl-name" id="name"></div>
        <div class="pl-sub" id="sub"></div>
        <div class="pl-target" id="target"></div>
        <div class="ring">
          <svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" id="ring" cx="60" cy="60" r="52" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg>
          <div class="ring-num" id="num"></div>
        </div>
        <div class="pl-cue" id="cue"></div>
      </div>
      <div class="pl-next" id="next"></div>
      <div class="pl-controls">
        <button class="icon-btn" data-act="prev" aria-label="Étape précédente">⏮</button>
        <button class="btn pl-pause big" data-act="pause" id="pauseBtn">⏸ Pause</button>
        <button class="btn primary big" data-act="next" id="mainBtn">Fini ✓</button>
      </div>
      <button class="btn link full pl-stop" data-act="close">⏹ Terminer la séance plus tôt</button>`);
    fig = createFigure(el.querySelector('#fig'));
  }

  function showCountIn(n) {
    const stage = el.querySelector('#stage');
    if (!stage) return;
    setPhase('prep');
    el.querySelector('#name').textContent = 'Prépare-toi';
    el.querySelector('#sub').textContent = `${steps[0].name} · ${steps[0].sub}`;
    el.querySelector('#target').textContent = steps[0].target;
    el.querySelector('#num').textContent = n;
    el.querySelector('#cue').textContent = steps[0].cue || '';
    el.querySelector('#next').textContent = '';
    fig.set(steps[0].fig);
  }

  function paintStep() {
    const s = steps[i];
    const stage = el.querySelector('#stage');
    if (!stage) return;
    const rest = s.kind === 'rest';
    stage.classList.toggle('rest', rest);
    setPhase(rest ? 'rest' : 'work', mode === 'pause');
    el.querySelector('#name').textContent = rest ? s.name : s.name;
    el.querySelector('#sub').textContent = rest ? (s.nextWork ? `Ensuite : ${s.nextWork.name}` : '') : s.sub;
    el.querySelector('#target').textContent = rest ? (s.nextWork ? `${s.nextWork.sub} · ${s.nextWork.target}` : '') : s.target;
    el.querySelector('#cue').textContent = rest ? 'Respire, relâche les épaules.' : (s.cue || '');
    const after = steps[i + 1];
    el.querySelector('#next').textContent = after ? `Ensuite : ${after.kind === 'rest' ? `récup ${after.duration} s` : `${after.name} · ${after.sub}`}` : 'Dernière étape 💪';
    el.querySelector('#mainBtn').textContent = rest ? 'Passer ⏭' : (s.timed ? 'Passer ⏭' : 'Fini ✓');
    fig.set(rest ? (s.nextWork ? s.nextWork.fig : 'repos') : s.fig);
    el.querySelector('#prog').style.width = `${(i / steps.length) * 100}%`;
  }

  function paintTime(now) {
    const left = Math.max(0, (mode === 'pause' ? pausedLeft : stepEnd - now) / 1000);
    const s = steps[i];
    const num = el.querySelector('#num');
    if (!num) return;
    num.textContent = Math.ceil(left);
    el.querySelector('#ring').setAttribute('stroke-dashoffset', String(RING_C * (1 - left / s.duration)));
    el.querySelector('#g').textContent = fmtDuration(Math.ceil(left) + remainAfter(i));
  }

  // ---------- Boucle ----------
  function tick() {
    const now = Date.now();
    if (mode === 'countin') {
      const left = Math.ceil((stepEnd - now) / 1000);
      if (left !== lastTickSec && left > 0) { lastTickSec = left; sigTick(); showCountIn(left); }
      if (now >= stepEnd) {
        mode = 'run';
        i = 0;
        startedAt = now;
        stepEnd = now + steps[0].duration * 1000;
        lastTickSec = null;
        sigGo();
        paintStep();
        announce();
      }
      return;
    }
    if (mode !== 'run') return;

    // Rattrape les étapes écoulées (appli passée en arrière-plan, etc.)
    let changed = false;
    while (now >= stepEnd && mode === 'run') {
      const ended = steps[i];
      if (i >= steps.length - 1) return finish();
      i++;
      stepEnd += steps[i].duration * 1000;
      changed = true;
      if (ended.kind === 'work') sigWorkEnd(); else sigGo();
      lastTickSec = null;
    }
    if (changed) { paintStep(); announce(); }

    const left = Math.ceil((stepEnd - now) / 1000);
    if (left === 10 && steps[i].duration >= 30 && left !== lastTickSec) { lastTickSec = left; say('Dix secondes', 0); }
    if (left <= 3 && left >= 1 && left !== lastTickSec) { lastTickSec = left; sigTick(); }
    paintTime(now);
  }

  function goTo(idx, manual) {
    if (idx >= steps.length) return finish();
    const prevKind = steps[i].kind;
    i = Math.max(0, idx);
    stepEnd = Date.now() + steps[i].duration * 1000;
    lastTickSec = null;
    if (mode === 'pause') { pausedLeft = steps[i].duration * 1000; }
    if (manual && mode === 'run') { if (prevKind === 'work' && steps[i].kind === 'rest') haptic(60); else sigGo(); }
    paintStep();
    if (mode === 'run') announce();
    paintTime(Date.now());
  }

  function start() {
    beep(0, 0.01, 0.0001); // débloque l'audio sur geste utilisateur
    say('Prêt ?', 0);       // idem pour la voix
    lockScreen();
    showStage();
    mode = 'countin';
    stepEnd = Date.now() + 3000;
    lastTickSec = null;
    showCountIn(3);
    el.querySelector('#num').textContent = '3';
    el.querySelector('#ring').setAttribute('stroke-dashoffset', '0');
    timer = setInterval(tick, 200);
  }

  function togglePause() {
    const btn = el.querySelector('#pauseBtn');
    if (mode === 'run') {
      mode = 'pause';
      hush();
      pausedLeft = stepEnd - Date.now();
      btn.textContent = '▶ Reprendre';
      setPhase(steps[i].kind === 'rest' ? 'rest' : 'work', true);
      unlockScreen();
    } else if (mode === 'pause') {
      mode = 'run';
      stepEnd = Date.now() + pausedLeft;
      btn.textContent = '⏸ Pause';
      setPhase(steps[i].kind === 'rest' ? 'rest' : 'work');
      lockScreen();
    }
  }

  // Progression : répétitions de la meilleure série, pré-remplies avec la dernière fois.
  const repEx = repExercises(letter);
  const reps = Object.fromEntries(repEx.map((x) => [x.ex, lastReps(x.ex) || 0]));

  function finish(early = false) {
    mode = 'done';
    clearInterval(timer);
    setPhase(null);
    unlockScreen();
    const real = Math.round((Date.now() - (startedAt || Date.now())) / 1000);
    const works = steps.filter((s) => s.kind === 'work').length;
    const done = early ? steps.slice(0, i).filter((s) => s.kind === 'work').length : works;
    beep(784, 0.15); beep(988, 0.15, 0.25, 0.16); beep(1175, 0.4, 0.3, 0.32);
    say(early ? 'Séance arrêtée.' : 'Séance terminée. Bravo !', 800);
    haptic([100, 60, 100, 60, 300]);
    shell(`<div class="pl-panel" style="text-align:center">
      <div style="font-size:72px">💪</div>
      <h2>${early ? 'Séance arrêtée' : `Séance ${letter} terminée !`}</h2>
      <p class="muted">${done}/${works} séries · durée ${fmtDuration(real)} (prévu ${fmtDuration(total)})</p>
      ${repEx.length ? `<div class="reps-log"><div class="grid-label">Ta meilleure série (répétitions)</div>
        ${repEx.map((x) => `<div class="rl-row"><span>${esc(x.name.replace(' sur chaise romaine', '').replace(' suspendu', ''))}</span>
          <div class="stepper sm"><button data-act="rep-" data-ex="${x.ex}" aria-label="Moins">−</button><span class="val" id="rep-${x.ex}">${reps[x.ex] || 0}</span><button data-act="rep+" data-ex="${x.ex}" aria-label="Plus">+</button></div></div>`).join('')}
      </div>` : ''}
      <button class="btn primary pl-big" data-act="validate" data-real="${real}">✓ Valider la séance</button>
      <button class="btn link" data-act="leave">Fermer sans valider</button>
    </div>`);
    el.querySelector('#g').textContent = '0:00';
    el.querySelector('#prog').style.width = '100%';
  }

  // ---------- Événements ----------
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'start') return start();
    if (act === 'rep+' || act === 'rep-') {
      const ex = b.dataset.ex;
      reps[ex] = Math.max(0, (reps[ex] || 0) + (act === 'rep+' ? 1 : -1));
      el.querySelector(`#rep-${ex}`).textContent = reps[ex];
      haptic(8);
      return;
    }
    if (act === 'pause') return togglePause();
    if (act === 'next') { if (mode === 'run' || mode === 'pause') goTo(i + 1, true); return; }
    if (act === 'prev') { if (mode === 'run' || mode === 'pause') goTo(i - 1, true); return; }
    if (act === 'sound') {
      const on = !getMeta('sound', true);
      setMeta('sound', on);
      b.classList.toggle('off', !on);
      if (!on) hush();
      return;
    }
    if (act === 'validate') {
      const done = completeRenfo(today, letter);
      addLog({ date: today, letter, durationSec: Number(b.dataset.real), at: Date.now(), reps: Object.fromEntries(Object.entries(reps).filter(([, n]) => n > 0)) });
      toast(`Renfo ${letter} validé 💪`);
      location.hash = '#/';
      if (done) setTimeout(() => openFeel(done), 350);
      return;
    }
    if (act === 'leave') { location.hash = '#/renfo'; return; }
    if (act === 'close') {
      if (mode === 'run' || mode === 'pause') return openStop();
      if (mode === 'countin') clearInterval(timer);
      location.hash = '#/renfo';
    }
  });

  /** Arrêt en cours de séance : terminer et valider, reprendre, ou quitter. */
  function openStop() {
    const wasRunning = mode === 'run';
    if (wasRunning) togglePause();
    const works = steps.filter((s) => s.kind === 'work').length;
    const done = steps.slice(0, i).filter((s) => s.kind === 'work').length;
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    openSheet(`
      <h3>Arrêter la séance ?</h3>
      <div class="sub">${done}/${works} séries faites · ${fmtDuration(elapsed)}</div>
      <button class="opt" data-a="finish"><span class="oi">✓</span>Terminer et valider la séance</button>
      <button class="opt" data-a="resume"><span class="oi">▶</span>Reprendre</button>
      <button class="opt danger" data-a="quit"><span class="oi">✕</span>Quitter sans valider</button>`,
    (a, _el, sh) => {
      sh.close();
      if (a === 'finish') finish(true);
      else if (a === 'quit') location.hash = '#/renfo';
      else if (a === 'resume' && wasRunning && mode === 'pause') togglePause();
    });
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible' && (mode === 'run' || mode === 'countin')) { lockScreen(); tick(); }
  };
  document.addEventListener('visibilitychange', onVisible);

  showReady();

  return () => {
    clearInterval(timer);
    hush();
    setPhase(null);
    unlockScreen();
    if (fig) fig.stop();
    previews.forEach((p) => p.stop());
    document.removeEventListener('visibilitychange', onVisible);
  };
}
