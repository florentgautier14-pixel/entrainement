// Partage de la semaine en image (v5.2) : carte dessinée dans un canvas, partagée via le
// menu de partage du téléphone (WhatsApp…), ou téléchargée si le partage n'est pas possible.
import { weekKeys, fmtWeekRange, fmtKm, JOURS } from '../dates.js';
import { sessionsOn, weekKm } from '../planner.js';
import { fmtMin } from '../bike.js';
import { dayValidated, currentStreak } from '../streak.js';
import { weekTarget } from '../plan.js';
import { toast } from './components.js';

const W = 1080;
const H = 1080;

function draw(mon, today) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#3a2047'); bg.addColorStop(1, '#150d1c');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const font = (w, s) => `${w} ${s}px Figtree, system-ui, -apple-system, Roboto, sans-serif`;

  const days = weekKeys(mon).map((k) => {
    const ss = sessionsOn(k).filter((s) => s.status === 'done');
    return {
      k,
      km: ss.filter((s) => s.kind === 'run').reduce((t, s) => t + (Number(s.km) || 0), 0),
      renfo: ss.some((s) => s.kind === 'renfo'),
      q: ss.some((s) => s.quality),
      routine: dayValidated(k),
    };
  });
  const km = weekKm(mon);
  const runs = weekKeys(mon).flatMap(sessionsOn).filter((s) => s.kind === 'run' && s.status === 'done').length;
  const bikeMin = weekKeys(mon).flatMap(sessionsOn).filter((s) => s.kind === 'bike' && s.status === 'done').reduce((t, s) => t + (s.min || 0), 0);
  const renfos = days.filter((d) => d.renfo).length;
  const routine = days.filter((d) => d.routine).length;
  const t = weekTarget(mon);

  g.fillStyle = '#bdadc6'; g.font = font(600, 40);
  g.fillText(`Semaine du ${fmtWeekRange(mon)}`, 80, 120);
  g.fillStyle = '#f8f1f4'; g.font = font(800, 200);
  g.fillText(fmtKm(km), 80, 330);
  const w = g.measureText(fmtKm(km)).width;
  g.font = font(700, 64); g.fillStyle = '#62aef5';
  g.fillText('km', 100 + w, 330);
  g.font = font(600, 40); g.fillStyle = '#bdadc6';
  g.fillText(`${t.phase.icon} ${t.phase.label} · objectif ${t.min}-${t.max} km`, 80, 400);

  // Barres par jour
  const max = Math.max(16, ...days.map((d) => d.km));
  const bw = 100; const gap = 31; const x0 = 80; const base = 800; const hMax = 300;
  days.forEach((d, i) => {
    const x = x0 + i * (bw + gap);
    g.fillStyle = '#32243f';
    g.beginPath(); g.roundRect(x, base - hMax, bw, hMax, 18); g.fill();
    if (d.km) {
      const h = Math.max(24, (d.km / max) * hMax);
      g.fillStyle = d.q ? '#f4ad4c' : '#62aef5';
      g.beginPath(); g.roundRect(x, base - h, bw, h, 18); g.fill();
      g.fillStyle = '#f8f1f4'; g.font = font(700, 34); g.textAlign = 'center';
      g.fillText(fmtKm(d.km), x + bw / 2, base - h - 14);
    }
    g.textAlign = 'center'; g.fillStyle = d.k === today ? '#f4ad4c' : '#bdadc6'; g.font = font(700, 36);
    g.fillText(JOURS[i].slice(0, 1), x + bw / 2, base + 50);
    g.font = font(400, 34);
    g.fillText(`${d.renfo ? '💪' : ''}${d.routine ? '🔥' : ''}`, x + bw / 2, base + 100);
    g.textAlign = 'left';
  });

  g.font = font(700, bikeMin ? 34 : 40); g.fillStyle = '#f8f1f4';
  const streak = currentStreak(today).count;
  g.fillText(`🏃 ${runs} sortie${runs > 1 ? 's' : ''}${bikeMin ? `   🚴 ${fmtMin(bikeMin)}` : ''}   💪 ${renfos} renfo${renfos > 1 ? 's' : ''}   🔥 ${routine}/7 routine${streak > 1 ? ` · série ${streak} j` : ''}`, 80, 1000);
  return c;
}

export async function shareWeek(mon, today) {
  const canvas = draw(mon, today);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], `semaine-${mon}.png`, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Ma semaine' });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Image enregistrée dans tes téléchargements');
}
