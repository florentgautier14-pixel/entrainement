// Météo via Open-Meteo (gratuit, sans clé) : 7 jours passés + 14 jours de prévisions.
// Accueil : météo du midi (12h-14h), Météo-France pour J à J+3, modèle par défaut au-delà.
// La position (ville choisie ou GPS) reste sur le téléphone ; seules les coordonnées
// sont envoyées à Open-Meteo.
import { getMeta, setMeta } from './db.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant';
const STALE = 3 * 3600 * 1000;

export const getWeatherLoc = () => getMeta('weatherLoc', null);
export const getWeather = () => getMeta('weather', { days: {} });

export async function searchCity(name) {
  const r = await fetch(`${GEOCODE}?name=${encodeURIComponent(name)}&count=5&language=fr&format=json`);
  if (!r.ok) throw new Error('Recherche de ville impossible.');
  const j = await r.json();
  return (j.results || []).map((c) => ({ name: c.name, region: [c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude }));
}

export async function setWeatherLoc(loc) {
  await setMeta('weatherLoc', loc);
  await setMeta('weather', { days: {}, fetchedAt: 0 });
  return refreshWeather(true);
}

export function useGps() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Position non disponible sur cet appareil.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ name: 'Ma position', region: '', lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 }),
      () => reject(new Error('Position refusée : autorise-la ou choisis une ville.')),
      { timeout: 10000, maximumAge: 3600 * 1000 },
    );
  });
}

let running = null;

const HOURLY = 'weather_code,temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m';
const MIDI = [12, 13, 14]; // créneau de la séance du midi
// Gravité des codes WMO, pour garder le moment le plus défavorable du créneau.
const severity = (c) => (c == null ? -1 : c >= 95 ? 9 : c >= 71 && c <= 77 ? 8 : c === 85 || c === 86 ? 8 : c >= 61 && c <= 67 ? 7 : c >= 80 && c <= 82 ? 6 : c >= 51 && c <= 57 ? 5 : c === 45 || c === 48 ? 4 : c);

const fetchJson = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`Météo : erreur ${r.status}`); return r.json(); });

/** Météo du midi (12h-14h) par jour : pire icône, pluie et vent du créneau, température de 13 h. */
function midday(h) {
  const out = {};
  if (!h || !h.time) return out;
  h.time.forEach((t, i) => {
    const hour = Number(t.slice(11, 13));
    if (!MIDI.includes(hour)) return;
    const date = t.slice(0, 10);
    const m = (out[date] ||= { code: null, temp: null, rainProb: null, rain: 0, wind: null, gust: null, n: 0 });
    const v = (k) => (h[k] ? h[k][i] : null);
    if (v('weather_code') == null) return;
    m.n++;
    if (severity(v('weather_code')) > severity(m.code)) m.code = v('weather_code');
    if (hour === 13 || m.temp == null) m.temp = v('temperature_2m');
    if (v('precipitation_probability') != null) m.rainProb = Math.max(m.rainProb ?? 0, v('precipitation_probability'));
    m.rain += v('precipitation') || 0;
    m.wind = Math.max(m.wind ?? 0, v('wind_speed_10m') ?? 0);
    m.gust = Math.max(m.gust ?? 0, v('wind_gusts_10m') ?? 0);
  });
  Object.keys(out).forEach((d) => { if (!out[d].n) delete out[d]; else delete out[d].n; });
  return out;
}

/** Rafraîchit les prévisions si elles datent de plus de 3 h (ou si force). */
export function refreshWeather(force = false) {
  const loc = getWeatherLoc();
  if (!loc || !navigator.onLine) return Promise.resolve(null);
  if (!force && Date.now() - (getWeather().fetchedAt || 0) < STALE) return Promise.resolve(null);
  if (running) return running;
  const base = `${FORECAST}?latitude=${loc.lat}&longitude=${loc.lon}&timezone=Europe%2FParis&wind_speed_unit=kmh`;
  // Modèle par défaut sur 3 semaines, et Météo-France (AROME / ARPEGE), plus précis, pour J à J+3.
  const all = fetchJson(`${base}&daily=${DAILY}&hourly=${HOURLY}&past_days=7&forecast_days=14`);
  const mf = fetchJson(`${base}&hourly=${HOURLY}&models=meteofrance_seamless&past_days=1&forecast_days=4`).catch((e) => { console.warn(e); return null; });
  running = Promise.all([all, mf])
    .then(([j, f]) => {
      const d = j.daily;
      const mid = midday(j.hourly);
      const midMf = midday(f && f.hourly);
      const days = {};
      d.time.forEach((date, i) => {
        const def = mid[date] || null;
        const fr = midMf[date] || null;
        // Météo-France ne donne pas de probabilité de pluie : on garde celle du modèle par défaut.
        const m = fr ? { ...fr, rainProb: fr.rainProb ?? def?.rainProb ?? null, src: 'mf' } : def;
        days[date] = {
          code: d.weather_code[i],
          tmax: d.temperature_2m_max[i],
          tmin: d.temperature_2m_min[i],
          rainProb: d.precipitation_probability_max[i],
          rain: d.precipitation_sum[i],
          wind: d.wind_speed_10m_max[i],
          gust: d.wind_gusts_10m_max[i],
          dir: d.wind_direction_10m_dominant[i],
          mid: m,
        };
      });
      setMeta('weather', { days, fetchedAt: Date.now(), v: 2 });
      return days;
    })
    .catch((e) => { console.warn(e); return null; })
    .finally(() => { running = null; });
  return running;
}

/** Les données d'avant la v4.3 n'ont pas la météo du midi : à recharger. */
export const weatherOutdated = () => getWeatherLoc() && getWeather().v !== 2;

// Codes météo WMO → icône + libellé.
export function weatherIcon(code) {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '☁️'; // brouillard : l'emoji 🌫️ s'affiche mal sur Android
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '🌨️';
  if (code >= 80 && code <= 82) return '🌦️';
  if (code === 85 || code === 86) return '🌨️';
  if (code >= 95) return '⛈️';
  return '·';
}

export function weatherLabel(code) {
  if (code === 0) return 'Grand soleil';
  if (code === 1) return 'Plutôt ensoleillé';
  if (code === 2) return 'Éclaircies';
  if (code === 3) return 'Couvert';
  if (code === 45 || code === 48) return 'Brouillard';
  if (code >= 51 && code <= 57) return 'Bruine';
  if (code >= 61 && code <= 65) return 'Pluie';
  if (code === 66 || code === 67) return 'Pluie verglaçante';
  if (code >= 71 && code <= 77) return 'Neige';
  if (code >= 80 && code <= 82) return 'Averses';
  if (code === 85 || code === 86) return 'Averses de neige';
  if (code >= 95) return 'Orage';
  return '';
}

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
export const windDir = (deg) => (deg == null ? '' : DIRS[Math.round(deg / 45) % 8]);
