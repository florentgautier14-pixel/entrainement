// Envoi d'une séance de qualité sur la montre (v5.3) : la séance est créée dans le calendrier
// Intervals.icu (même clé API que la forme), qui la transmet à Garmin Connect si l'option
// « Upload planned workouts » est cochée dans Intervals.icu → Settings → Garmin.
import { getIntervals } from './intervals.js';
import { planPaces } from '../plan.js';
import { fmtPace } from '../paces.js';

const BASE = 'https://intervals.icu/api/v1/athlete/0';

/** Plage d'allure Intervals : « 4:28/km-5:12/km Pace » (plus rapide d'abord). */
const range = (fast, slow) => `${fmtPace(fast)}/km-${fmtPace(slow)}/km Pace`;

/** Texte de séance au format du « workout builder » d'Intervals.icu. */
export function workoutText(s) {
  const st = s.struct;
  const p = planPaces() || {};
  const slowE = p.E || 330;                  // borne lente du footing (s/km), 5:30 par défaut
  const easy = range(slowE, slowE + 40);     // échauffement / retour au calme : footing tranquille
  const recov = range(slowE + 30, slowE + 120);
  const target = st.hill ? 'en côte, vite' : p[st.pace] ? `${fmtPace(p[st.pace] - 3)}/km-${fmtPace(p[st.pace] + 3)}/km Pace` : '';
  const work = st.m ? `${st.m % 1000 === 0 ? `${st.m / 1000}km` : `${st.m}mtr`}` : `${st.sec % 60 === 0 ? `${st.sec / 60}m` : `${st.sec}s`}`;
  const rec = st.rec % 60 === 0 ? `${st.rec / 60}m` : `${st.rec}s`;
  const wu = st.wu ?? 1200;
  const cd = st.cd ?? 600;
  return [
    `- Échauffement ${Math.round(wu / 60)}m ${easy}`,
    '',
    `Série ${st.n}x`,
    `- ${work} ${target}`.trim(),
    `- Récup ${rec} ${recov}`,
    '',
    ...(cd ? [`- Retour au calme ${Math.round(cd / 60)}m ${easy}`] : []),
  ].join('\n');
}

export const canSendToWatch = (s) => !!(s && s.quality && s.struct && getIntervals().apiKey);

/** Crée (ou met à jour) la séance dans le calendrier Intervals.icu. */
export async function sendToWatch(s) {
  const { apiKey } = getIntervals();
  let r;
  try {
    r = await fetch(`${BASE}/events?upsertOnUid=true`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'WORKOUT',
        type: 'Run',
        uid: `entrainement-${s.id}`,
        name: s.title,
        start_date_local: `${s.date}T00:00:00`,
        description: workoutText(s),
      }),
    });
  } catch {
    throw new Error('Pas de réseau : envoi vers Intervals.icu impossible.');
  }
  if (r.status === 401 || r.status === 403) throw new Error('Intervals.icu refuse la clé (droit d’écriture ?).');
  if (!r.ok) throw new Error(`Intervals.icu : erreur ${r.status}.`);
  return r.json();
}
