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

for (const route of ['', 'semaine', 'defi', 'flamme', 'renfo', 'renfo/A', 'renfo/jour', 'journal', 'perfs', 'forme', 'coach', 'reglages']) {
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

// Défi : valider la journée depuis la page prolonge la série, objectifs datés au bon jour.
await page.goto('http://localhost:8080/#/defi');
await page.waitForTimeout(400);
await page.locator('[data-act="pushups"]').click();
await page.locator('[data-act="pull+"]').click();
const fl = await page.evaluate(async () => {
  const { challenge } = await import('./js/challenge.js');
  const { todayKey, addDays } = await import('./js/dates.js');
  const c = challenge(todayKey());
  return { count: c.count, n: c.next.n, ok: c.next.date === addDays(todayKey(), 5), num: document.querySelector('.fl-num b').textContent };
});
if (fl.count !== 2 || fl.n !== 7 || !fl.ok || fl.num !== '2') errors.push(`Défi : série ou objectif faux ${JSON.stringify(fl)}`);

// Défi dans le défi : monter d'un niveau, redescendre, dose qui augmente avec les semaines.
await page.locator('[data-act="lvl+"][data-kind="push"]').click();
const lv = await page.evaluate(async () => {
  const v = await import('./js/data/variants.js');
  const { todayKey, addDays } = await import('./js/dates.js');
  const t = todayKey();
  const up = v.currentVariant('push', t);
  const later = v.currentVariant('push', addDays(t, 8)).dose;
  v.moveLevel('push', -1, t);
  const back = v.currentVariant('push', t);
  return [up.id, up.dose, later, back.id, Object.keys(back.done).length].join();
});
if (lv !== 'inclinee,5,10,lente,0') errors.push(`Variantes : niveaux faux ${lv}`);

// Renfo : s'ouvre par pompes, récup, tractions, et la validation note la routine du jour.
await page.evaluate(async () => {
  const s = await import('./js/streak.js');
  const { todayKey } = await import('./js/dates.js');
  s.updateDaily(todayKey(), { pushups: false, pullups: 0 });
});
await page.goto('http://localhost:8080/#/renfo/B');
await page.waitForTimeout(400);
if (process.env.SHOT_RENFO) await page.screenshot({ path: `${process.env.SHOT_RENFO}-1.png` });
await page.locator('[data-act="start"]').click();
await page.waitForTimeout(3600);
const names = [await page.locator('#name').innerText()];
if (process.env.SHOT_RENFO) await page.screenshot({ path: `${process.env.SHOT_RENFO}-2.png` });
for (let n = 0; n < 4; n++) { await page.locator('#mainBtn').click(); names.push(await page.locator('#name').innerText()); }
if (names.join() !== 'Pompes,Récup,Tractions,Récup,Relevés de jambes suspendu') errors.push(`Renfo : ouverture fausse ${names}`);
await page.locator('.pl-stop').click();
await page.locator('.sheet [data-a="finish"]').click();
if (process.env.SHOT_RENFO) await page.screenshot({ path: `${process.env.SHOT_RENFO}-3.png` });
await page.locator('[data-act="pull+"]').click();
await page.locator('[data-act="validate"]').click();
await page.waitForTimeout(600);
const rt = await page.evaluate(async () => {
  const s = await import('./js/streak.js');
  const r = await import('./js/data/renfo.js');
  const { todayKey } = await import('./js/dates.js');
  const d = s.getDaily(todayKey());
  return [d.pushups, d.pullups, s.currentStreak(todayKey()).count, r.buildSteps('B')[0].ex].join();
});
if (rt !== 'true,9,2,releves') errors.push(`Renfo : routine mal notée ${rt}`);
await page.keyboard.press('Escape');
const long = await page.evaluate(async () => {
  const r = await import('./js/data/renfo.js');
  return r.LETTERS.filter((l) => r.sessionDuration(l) > 900 || r.buildSteps(l).some((x) => ['pompes', 'tractions'].includes(x.ex)));
});
if (long.length) errors.push(`Renfo : plus de 15 min, ou pompes / tractions en double (${long})`);
const desc = await page.evaluate(async () => {
  const r = await import('./js/data/renfo.js');
  const { renfoDetail } = await import('./js/planner.js');
  return r.LETTERS.filter((l) => !/^Pompes · Tractions · /.test(r.exerciseSummary(l)) || !/^Pompes \+ tractions/.test(renfoDetail(l)));
});
if (desc.length) errors.push(`Renfo : pompes et tractions absentes de la description (${desc})`);
// Déjà fait aujourd'hui : la séance commence directement par le spécialisé.
await page.goto('http://localhost:8080/#/renfo/B');
await page.waitForTimeout(400);
if (!/20 pompes et tractions déjà notées/.test(await page.locator('#view').innerText())) errors.push('Renfo : rien n’indique que la routine est déjà faite');
if (!/Relevés/.test(await page.locator('.ex-card b').first().innerText())) errors.push('Renfo : pompes redemandées alors que la routine est faite');

// Course test pendant une prépa marathon : semaine allégée, course le jour J, jours faciles ensuite.
await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('entrainement');
  r.onsuccess = () => {
    const t = r.result.transaction(['meta'], 'readwrite');
    const m = t.objectStore('meta');
    m.put({ key: 'goal', value: { name: 'Marathon', date: '2027-06-13', dist: 'Marathon' } });
    m.put({ key: 'startWeek', value: '2026-11-30' });
    m.put({ key: 'planRev', value: 2 });
    m.delete('races');
    t.oncomplete = res;
  };
}));
await page.reload();
await page.waitForTimeout(800);
const plan = await page.evaluate(async () => {
  const p = await import('./js/plan.js');
  const { ensureWeek, sessionsOn } = await import('./js/planner.js');
  const { weekKeys } = await import('./js/dates.js');
  const out = {};
  for (const mon of ['2027-03-15', '2027-03-22', '2027-03-29', '2027-04-05', '2027-04-12', '2027-04-19']) {
    ensureWeek(mon);
    const t = p.weekTarget(mon);
    out[mon] = { key: t.phase.key, max: t.max, days: weekKeys(mon).map((k) => sessionsOn(k).map((s) => `${s.title} ${s.km ?? ''}${s.quality ? ' [Q]' : ''}`.trim())) };
  }
  return out;
});
if (process.env.PLAN) console.log(JSON.stringify(plan, null, 1));
const wRace = plan['2027-03-29'];
const wAfter = plan['2027-04-05'];
if (plan['2027-03-22'].key === 'recup' || wRace.key !== 'test' || wRace.max >= plan['2027-03-22'].max) errors.push('Course test : semaine non allégée');
if (!/Côte 112.*\[Q\]/.test(wRace.days[6].join()) || wRace.days[6].length !== 1) errors.push(`Course test : absente le jour J (${wRace.days[6]})`);
if (wAfter.days.slice(0, 3).flat().some((s) => /\[Q\]/.test(s)) || !/\[Q\]/.test(wAfter.days[3].join())) errors.push('Course test : pas de jours faciles après');
// Le formulaire supprime puis recrée la course.
await page.goto('http://localhost:8080/#/');
await page.waitForTimeout(400);
const races = () => page.evaluate(async () => (await import('./js/plan.js')).getRaces());
await page.locator('[data-act="plan"]').first().click();
await page.locator('.pl-races [data-id]').click();
await page.locator('[data-a="rdel"]').click();
if ((await races()).length) errors.push('Course test : suppression sans effet');
await page.locator('[data-act="plan"]').first().click();
await page.locator('.pl-races .add').click();
await page.fill('#rName', 'Test');
await page.fill('#rDate', '2027-04-04');
await page.locator('[data-a="rsave"]').click();
if ((await races())[0]?.date !== '2027-04-04') errors.push('Course test : ajout sans effet');

// Vélo d'intérieur : avis selon l'intensité, aller-retour, Strava, vélo hebdo dans la semaine type.
const velo = await page.evaluate(async () => {
  const P = await import('./js/planner.js');
  const B = await import('./js/bike.js');
  const { state } = await import('./js/db.js');
  const { setWeekDay, resetFutureWeeks, weekTarget } = await import('./js/plan.js');
  const { applyToPlan } = await import('./js/strava/sync.js');
  const { todayKey, mondayOf, addDays, weekKeys } = await import('./js/dates.js');
  const out = [];
  const mon = '2027-02-15';
  P.ensureWeek(mon);
  const day = (n) => P.sessionsOn(addDays(mon, n)).find((s) => s.kind !== 'renfo');
  const [ef, q, sl] = [0, 1, 6].map(day);
  if (B.bikeFit(ef).level !== 'good' || B.bikeFit(sl).level !== 'avoid' || !q.quality || B.bikeFit(q).level === 'good') out.push('avis selon l’intensité');
  const snap = (s) => JSON.stringify([s.kind, s.title, s.detail, s.km, s.code, s.struct, s.quality]);
  const before = snap(q);
  P.replaceByBike(q.id);
  const b = P.getSession(q.id);
  if (b.kind !== 'bike' || !b.hard || b.quality || !/×/.test(b.detail)) out.push(`qualité à vélo ${JSON.stringify(b)}`);
  P.restoreRun(q.id);
  if (snap(P.getSession(q.id)) !== before) out.push('retour à la course');
  // Vélo Strava deux fois plus court que prévu : séance cochée, moitié des km équivalents, 0 km de course.
  P.replaceByBike(ef.id);
  const act = { id: 9001, name: 'Zwift', sport: 'VirtualRide', run: false, date: ef.date, epoch: 1, km: 25, moving: P.getSession(ef.id).planMin * 30 };
  state.activities.set(9001, act);
  applyToPlan();
  const f = P.getSession(ef.id);
  if (f.status !== 'done' || f.stravaId !== 9001 || Math.abs(P.weekBikeEq(mon) - f.eq / 2) > 0.6 || P.weekKm(mon) !== 0) out.push(`Strava ${JSON.stringify(f)}`);
  state.activities.delete(9001);
  // Vélo fixe le mercredi : le volume de la semaine (course + équivalent) reste celui du plan.
  const m2 = '2027-03-08';
  const total = () => weekKeys(m2).flatMap(P.sessionsOn).reduce((t, s) => t + (s.kind === 'run' ? s.km : s.eq || 0), 0);
  P.ensureWeek(m2);
  const t0 = total();
  setWeekDay(3, { run: 'velo' });
  resetFutureWeeks(todayKey() < m2 ? todayKey() : mondayOf(m2));
  P.ensureWeek(m2);
  const w = P.sessionsOn(addDays(m2, 2)).find((s) => s.kind === 'bike');
  if (!w || Math.abs(total() - t0) > 6) out.push(`vélo hebdo ${JSON.stringify(w)}, total ${t0} puis ${total()}, visé ${weekTarget(m2).max}`);
  P.sessionsOn(todayKey()).filter((s) => s.kind !== 'renfo').forEach((s) => P.deleteSession(s.id));
  P.addRun(todayKey());
  return out;
});
errors.push(...velo.map((e) => `Vélo : ${e}`));
// Le même parcours au doigt : remplacer, valider, retrouver le vélo dans la semaine et le journal.
await page.goto('http://localhost:8080/#/semaine');
await page.waitForTimeout(400);
await page.goto('http://localhost:8080/#/');
await page.waitForTimeout(400);
const shot = (n) => process.env.SHOT_VELO && page.screenshot({ path: `${process.env.SHOT_VELO}-${n}.png` });
await page.locator('.trow.run [data-act="menu"]').click();
await page.locator('.sheet [data-a="bike"]').click();
await shot('1');
await page.locator('.sheet [data-a="same"]').click();
await page.waitForTimeout(300);
await shot('2');
await page.locator('.trow.bike [data-act="toggle"]').click();
await page.locator('.sheet [data-a="ok"]').click();
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await shot('3');
if (!/à vélo/.test(await page.locator('.wk2-total').innerText())) errors.push('Vélo : absent du total de la semaine');
for (const r of ['journal', 'semaine', 'reglages', 'forme']) {
  await page.goto(`http://localhost:8080/#/${r}`);
  await page.waitForTimeout(400);
  if (/Oups, erreur d'affichage/.test(await page.locator('#view').innerText())) errors.push(`Vélo : #/${r} en erreur`);
  await shot(r);
}

await browser.close();
server.close();
if (errors.length) {
  console.error(`❌ ${errors.length} erreur(s) :\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('✅ Tous les écrans s’affichent sans erreur.');
