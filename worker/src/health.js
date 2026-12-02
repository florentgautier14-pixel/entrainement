// Sommeil / VFC via Intervals.icu + heure de coucher conseillée (même calcul que l'appli).

export async function wellness(env, oldest, newest) {
  if (!env.INTERVALS_API_KEY) return [];
  const r = await fetch(`https://intervals.icu/api/v1/athlete/0/wellness?oldest=${oldest}&newest=${newest}`, {
    headers: { Authorization: `Basic ${btoa(`API_KEY:${env.INTERVALS_API_KEY}`)}` },
  });
  if (!r.ok) throw new Error(`Intervals.icu : ${r.status}`);
  return r.json();
}

const MIN_SECS = 7 * 3600;
const MAX_SECS = 9.5 * 3600;
const clamp = (v) => Math.min(MAX_SECS, Math.max(MIN_SECS, v));

/** Durée de sommeil cible pour un score ≥ 90, d'après les nuits passées. */
export function targetSleepSecs(rows) {
  const nights = rows.filter((w) => w.sleepScore && w.sleepSecs);
  const good = nights.filter((w) => w.sleepScore >= 90).map((w) => w.sleepSecs).sort((a, b) => a - b);
  if (good.length >= 4) {
    const m = Math.floor(good.length / 2);
    return clamp(good.length % 2 ? good[m] : (good[m - 1] + good[m]) / 2);
  }
  if (nights.length >= 14) {
    const xs = nights.map((n) => n.sleepSecs / 3600);
    const ys = nights.map((n) => n.sleepScore);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const cov = xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0);
    const vx = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
    const b = vx ? cov / vx : 0;
    if (b > 0.5) return clamp((mx + (90 - my) / b) * 3600);
  }
  return 8.25 * 3600;
}

export const fmtClock = (mins) => {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

export const fmtHours = (secs) => {
  const m = Math.round(secs / 60);
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};
