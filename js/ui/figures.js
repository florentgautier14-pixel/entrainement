// Silhouettes animées en SVG, une par exercice.
// Chaque exercice = 2 poses clés (épaule N, bassin P, poignets W, pieds F).
// Coudes et genoux sont calculés par cinématique inverse (longueurs de membres
// constantes), ce qui donne un mouvement crédible avec très peu de données.

const SVG_NS = 'http://www.w3.org/2000/svg';
const FLOOR = 128;
const L = { ua: 22, fa: 20, th: 26, sh: 25, neck: 12, headR: 8 };

// Matériel : chaise romaine (montant, barre de traction, poignées de dips, dossier),
// barre basse, tapis. Dessin plein (montants épais, poignées, embase).
const BASE = (x) => `
  <rect class="fig-steel" x="${x - 26}" y="${FLOOR - 3}" width="56" height="6" rx="3"/>
  <circle class="fig-steel" cx="${x - 24}" cy="${FLOOR + 3}" r="3"/><circle class="fig-steel" cx="${x + 28}" cy="${FLOOR + 3}" r="3"/>`;
const TOWER = `
  ${BASE(64)}
  <rect class="fig-steel" x="61" y="6" width="7" height="${FLOOR - 6}" rx="3"/>
  <rect class="fig-steel" x="61" y="9" width="64" height="6" rx="3"/>
  <circle class="fig-grip" cx="120" cy="12" r="4"/>
  <rect class="fig-steel" x="61" y="69" width="54" height="6" rx="3"/>
  <rect class="fig-grip" x="98" y="68" width="18" height="8" rx="4"/>`;
const CAPTAIN = `
  ${BASE(66)}
  <rect class="fig-steel" x="63" y="6" width="7" height="${FLOOR - 6}" rx="3"/>
  <rect class="fig-steel" x="63" y="9" width="60" height="6" rx="3"/>
  <rect class="fig-steel" x="63" y="53" width="44" height="6" rx="3"/>
  <rect class="fig-pad" x="69" y="28" width="9" height="60" rx="4"/>
  <rect class="fig-pad" x="84" y="51" width="22" height="9" rx="4"/>`;
const LOWBAR = `
  <rect class="fig-steel" x="147" y="76" width="7" height="${FLOOR - 76}" rx="3"/>
  <rect class="fig-steel" x="132" y="${FLOOR - 3}" width="36" height="6" rx="3"/>
  <rect class="fig-steel" x="110" y="75" width="44" height="6" rx="3"/>
  <circle class="fig-grip" cx="122" cy="78" r="4"/>`;
const MAT = `<rect class="fig-mat" x="20" y="${FLOOR - 2}" width="160" height="6" rx="3"/>
  <rect class="fig-mat-hi" x="22" y="${FLOOR - 2}" width="156" height="1.5" rx="1"/>`;

// Poses : N=épaules, P=bassin, W1/W2=poignets (proche/loin), F1/F2=pieds.
// eb/kb = sens de flexion des coudes/genoux [proche, loin].
const EX = {
  pompes: {
    props: MAT, period: 2.4, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [144, 87], P: [103, 105], W1: [146, FLOOR], F1: [57, FLOOR - 2] },
      { N: [147, 114], P: [106, 119], W1: [146, FLOOR], F1: [57, FLOOR - 2] },
    ],
  },
  dips: {
    props: TOWER, period: 2.6, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [103, 33], P: [99, 73], W1: [104, 72], F1: [84, 110] },
      { N: [104, 54], P: [96, 92], W1: [104, 72], F1: [82, 122] },
    ],
  },
  pike: {
    props: MAT, period: 2.6, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [136, 98], P: [100, 84], W1: [160, FLOOR], F1: [72, FLOOR - 2] },
      { N: [140, 106], P: [104, 88], W1: [160, FLOOR], F1: [72, FLOOR - 2] },
    ],
  },
  planche: {
    props: MAT, period: 3.5, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [132, 106], P: [90, 115], W1: [152, FLOOR], F1: [42, FLOOR - 2] },
      { N: [132, 105], P: [90, 113], W1: [152, FLOOR], F1: [42, FLOOR - 2] },
    ],
  },
  plancheResp: {
    props: MAT, period: 5, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [132, 106], P: [90, 116], W1: [152, FLOOR], F1: [42, FLOOR - 2] },
      { N: [132, 104], P: [90, 111], W1: [152, FLOOR], F1: [42, FLOOR - 2] },
    ],
  },
  plancheLat: {
    props: MAT, period: 3.5, eb: [1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [128, 104], P: [87, 114], W1: [148, FLOOR - 2], W2: [128, 64], F1: [38, FLOOR - 2] },
      { N: [128, 103], P: [87, 111], W1: [148, FLOOR - 2], W2: [128, 63], F1: [38, FLOOR - 2] },
    ],
  },
  releves: {
    props: CAPTAIN, period: 2.8, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [80, 36], P: [80, 76], W1: [100, 56], F1: [84, 124] },
      { N: [80, 36], P: [82, 76], W1: [100, 56], F1: [130, 70] },
    ],
  },
  relevesObl: {
    props: CAPTAIN, period: 3, eb: [1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [80, 36], P: [80, 76], W1: [100, 56], F1: [84, 124], F2: [86, 122] },
      { N: [80, 36], P: [82, 76], W1: [100, 56], F1: [112, 70], F2: [108, 76] },
    ],
  },
  hollow: {
    props: MAT, period: 4, eb: [1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [118, 112], P: [80, 121], W1: [158, 106], F1: [31, 112] },
      { N: [118, 110], P: [80, 121], W1: [158, 104], F1: [31, 109] },
    ],
  },
  crunchVelo: {
    props: MAT, period: 2.8, eb: [1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [116, 108], P: [80, 120], W1: [130, 102], W2: [128, 100], F1: [104, 92], F2: [36, 110] },
      { N: [116, 108], P: [80, 120], W1: [130, 102], W2: [128, 100], F1: [36, 110], F2: [104, 92] },
    ],
  },
  deadbug: {
    props: MAT, period: 3.2, eb: [1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [122, 120], P: [80, 120], W1: [160, 112], W2: [122, 80], F1: [105, 94], F2: [32, 108] },
      { N: [122, 120], P: [80, 120], W1: [122, 80], W2: [160, 112], F1: [32, 108], F2: [105, 94] },
    ],
  },
  tractions: {
    props: TOWER, period: 2.8, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [110, 52], P: [107, 92], W1: [112, 12], F1: [93, 120] },
      { N: [106, 26], P: [104, 66], W1: [112, 12], F1: [90, 94] },
    ],
  },
  australiennes: {
    props: LOWBAR, period: 2.6, eb: [-1, -1], kb: [1, 1],
    poses: [
      { N: [118, 114], P: [78, 120], W1: [122, 78], F1: [36, FLOOR - 2] },
      { N: [116, 92], P: [78, 109], W1: [122, 78], F1: [36, FLOOR - 2] },
    ],
  },
  pont: {
    props: MAT, period: 2.6, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [62, 122], P: [102, 122], W1: [96, FLOOR - 2], F1: [132, FLOOR - 2] },
      { N: [62, 122], P: [102, 98], W1: [96, FLOOR - 2], F1: [132, FLOOR - 2] },
    ],
  },
  superman: {
    props: MAT, period: 2.6, eb: [1, 1], kb: [-1, -1],
    poses: [
      { N: [120, 122], P: [80, 122], W1: [160, 124], F1: [30, 124] },
      { N: [120, 118], P: [80, 123], W1: [156, 104], F1: [32, 108] },
    ],
  },
  birddog: {
    props: MAT, period: 3.2, eb: [1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [124, 92], P: [80, 102], W1: [164, 88], W2: [124, FLOOR - 2], F1: [55, FLOOR - 2], F2: [30, 98] },
      { N: [124, 92], P: [80, 102], W1: [124, FLOOR - 2], W2: [164, 88], F1: [30, 98], F2: [55, FLOOR - 2] },
    ],
  },
  repos: {
    props: '', period: 4, eb: [-1, 1], kb: [-1, -1], far: true,
    poses: [
      { N: [100, 40], P: [100, 78], W1: [95, 80], W2: [105, 80], F1: [95, FLOOR], F2: [105, FLOOR] },
      { N: [100, 38], P: [100, 78], W1: [95, 79], W2: [105, 79], F1: [95, FLOOR], F2: [105, FLOOR] },
    ],
  },
};

/** Articulation intermédiaire d'un membre à 2 segments (cinématique inverse). */
function ik(a, c, l1, l2, bend) {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const d0 = Math.hypot(dx, dy) || 0.001;
  const ux = dx / d0;
  const uy = dy / d0;
  const d = Math.min(l1 + l2 - 0.01, Math.max(Math.abs(l1 - l2) + 0.01, d0));
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const joint = [a[0] + ux * along - bend * uy * h, a[1] + uy * along + bend * ux * h];
  const end = [a[0] + ux * d, a[1] + uy * d];
  return [joint, end];
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function poseAt(def, t) {
  const [A, B] = def.poses;
  const g = (k, fb) => lerp(A[k] || A[fb], B[k] || B[fb], t);
  return { N: g('N'), P: g('P'), W1: g('W1'), W2: g('W2', 'W1'), F1: g('F1'), F2: g('F2', 'F1') };
}

function el(name, attrs) {
  const e = document.createElementNS(SVG_NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

/**
 * Monte une figure animée dans `container`.
 * Style « mannequin » : membres en capsules d'épaisseur variable (cuisse > tibia,
 * bras > avant-bras), membres éloignés plus sombres, ombre au sol, mouvement
 * avec un temps de maintien en fin d'amplitude.
 * Retourne { set(key), stop() }.
 */
export function createFigure(container, { freezeAt } = {}) {
  const svg = el('svg', { viewBox: '0 0 200 140', 'aria-hidden': 'true' });
  const floor = el('line', { class: 'fig-floor', x1: 6, y1: FLOOR + 3, x2: 194, y2: FLOOR + 3 });
  const shadow = el('ellipse', { class: 'fig-shadow', cx: 100, cy: FLOOR + 2, rx: 36, ry: 3.5 });
  const props = el('g', {});
  const seg = (cls, w) => el('line', { class: `fig-seg ${cls}`, 'stroke-width': w });
  // Côté éloigné
  const farThigh = seg('far', 10); const farShin = seg('far', 8);
  const farUpper = seg('far', 7.5); const farFore = seg('far', 6.5);
  const farHand = el('circle', { class: 'fig-far-fill', r: 3.6 });
  const farFoot = el('circle', { class: 'fig-far-fill', r: 4.2 });
  const farG = el('g', {});
  farG.append(farThigh, farShin, farFoot, farUpper, farFore, farHand);
  // Côté proche
  const thigh = seg('near', 11); const shin = seg('near', 8.5);
  const torso = seg('torso', 15); const neck = seg('torso', 6);
  const upper = seg('near', 8); const fore = seg('near', 7);
  const hand = el('circle', { class: 'fig-near-fill', r: 3.8 });
  const foot = el('circle', { class: 'fig-near-fill', r: 4.6 });
  const head = el('circle', { class: 'fig-head', r: 9 });
  const shine = el('circle', { class: 'fig-shine', r: 3 });
  svg.append(floor, shadow, props, farG, thigh, shin, foot, torso, neck, head, shine, upper, fore, hand);
  container.replaceChildren(svg);

  const line = (n, a, b) => {
    n.setAttribute('x1', a[0].toFixed(1)); n.setAttribute('y1', a[1].toFixed(1));
    n.setAttribute('x2', b[0].toFixed(1)); n.setAttribute('y2', b[1].toFixed(1));
  };
  const dot = (n, p, dx = 0, dy = 0) => { n.setAttribute('cx', (p[0] + dx).toFixed(1)); n.setAttribute('cy', (p[1] + dy).toFixed(1)); };

  let def = EX.repos;
  let raf = 0;
  let t0 = performance.now();

  // Aller (45 %) – maintien – retour (45 %) – maintien, avec un lissage sinusoïdal.
  const smooth = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  function cycle(p) {
    if (p < 0.45) return smooth(p / 0.45);
    if (p < 0.5) return 1;
    if (p < 0.95) return 1 - smooth((p - 0.5) / 0.45);
    return 0;
  }

  function draw(now) {
    const p = (((now - t0) / 1000) / def.period) % 1;
    const t = freezeAt ?? cycle(p);
    const q = poseAt(def, t);

    const [e1, w1] = ik(q.N, q.W1, L.ua, L.fa, def.eb[0]);
    const [e2, w2] = ik(q.N, q.W2, L.ua, L.fa, def.eb[1]);
    const [k1, f1] = ik(q.P, q.F1, L.th, L.sh, def.kb[0]);
    const [k2, f2] = ik(q.P, q.F2, L.th, L.sh, def.kb[1]);

    const sx = q.N[0] - q.P[0];
    const sy = q.N[1] - q.P[1];
    const sl = Math.hypot(sx, sy) || 1;
    const nx = q.N[0] + (sx / sl) * 5;
    const ny = q.N[1] + (sy / sl) * 5;
    const hx = q.N[0] + (sx / sl) * L.neck;
    const hy = Math.min(FLOOR - 9, q.N[1] + (sy / sl) * L.neck);

    line(thigh, q.P, k1); line(shin, k1, f1); dot(foot, f1);
    line(torso, q.P, q.N); line(neck, q.N, [nx, ny]);
    line(upper, q.N, e1); line(fore, e1, w1); dot(hand, w1);
    dot(head, [hx, hy]); dot(shine, [hx, hy], -3, -3);
    line(farThigh, q.P, k2); line(farShin, k2, f2); dot(farFoot, f2);
    line(farUpper, q.N, e2); line(farFore, e2, w2); dot(farHand, w2);
    farG.style.display = def.far ? '' : 'none';

    // Ombre centrée sous le corps, plus nette quand le corps est proche du sol.
    const cx = (q.P[0] + q.N[0] + f1[0]) / 3;
    const low = Math.max(q.P[1], q.N[1]);
    shadow.setAttribute('cx', cx.toFixed(1));
    shadow.setAttribute('opacity', (0.25 + 0.35 * Math.max(0, (low - 40) / (FLOOR - 40))).toFixed(2));

    raf = freezeAt == null ? requestAnimationFrame(draw) : 0;
  }

  return {
    set(key) {
      const next = EX[key] || EX.repos;
      if (next !== def) {
        def = next;
        props.innerHTML = def.props;
        t0 = performance.now();
      }
      if (!raf) raf = requestAnimationFrame(draw);
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}

export const FIGURE_KEYS = Object.keys(EX);
