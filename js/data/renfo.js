// Séances de renfo A → E — contenu exact de l'annexe 1 (chaise romaine + tapis, zéro haltère).
//
// Règles de chrono :
//  - exercice chronométré (time) : compte à rebours = sa durée ;
//  - exercice en répétitions : fenêtre de travail (work) avec bouton « Fini » pour passer avant ;
//  - récup (rest) après chaque série, y compris pour enchaîner sur l'exercice suivant ;
//  - pas de récup après la toute dernière série ;
//  - compte à rebours global = somme travail + récup.

export const EXERCISES = {
  dips:         { name: 'Dips sur chaise romaine', fig: 'dips', cue: "Coudes serrés, descends jusqu'à 90°. Garde 1-2 reps en réserve." },
  pompes:       { name: 'Pompes', fig: 'pompes', cue: 'Corps gainé comme une planche, poitrine près du sol.' },
  pike:         { name: 'Pompes piquées (pike)', fig: 'pike', cue: 'Hanches hautes, la tête descend entre les mains.' },
  planche:      { name: 'Planche', fig: 'planche', cue: 'Coudes sous les épaules, fessiers serrés, dos plat.' },
  plancheResp:  { name: 'Planche + respiration ventrale', fig: 'plancheResp', cue: 'Expiration lente par la bouche, rentre le nombril.' },
  plancheLat:   { name: 'Planche latérale', fig: 'plancheLat', cue: 'Hanches hautes, corps bien aligné.' },
  releves:      { name: 'Relevés de jambes suspendu', fig: 'releves', cue: 'Dos contre le dossier, monte les jambes sans balancer.' },
  deadbug:      { name: 'Dead bug', fig: 'deadbug', cue: 'Bas du dos plaqué au sol, bras et jambe opposés.' },
  relevesObl:   { name: 'Relevés de genoux obliques', fig: 'relevesObl', cue: 'Sur la chaise romaine, genoux pliés : monte-les vers une épaule, puis vers l’autre. Sans balancer.' },
  hollow:       { name: 'Hollow hold (banane)', fig: 'hollow', cue: 'Sur le dos, épaules et jambes décollées, bas du dos plaqué au sol. Trop dur : plie les genoux.' },
  crunchVelo:   { name: 'Crunch vélo', fig: 'crunchVelo', cue: 'Coude vers le genou opposé, lentement. Bas du dos au sol.' },
  tractions:    { name: 'Tractions', fig: 'tractions', cue: "Paumes vers toi, mains largeur d'épaules. Selon ta phase de progression. Jamais à l'échec." },
  australiennes:{ name: 'Tractions australiennes', fig: 'australiennes', cue: 'Rowing inversé sous la barre : corps gainé, poitrine vers la barre.' },
  pont:         { name: 'Pont fessier', fig: 'pont', cue: '1 ou 2 jambes. Pousse dans les talons, serre les fessiers en haut.' },
  superman:     { name: 'Superman', fig: 'superman', cue: 'Décolle bras et jambes, regard vers le sol.' },
  birddog:      { name: 'Bird-dog', fig: 'birddog', cue: 'Bras et jambe opposés, dos plat, bassin stable.' },
};

export const RENFO = {
  A: {
    title: 'Poussée',
    focus: 'Pecs / triceps / épaules',
    blocks: [
      { ex: 'dips', sets: 3, reps: 'max — garde 1-2 reps en réserve', work: 40, rest: 90 },
      { ex: 'pompes', sets: 3, reps: '12-15 reps', work: 40, rest: 60 },
      { ex: 'pike', sets: 3, reps: '8-10 reps', work: 40, rest: 60 },
      { ex: 'planche', sets: 2, time: 45, rest: 45 },
      { ex: 'hollow', sets: 2, time: 25, rest: 30 },
    ],
  },
  B: {
    title: 'Tronc / spécial course',
    focus: 'Gainage, respiration, stabilité',
    blocks: [
      { ex: 'releves', sets: 3, reps: '12-15 reps', work: 45, rest: 60 },
      { ex: 'plancheResp', sets: 3, time: 45, rest: 45 },
      { ex: 'plancheLat', sets: 2, time: 30, perSide: true, rest: 30 },
      { ex: 'deadbug', sets: 3, reps: '10 par côté', work: 40, rest: 45 },
    ],
  },
  C: {
    title: 'Tirage + abdos',
    focus: 'Dos / biceps / abdos',
    blocks: [
      { ex: 'tractions', sets: 3, reps: 'selon niveau', work: 40, rest: 90 },
      { ex: 'australiennes', sets: 3, reps: '10-12 reps', work: 40, rest: 60 },
      { ex: 'relevesObl', sets: 2, reps: '8 par côté', work: 45, rest: 45 },
      { ex: 'crunchVelo', sets: 2, reps: '20 (10 par côté)', work: 40, rest: 30 },
    ],
  },
  D: {
    title: 'Chaîne postérieure + core',
    focus: 'Fessiers / lombaires / abdos',
    blocks: [
      { ex: 'pont', sets: 3, reps: '12-15 reps', work: 40, rest: 45 },
      { ex: 'superman', sets: 3, reps: '15 reps', work: 30, rest: 45 },
      { ex: 'releves', sets: 3, reps: '10 reps', work: 40, rest: 60 },
      { ex: 'birddog', sets: 3, reps: '10 par côté', work: 40, rest: 45 },
    ],
  },
  E: {
    title: 'Circuit haut du corps',
    focus: '3 tours, 60 s de récup entre tours',
    circuit: {
      rounds: 3,
      rest: 60,
      items: [
        { ex: 'pompes', reps: '10 reps', work: 40 },
        { ex: 'dips', reps: '8 reps', work: 40 },
        { ex: 'tractions', reps: 'max', work: 40 },
        { ex: 'planche', time: 30 },
      ],
    },
  },
};

/**
 * Ouverture de chaque séance (v6.4) : les pompes puis les tractions du jour, enchaînées sans pause,
 * puis une récup avant le travail spécialisé.
 */
export const OPENER = [
  { ex: 'pompes', routine: 'push', reps: '20 d’affilée', work: 75 },
  { ex: 'tractions', routine: 'pull', reps: 'max propre', work: 60 },
];
const OPENER_REST = 90;
/** Durée annoncée d'une séance, ouverture comprise. */
export const sessionDuration = (letter) => totalDuration(buildSteps(letter, { opener: OPENER }));

export const LETTERS = Object.keys(RENFO);

function workStep(item, sub, opts) {
  const ex = EXERCISES[item.ex];
  let target = item.time ? `${item.time} s` : item.reps;
  if (item.ex === 'tractions' && opts.pullTarget && !item.routine) target = item.reps === 'max' ? `max · ${opts.pullTarget}` : opts.pullTarget;
  return {
    kind: 'work',
    ex: item.ex,
    name: ex.name,
    fig: ex.fig,
    cue: ex.cue,
    sub,
    target,
    timed: !!item.time,
    duration: item.time || item.work,
    routine: item.routine || null,
  };
}

/** Liste ordonnée des étapes (travail / récup) d'une séance. opts.opener = éléments d'OPENER à placer en tête. */
export function buildSteps(letter, opts = {}) {
  const s = RENFO[letter];
  const steps = [];

  if (opts.opener && opts.opener.length) {
    opts.opener.forEach((it) => steps.push(workStep(it, 'D’entrée, d’une traite', opts)));
    steps.push({ kind: 'rest', name: 'Récup', duration: OPENER_REST });
  }

  if (s.blocks) {
    s.blocks.forEach((b, bi) => {
      for (let set = 1; set <= b.sets; set++) {
        const sides = b.perSide && b.time ? [' · côté gauche', ' · côté droit'] : [''];
        sides.forEach((side) => steps.push(workStep(b, `Série ${set}/${b.sets}${side}`, opts)));
        const isLast = bi === s.blocks.length - 1 && set === b.sets;
        if (!isLast) steps.push({ kind: 'rest', name: 'Récup', duration: b.rest });
      }
    });
  } else {
    const c = s.circuit;
    for (let r = 1; r <= c.rounds; r++) {
      c.items.forEach((it) => steps.push(workStep(it, `Tour ${r}/${c.rounds}`, opts)));
      if (r < c.rounds) steps.push({ kind: 'rest', name: 'Récup entre tours', duration: c.rest });
    }
  }

  // Pour chaque étape : la prochaine étape de travail (affichage « Ensuite » + figure pendant la récup).
  steps.forEach((st, i) => {
    st.nextWork = steps.slice(i + 1).find((x) => x.kind === 'work') || null;
  });
  return steps;
}

export const totalDuration = (steps) => steps.reduce((a, s) => a + s.duration, 0);

/** Résumé lisible des exercices d'une séance (pour les listes). */
export function exerciseSummary(letter) {
  const s = RENFO[letter];
  const items = s.blocks || s.circuit.items;
  return items.map((b) => EXERCISES[b.ex].name.replace(' sur chaise romaine', '').replace(' suspendu', '')).join(' · ');
}

/** Lignes détaillées pour l'écran de départ. */
export function blockLines(letter, opts = {}) {
  const s = RENFO[letter];
  const fmt = (b) => {
    const ex = EXERCISES[b.ex];
    let what = b.time ? `${b.time} s${b.perSide ? ' par côté' : ''}` : b.reps;
    if (b.ex === 'tractions' && opts.pullTarget) what = b.reps === 'max' ? `max (${opts.pullTarget})` : opts.pullTarget;
    return { ex: b.ex, timed: !!b.time, name: ex.name, what: b.sets ? `${b.sets} × ${what}` : what, fig: ex.fig, cue: ex.cue };
  };
  const opener = (opts.opener || []).map((b) => ({ ...fmt(b), what: b.reps, routine: b.routine }));
  return [...opener, ...(s.blocks || s.circuit.items).map(fmt)];
}

/** Exercices en répétitions d'une séance (ceux dont on suit la progression). */
export function repExercises(letter) {
  const s = RENFO[letter];
  const items = s.blocks || s.circuit.items;
  const seen = new Set();
  return items.filter((b) => !b.time && !seen.has(b.ex) && seen.add(b.ex)).map((b) => ({ ex: b.ex, name: EXERCISES[b.ex].name, reps: b.reps }));
}
