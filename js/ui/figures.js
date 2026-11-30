// Silhouettes animées en SVG, une par exercice.
// Chaque exercice = 2 poses clés (épaule N, bassin P, poignets W, pieds F).
// Coudes et genoux sont calculés par cinématique inverse (longueurs de membres
// constantes), ce qui donne un mouvement crédible avec très peu de données.

const SVG_NS = 'http://www.w3.org/2000/svg';
const FLOOR = 128;
const L = { ua: 22, fa: 20, th: 26, sh: 25, neck: 12, headR: 8 };

const TOWER = `
  <line class="fig-prop" x1="64" y1="8" x2="64" y2="${FLOOR}"/>
  <line class="fig-prop" x1="46" y1="${FLOOR}" x2="96" y2="${FLOOR}"/>
  <line class="fig-prop" x1="64" y1="12" x2="122" y2="12"/>
  <line class="fig-prop" x1="64" y1="72" x2="112" y2="72"/>`;
const CAPTAIN = `
  <line class="fig-prop" x1="66" y1="8" x2="66" y2="${FLOOR}"/>
  <line class="fig-prop" x1="48" y1="${FLOOR}" x2="96" y2="${FLOOR}"/>
  <line class="fig-prop" x1="66" y1="12" x2="120" y2="12"/>
  <line class="fig-prop" x1="66" y1="56" x2="104" y2="56"/>
  <line class="fig-prop" x1="70" y1="30" x2="70" y2="86" style="stroke-width:7"/>`;
const LOWBAR = `
  <line class="fig-prop" x1="150" y1="78" x2="150" y2="${FLOOR}"/>
  <line class="fig-prop" x1="112" y1="78" x2="152" y2="78"/>`;
const MAT = `<rect class="fig-mat" x="22" y="${FLOOR - 1}" width="156" height="4" rx="2"/>`;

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
const pts = (...p) => p.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');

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
 * Retourne { set(key), stop() }.
 */
export function createFigure(container, { freezeAt } = {}) {
  const svg = el('svg', { viewBox: '0 0 200 140', 'aria-hidden': 'true' });
  const props = el('g', {});
  const floor = el('line', { class: 'fig-floor', x1: 8, y1: FLOOR + 2, x2: 192, y2: FLOOR + 2 });
  const far = el('g', { class: 'fig-far' });
  const armFar = el('polyline', { class: 'fig-body' });
  const legFar = el('polyline', { class: 'fig-body' });
  far.append(legFar, armFar);
  const legNear = el('polyline', { class: 'fig-body' });
  const torso = el('line', { class: 'fig-body' });
  const armNear = el('polyline', { class: 'fig-body' });
  const head = el('circle', { class: 'fig-head', r: L.headR });
  svg.append(floor, props, far, legNear, torso, head, armNear);
  container.replaceChildren(svg);

  let def = EX.repos;
  let raf = 0;
  let t0 = performance.now();

  function draw(now) {
    const phase = ((now - t0) / 1000 / def.period) * Math.PI * 2;
    const t = freezeAt ?? (1 - Math.cos(phase)) / 2;
    const p = poseAt(def, t);

    const [e1, w1] = ik(p.N, p.W1, L.ua, L.fa, def.eb[0]);
    const [e2, w2] = ik(p.N, p.W2, L.ua, L.fa, def.eb[1]);
    const [k1, f1] = ik(p.P, p.F1, L.th, L.sh, def.kb[0]);
    const [k2, f2] = ik(p.P, p.F2, L.th, L.sh, def.kb[1]);

    // Tête dans le prolongement de la colonne (bassin → épaules).
    const sx = p.N[0] - p.P[0];
    const sy = p.N[1] - p.P[1];
    const sl = Math.hypot(sx, sy) || 1;
    const hx = p.N[0] + (sx / sl) * L.neck;
    const hy = Math.min(FLOOR - L.headR + 1, p.N[1] + (sy / sl) * L.neck);

    armNear.setAttribute('points', pts(p.N, e1, w1));
    armFar.setAttribute('points', pts(p.N, e2, w2));
    legNear.setAttribute('points', pts(p.P, k1, f1));
    legFar.setAttribute('points', pts(p.P, k2, f2));
    torso.setAttribute('x1', p.N[0]); torso.setAttribute('y1', p.N[1]);
    torso.setAttribute('x2', p.P[0]); torso.setAttribute('y2', p.P[1]);
    head.setAttribute('cx', hx.toFixed(1)); head.setAttribute('cy', hy.toFixed(1));
    far.style.display = def.far ? '' : 'none';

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
