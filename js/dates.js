// Dates manipulées sous forme de clés locales "YYYY-MM-DD" (pas de souci de fuseau).

export const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const JOURS_LONG = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const pad = (n) => String(n).padStart(2, '0');

export function toKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Midi local : évite les décalages liés aux changements d'heure. */
export function fromKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export const todayKey = () => toKey(new Date());

export function addDays(k, n) {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** 1 = lundi … 7 = dimanche */
export const weekday = (k) => ((fromKey(k).getDay() + 6) % 7) + 1;

export const mondayOf = (k) => addDays(k, 1 - weekday(k));

export const weekKeys = (mon) => Array.from({ length: 7 }, (_, i) => addDays(mon, i));

/** Nombre de jours de a à b (b - a). */
export const diffDays = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000);

/** "Dim. 29 nov." */
export function fmtShort(k) {
  const d = fromKey(k);
  return `${JOURS[weekday(k) - 1]}. ${d.getDate()} ${MOIS[d.getMonth()]}`;
}

/** "29 nov." */
export function fmtDayMonth(k) {
  const d = fromKey(k);
  return `${d.getDate()} ${MOIS[d.getMonth()]}`;
}

/** "23 – 29 nov." ou "30 nov. – 6 déc." */
export function fmtWeekRange(mon) {
  const a = fromKey(mon);
  const b = fromKey(addDays(mon, 6));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MOIS[b.getMonth()]}`;
  return `${a.getDate()} ${MOIS[a.getMonth()]} – ${b.getDate()} ${MOIS[b.getMonth()]}`;
}

/** 1125 → "18:45", 3725 → "1:02:05" */
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** 9 → "9", 9.5 → "9,5" */
export const fmtKm = (km) => String(Math.round((km || 0) * 10) / 10).replace('.', ',');
