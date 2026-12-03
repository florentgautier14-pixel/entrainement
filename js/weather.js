// Météo via Open-Meteo (gratuit, sans clé) : 7 jours passés + 14 jours de prévisions.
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

/** Rafraîchit les prévisions si elles datent de plus de 3 h (ou si force). */
export function refreshWeather(force = false) {
  const loc = getWeatherLoc();
  if (!loc || !navigator.onLine) return Promise.resolve(null);
  if (!force && Date.now() - (getWeather().fetchedAt || 0) < STALE) return Promise.resolve(null);
  if (running) return running;
  const url = `${FORECAST}?latitude=${loc.lat}&longitude=${loc.lon}&daily=${DAILY}&timezone=Europe%2FParis&past_days=7&forecast_days=14&wind_speed_unit=kmh`;
  running = fetch(url)
    .then((r) => { if (!r.ok) throw new Error(`Météo : erreur ${r.status}`); return r.json(); })
    .then((j) => {
      const d = j.daily;
      const days = {};
      d.time.forEach((date, i) => {
        days[date] = {
          code: d.weather_code[i],
          tmax: d.temperature_2m_max[i],
          tmin: d.temperature_2m_min[i],
          rainProb: d.precipitation_probability_max[i],
          rain: d.precipitation_sum[i],
          wind: d.wind_speed_10m_max[i],
          gust: d.wind_gusts_10m_max[i],
          dir: d.wind_direction_10m_dominant[i],
        };
      });
      setMeta('weather', { days, fetchedAt: Date.now() });
      return days;
    })
    .catch((e) => { console.warn(e); return null; })
    .finally(() => { running = null; });
  return running;
}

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
