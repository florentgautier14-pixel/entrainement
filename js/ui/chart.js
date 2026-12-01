// Petits graphiques SVG (une seule série par graphique, un seul axe).
// Ligne fine 2 px + points, ou barres arrondies ; zone de référence optionnelle
// (zone normale de VFC) ; info-bulle au toucher / survol via attachTooltips().
import { diffDays, fmtDayMonth, addDays } from '../dates.js';
import { esc } from './components.js';

const W = 320;
const PAD = { l: 34, r: 10, t: 12, b: 22 };

function niceBounds(min, max) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  return [min - span * 0.12, max + span * 0.12];
}

/**
 * opts: { points:[{date,v}], from, to, color, fmt, height=130, bars=false,
 *         band:{low,high}, zeroBase=false, step=1 (jours entre deux points) }
 * Retourne { html, data } — data sert à l'info-bulle.
 */
export function chart(opts) {
  const { points, from, to, color, fmt, height = 130, bars = false, band = null, zeroBase = false, step = 1 } = opts;
  const axisFmt = opts.axisFmt || fmt;
  const H = height;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const span = Math.max(1, diffDays(from, to));

  if (!points.length) {
    return { html: `<div class="chart-empty"><span>Pas encore de données sur cette période</span></div>`, data: null };
  }

  const vals = points.map((p) => p.v);
  let lo = Math.min(...vals, band ? band.low : Infinity);
  let hi = Math.max(...vals, band ? band.high : -Infinity);
  [lo, hi] = niceBounds(lo, hi);
  if (zeroBase || bars) lo = 0;

  const x = (date) => PAD.l + (diffDays(from, date) / span) * plotW;
  const y = (v) => PAD.t + plotH - ((v - lo) / (hi - lo)) * plotH;

  // Grille recessive : 3 lignes + libellés à gauche.
  const ticks = [lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.85];
  const grid = ticks.map((t) => `<line class="ch-grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>
    <text class="ch-ylab" x="${PAD.l - 6}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${esc(axisFmt(t))}</text>`).join('');

  // Libellés de dates : début, milieu, fin.
  const mid = addDays(from, Math.round(span / 2));
  const xl = [[from, 'start'], [mid, 'middle'], [to, 'end']].map(([d, a]) =>
    `<text class="ch-xlab" x="${x(d).toFixed(1)}" y="${H - 6}" text-anchor="${a}">${fmtDayMonth(d)}</text>`).join('');

  const bandSvg = band
    ? `<rect class="ch-band" x="${PAD.l}" width="${plotW}" y="${y(band.high).toFixed(1)}" height="${(y(band.low) - y(band.high)).toFixed(1)}" style="fill:${color}"/>`
    : '';

  let marks = '';
  const data = [];
  if (bars) {
    const slot = (plotW / (span + step)) * step;
    const bw = Math.max(2, Math.min(18, slot - 2));
    for (const p of points) {
      const cx = x(p.date) + (slot / 2) * (step > 1 ? 1 : 0);
      const top = y(p.v);
      const h = Math.max(1, PAD.t + plotH - top);
      const r = Math.min(4, bw / 2, h);
      const x0 = cx - bw / 2;
      // Barre arrondie seulement en haut (extrémité « donnée »).
      marks += `<path class="ch-bar" style="fill:${color}" d="M${x0.toFixed(1)},${(top + h).toFixed(1)} V${(top + r).toFixed(1)} Q${x0.toFixed(1)},${top.toFixed(1)} ${(x0 + r).toFixed(1)},${top.toFixed(1)} H${(x0 + bw - r).toFixed(1)} Q${(x0 + bw).toFixed(1)},${top.toFixed(1)} ${(x0 + bw).toFixed(1)},${(top + r).toFixed(1)} V${(top + h).toFixed(1)} Z"/>`;
      data.push({ px: cx, py: top, date: p.date, v: p.v });
    }
  } else {
    // Ligne coupée quand il manque des données (trou > 3 pas).
    let d = '';
    let prev = null;
    for (const p of points) {
      const px = x(p.date);
      const py = y(p.v);
      d += prev && diffDays(prev.date, p.date) <= step * 3 ? ` L${px.toFixed(1)},${py.toFixed(1)}` : ` M${px.toFixed(1)},${py.toFixed(1)}`;
      prev = p;
      data.push({ px, py, date: p.date, v: p.v });
    }
    marks = `<path class="ch-line" style="stroke:${color}" d="${d.trim()}"/>`;
    if (points.length <= 45) {
      marks += data.map((q) => `<circle class="ch-dot" cx="${q.px.toFixed(1)}" cy="${q.py.toFixed(1)}" r="2.6" style="fill:${color}"/>`).join('');
    }
    const last = data[data.length - 1];
    marks += `<circle class="ch-last" cx="${last.px.toFixed(1)}" cy="${last.py.toFixed(1)}" r="4.5" style="fill:${color}"/>`;
  }

  const html = `<div class="chart">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Graphique, ${points.length} valeurs">
      ${bandSvg}${grid}${xl}${marks}
      <line class="ch-xhair" x1="0" x2="0" y1="${PAD.t}" y2="${PAD.t + plotH}" visibility="hidden"/>
    </svg>
    <div class="ch-tip" hidden></div>
  </div>`;
  return { html, data: { points: data, fmt, step } };
}

/**
 * Active les info-bulles : `registry` = tableau des data renvoyées par chart(),
 * dans l'ordre des .chart du conteneur.
 */
export function attachTooltips(root, registry) {
  root.querySelectorAll('.chart').forEach((el, i) => {
    const info = registry[i];
    if (!info) return;
    const svg = el.querySelector('svg');
    const tip = el.querySelector('.ch-tip');
    const xh = el.querySelector('.ch-xhair');
    const show = (clientX) => {
      const r = svg.getBoundingClientRect();
      const vx = ((clientX - r.left) / r.width) * W;
      let best = info.points[0];
      for (const p of info.points) if (Math.abs(p.px - vx) < Math.abs(best.px - vx)) best = p;
      xh.setAttribute('x1', best.px); xh.setAttribute('x2', best.px); xh.setAttribute('visibility', 'visible');
      const when = info.step > 1 ? `sem. du ${fmtDayMonth(best.date)}` : fmtDayMonth(best.date);
      tip.innerHTML = `<b>${esc(info.fmt(best.v))}</b> · ${when}`;
      tip.hidden = false;
      const left = (best.px / W) * r.width;
      tip.style.left = `${Math.min(Math.max(left, 50), r.width - 50)}px`;
    };
    const hide = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); };
    el.addEventListener('pointermove', (e) => show(e.clientX));
    el.addEventListener('pointerdown', (e) => show(e.clientX));
    el.addEventListener('pointerleave', hide);
  });
}
