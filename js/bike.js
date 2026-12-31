// Vélo d'intérieur (v6.5) : traduit une séance de course en séance de vélo équivalente.
//
// Repères : à effort facile, il faut rouler plus longtemps que courir (×1,3 ici, bas de la
// fourchette 1,3-1,5 des coachs, pour tenir le midi) ; à haute intensité, on garde les mêmes
// blocs. Le vélo entretient le cardio, pas la foulée ni la résistance aux chocs : la sortie
// longue et l'allure marathon restent en course à pied sauf cas de force majeure.
import { planPaces } from './plan.js';

const EASY_RATIO = 1.3;
const MAX_EASY_MIN = 90;
const MAX_LONG_MIN = 120;
const EASY_PACE = 315; // s/km, footing habituel (~5:15)

export const BIKE_SPORTS = new Set(['Ride', 'VirtualRide', 'EBikeRide', 'MountainBikeRide', 'EMountainBikeRide', 'GravelRide', 'Velomobile', 'Handcycle']);

const EASY_TXT = 'Souple, 85-95 tr/min, tu peux parler (effort 3-4/10)';
const round5 = (n) => Math.round(n / 5) * 5;

export const fmtMin = (min) => {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

const isRace = (s) => /^🏁/.test(s.title || '') || s.code === '🏁';
const racePace = (s) => !!(s.struct && s.struct.pace === 'race') || /^Rappel/.test(s.title || '');

/** Une séance de course prévue (hors course) peut passer à vélo. */
export const canBike = (s) => !!(s && s.kind === 'run' && s.status === 'planned' && !isRace(s));

/** Le vélo est-il un bon remplaçant ? { level: 'good' | 'ok' | 'avoid', text } */
export function bikeFit(s) {
  if (s.variant) return { level: 'avoid', text: 'La sortie longue prépare les jambes aux chocs du marathon, le vélo non. À garder en course, sauf douleur ou météo impossible.' };
  if (racePace(s)) return { level: 'avoid', text: "Le but est d'apprendre l'allure de course à tes jambes : le vélo ne le fait pas. À garder en course si tu peux." };
  if (s.quality) return { level: 'ok', text: 'Bon pour le cardio, sans les chocs. De temps en temps seulement : la foulée rapide se travaille en courant.' };
  if (/ligne/i.test(s.title || '')) return { level: 'ok', text: 'Le footing se remplace bien, mais tu perds les lignes droites. À refaire un autre jour.' };
  return { level: 'good', text: 'Le meilleur choix : même travail d’endurance, et tes genoux se reposent.' };
}

function easy(km, max = MAX_EASY_MIN) {
  const ideal = (km * EASY_PACE / 60) * EASY_RATIO;
  const min = Math.max(30, Math.min(max, round5(ideal)));
  // Plafonnée, la séance compte pour moins de km.
  return { min, eq: Math.round(Math.min(1, min / ideal) * km) };
}

const EFFORT = { T: '7/10, dur mais régulier', race: '7/10, régulier', 10: '8/10', I: '9/10', R: '9/10' };

/** Séance de vélo équivalente : { title, detail, min, eq, hard }. eq = km de course équivalents. */
export function bikeFor(s, { soft = false } = {}) {
  const st = s.struct;
  if (!soft && s.quality && st) {
    const pace = (planPaces() || {})[st.pace] || 240;
    let sec = st.sec || (st.m / 1000) * pace;
    if (st.pace === 'T') sec *= 1.25; // au seuil, le vélo demande un peu plus de temps
    sec = sec < 120 ? Math.round(sec / 10) * 10 : Math.round(sec / 30) * 30;
    const how = st.hill ? 'grosse résistance, 60-70 tr/min, 9/10' : `${EFFORT[st.pace] || '8/10'}, 90-100 tr/min`;
    const min = Math.round(15 + (st.n * sec + (st.n - 1) * st.rec) / 60 + 10);
    return {
      title: `Vélo · ${st.hill ? 'côtes' : st.pace === 'T' ? 'seuil' : 'fractionné'}`,
      detail: `15 min en montant doucement · ${st.n} × ${durTxt(sec)} (${how}), récup ${durTxt(st.rec)} souple · 10 min souple`,
      min, eq: s.km, hard: true,
    };
  }
  const { min, eq } = easy(Number(s.km) || 8, s.variant ? MAX_LONG_MIN : MAX_EASY_MIN);
  return { title: s.variant ? 'Vélo long' : 'Vélo souple', detail: EASY_TXT, min, eq, hard: false };
}

const durTxt = (sec) => (sec < 60 ? `${sec} s` : sec % 60 ? `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')}` : `${sec / 60} min`);

/** Km de course équivalents d'une séance vélo, au prorata de la durée faite (plafonné à 1,5 fois le prévu). */
export function bikeEq(s) {
  if (!s || s.kind !== 'bike') return 0;
  const r = s.planMin ? (Number(s.min) || 0) / s.planMin : 1;
  return Math.round((Number(s.eq) || 0) * Math.min(1.5, r));
}
