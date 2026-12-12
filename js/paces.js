// Allures personnelles, calculées à partir de ta meilleure course récente (méthode VDOT de
// Jack Daniels) : footing, marathon, semi, seuil, 10 km, VMA, répétitions courtes.
// + temps équivalents (prédictions) sur 5 km, 10 km, semi, marathon.
import { todayKey, addDays, fmtDuration } from './dates.js';
import { DISTANCES, effortsByDistance, getManualPRs } from './strava/stats.js';

/** VO2 « coûté » à une vitesse v (m/min). */
const vo2 = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v;
/** Part de la VO2max tenable pendant t minutes. */
const frac = (t) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
/** Vitesse (m/min) correspondant à une VO2 donnée (inverse de vo2). */
const speedFor = (o2) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (o2 + 4.6))) / (2 * 0.000104);

export function vdot(meters, sec) {
  const t = sec / 60;
  return vo2(meters / t) / frac(t);
}

/** Temps équivalent (s) sur une distance pour un VDOT donné (recherche par dichotomie). */
export function raceTime(v, meters) {
  let lo = meters / 1000 * 120; // 2:00/km
  let hi = meters / 1000 * 600; // 10:00/km
  for (let n = 0; n < 60; n++) {
    const mid = (lo + hi) / 2;
    if (vdot(meters, mid) > v) lo = mid; else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

/** Allure en s/km à un pourcentage de VDOT. */
const paceAt = (v, pct) => 60000 / speedFor(v * pct);

export const fmtPace = (s) => {
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
};

/**
 * Référence : la course des 12 derniers mois (5 km → marathon) qui donne le meilleur VDOT.
 * Les records saisis à la main comptent aussi s'ils sont datés de moins d'un an.
 */
export function reference(today = todayKey()) {
  const since = addDays(today, -365);
  const keys = ['5K', '10K', '15K', 'Half-Marathon', 'Marathon'];
  const all = effortsByDistance();
  const manual = getManualPRs();
  let best = null;
  for (const key of keys) {
    const d = DISTANCES.find((x) => x.key === key);
    const list = [...all.get(key)];
    if (manual[key] && manual[key].date) list.push({ ...manual[key], name: 'saisi à la main' });
    for (const e of list) {
      if (!e.t || !e.date || e.date < since) continue;
      const v = vdot(d.km * 1000, e.t);
      if (!best || v > best.vdot) best = { vdot: v, key, label: d.label, km: d.km, t: e.t, date: e.date, name: e.name };
    }
  }
  return best;
}

/**
 * Tableau d'allures (s/km) pour un VDOT. Pourcentages de Daniels :
 * footing 58-70 % (plus lent en récup), seuil 88 %, VMA = 100 % (vitesse à VO2max), vitesse ≈ 107 %.
 */
export function paceTable(v) {
  const t = (m) => raceTime(v, m);
  return [
    { key: 'E', label: 'Footing', use: 'Endurance, sortie longue (plus lent en récup)', from: paceAt(v, 0.70), to: paceAt(v, 0.58) },
    { key: 'M', label: 'Marathon', use: 'Sortie longue avec du rythme', pace: t(42195) / 42.195 },
    { key: 'S', label: 'Semi', use: 'Blocs longs (3 × 3 km…)', pace: t(21097.5) / 21.0975 },
    { key: 'T', label: 'Seuil', use: '2 × 8 min, 3 × 2000 m…', pace: paceAt(v, 0.88) },
    { key: '10', label: '10 km', use: '1000 à 2000 m', pace: t(10000) / 10 },
    { key: 'I', label: 'VMA', use: '800 à 1200 m', pace: paceAt(v, 1) },
    { key: 'R', label: 'Vitesse', use: '200 à 400 m, récup complète', pace: paceAt(v, 1.07) },
  ];
}

/** Durée d'un fractionné à une allure : « 1:13 » pour 400 m à 3:03/km. */
export const splitTime = (paceSec, meters) => fmtDuration(Math.round(paceSec * meters / 1000));

/** Prédictions (temps équivalents) pour la carte Perfs et le coach. */
export function predictions(v) {
  return [['5 km', 5000], ['10 km', 10000], ['Semi', 21097.5], ['Marathon', 42195]]
    .map(([label, m]) => ({ label, t: raceTime(v, m), pace: raceTime(v, m) / (m / 1000) }));
}

/** Résumé texte pour le coach Claude. */
export function pacesForCoach() {
  const ref = reference();
  if (!ref) return null;
  const tab = paceTable(ref.vdot);
  return {
    reference: `${ref.label} en ${fmtDuration(ref.t)} le ${ref.date} (VDOT ${ref.vdot.toFixed(1)})`,
    allures_min_km: Object.fromEntries(tab.map((p) => [p.label, p.pace ? fmtPace(p.pace) : `${fmtPace(p.from)}-${fmtPace(p.to)}`])),
    predictions: Object.fromEntries(predictions(ref.vdot).map((p) => [p.label, fmtDuration(p.t)])),
  };
}
