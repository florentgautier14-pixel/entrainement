// Test automatique (v5.2) : ouvre chaque écran de l'appli dans Chromium, taille téléphone,
// avec des données d'exemple, et échoue s'il y a une erreur JavaScript.
// Lancer : node tests/smoke.mjs   (sert le dossier sur http://localhost:8080)
import { chromium } from 'playwright';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const file = path.endsWith('/') ? `${path}index.html` : path;
    const body = await readFile(join(ROOT, file));
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(8080);

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 860 } });
page.on('pageerror', (e) => errors.push(`${page.url()} : ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()} : ${m.text()}`); });

await page.goto('http://localhost:8080/');
await page.waitForTimeout(1500);
// Données d'exemple : un record, un objectif, de la forme et des activités.
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('entrainement');
  r.onsuccess = () => {
    const t = r.result.transaction(['meta', 'activities', 'wellness'], 'readwrite');
    const today = new Date();
    const day = (n) => new Date(today.getTime() - n * 86400000).toISOString().slice(0, 10);
    const m = t.objectStore('meta');
    m.put({ key: 'manualPRs', value: { '10K': { t: 2146, date: day(20) } } });
    m.put({ key: 'goal', value: { name: 'Test', date: day(-90), dist: 'Semi', target: 4800 } });
    m.put({ key: 'intervals', value: { apiKey: 'x', lastSync: Date.now() } });
    for (let n = 0; n < 40; n++) {
      if (n % 2) t.objectStore('activities').put({ id: n, name: 'Run', sport: 'Run', run: true, date: day(n), epoch: 0, km: 9, moving: 2800, effort: 12 });
      t.objectStore('wellness').put({ date: day(n), hrv: 60, sleepScore: 85, restingHR: 46 });
    }
    t.oncomplete = res;
  };
}));
await page.reload();
await page.waitForTimeout(1200);

for (const route of ['', 'semaine', 'renfo', 'renfo/A', 'renfo/jour', 'journal', 'perfs', 'forme', 'coach', 'reglages']) {
  await page.goto(`http://localhost:8080/#/${route}`);
  await page.waitForTimeout(600);
  const txt = await page.locator('#view').innerText();
  if (/Oups, erreur d'affichage/.test(txt)) errors.push(`#/${route} : ${txt.slice(0, 200)}`);
}
// Panneaux principaux
await page.goto('http://localhost:8080/#/');
await page.waitForTimeout(500);
for (const sel of ['[data-act="plan"]', '[data-act="ready"]']) {
  if (await page.locator(sel).count()) { await page.locator(sel).first().click(); await page.waitForTimeout(300); await page.keyboard.press('Escape'); }
}

// Journal : compléter la routine d'hier (oubli de saisie) la valide et l'enregistre.
await page.goto('http://localhost:8080/#/journal');
await page.waitForTimeout(500);
const hier = await page.evaluate(async () => {
  const { todayKey, addDays } = await import('./js/dates.js');
  return addDays(todayKey(), -1);
});
if (!(await page.locator(`#cal [data-day="${hier}"]`).count())) await page.locator('[data-act="prev"]').click();
await page.locator(`#cal [data-day="${hier}"]`).click();
await page.locator('.sheet [data-a="push"]').click();
if (!/au moins 1 traction/.test(await page.locator('.j-rt-msg').innerText())) errors.push('Journal : le manque de traction n’est pas signalé');
for (let n = 0; n < 8; n++) await page.locator('.sheet [data-a="pull+"]').click();
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await page.waitForTimeout(300);
await page.reload();
await page.waitForTimeout(800);
const saved = await page.evaluate(async (k) => {
  const s = await import('./js/streak.js');
  const { todayKey } = await import('./js/dates.js');
  return { ...s.getDaily(k), count: s.currentStreak(todayKey()).count };
}, hier);
if (!saved.pushups || saved.pullups !== 8 || saved.count !== 1) errors.push(`Journal : routine d’hier mal enregistrée ${JSON.stringify(saved)}`);

await browser.close();
server.close();
if (errors.length) {
  console.error(`❌ ${errors.length} erreur(s) :\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('✅ Tous les écrans s’affichent sans erreur.');
