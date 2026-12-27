// Zusammenspiel: Läufe, Alltag und Pausen mit Serie, Quests, Erfolgen, Ernährung und Monatsrückblick
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { state, reset } from './env.mjs';
import { fresh, weekQuests, weekGoal, XP } from '../js/game.js';
import { goalFor, changeFood, isTrainDay, plannedDays } from '../js/nutrition.js';
import { monthStats, ymOf } from '../js/month.js';
import { backupStatus } from '../js/backup.js';
import { addPause } from '../js/recovery.js';
import { makePlan } from '../js/runplan.js';
import { todayKey, addDays, weekStart } from '../js/util.js';

const DAY = 864e5, W = 7 * DAY, BENCH = 'Barbell_Bench_Press_-_Medium_Grip';
const wo = (ts) => ({ id: 'w' + ts, name: 'x', start: ts, end: ts + 36e5, bw: 80, items: [{ exId: BENCH, sets: [{ r: 8, w: 60, done: true, warm: false }] }] });
const run = (ts, km = 6, x = {}) => ({ id: 'a' + ts, sport: 'run', start: ts, dist: km * 1000, dur: km * 400, el: km * 400, hr: 145, up: 50, auto: 'easy', ...x });
const mon = () => weekStart(Date.now());
// Volle Wochen: n Trainings je Woche, 1 = letzte Woche
const weeks = (list, make) => list.flatMap(([w, n]) => Array.from({ length: n }, (_, i) => make(weekStart(mon() - w * W + 3 * 36e5) + i * DAY + 10 * 36e5)));
const me = async () => { await reset(); Object.assign(state.profile, { goal: 'recomp', days: 3, height: 180, age: 25 }); state.bodyweight = [{ d: '2026-01-01', kg: 80 }]; };

test('Lauftage dazuzunehmen macht die bestehende Serie nie schlechter', async () => {
  await me(); state.workouts = weeks([[4, 3], [3, 3], [2, 3], [1, 3]], wo).sort((a, b) => a.start - b.start);
  const before = fresh(); assert.equal(before.streak, 4);
  state.week.run = [1, 3, 5]; const after = fresh();
  assert.equal(after.goalW.all, 6); assert.equal(after.streak, 4); assert.ok(after.xp >= before.xp);
});
test('Läufe zählen fürs Wochenziel, für XP, Rekorde und Doppelschicht', async () => {
  await me(); state.week.run = [1, 3]; state.workouts = weeks([[1, 2]], wo); const base = fresh();
  state.activities = [...weeks([[1, 3]], (t) => run(t, 5, { best: { 5000: 2000 - ((t / DAY) | 0) % 7 } })), run(mon() - 40 * DAY, 5, { best: { 5000: 2300 } })].sort((a, b) => a.start - b.start);
  const G = fresh(); assert.equal(G.weeks.find((w) => w.ws === weekStart(mon() - W + 3 * 36e5)).st, 'perfect');
  assert.equal(G.tot.runs, 4); assert.ok(G.tot.runPrs >= 1); assert.equal(G.tot.duo, 2); assert.ok(G.parts.xpRun >= 4 * (XP.act + 5 * XP.km)); assert.ok(G.xp > base.xp);
  state.settings.mod = { run: false }; assert.equal(fresh().parts.xpRun, 0); assert.equal(weekGoal().all, 3);
});
test('Pause hält die Serie, ohne ein Schutzschild zu kosten', async () => {
  await me(); state.workouts = weeks([[4, 3], [3, 3], [1, 3]], wo).sort((a, b) => a.start - b.start); assert.equal(fresh().streak, 1);
  const m2 = todayKey(new Date(weekStart(mon() - 2 * W + 3 * 36e5))); addPause(m2, addDays(m2, 5), 'ill');
  const G = fresh(); assert.equal(G.streak, 3); assert.equal(G.weeks.find((w) => w.st === 'pause').n, 0);
});
test('Vierte Quest nur für Läufer, passend zum Laufplan', async () => {
  await me(); assert.equal(weekQuests().list.length, 3);
  const real = Date.now, kinds = new Set();
  try { for (let i = 0; i < 6; i++) { await me(); const now = real() + i * W; Date.now = () => now; state.week = { gym: [0, 2, 4], run: [1, 3, 5], long: 5 }; state.run.goal = { dist: 10000, date: addDays(todayKey(new Date(now)), 70), time: 3600 }; makePlan(todayKey(new Date(now))); const L = weekQuests().list; assert.equal(L.length, 4); const q = L[3]; assert.ok(q.of > 0 && q.of < 80 && q.t !== 'Quest', JSON.stringify(q)); kinds.add(q.k); } }
  finally { Date.now = real; }
  assert.deepEqual([...kinds].sort(), ['km', 'long', 'runs']);
});
test('Erfolge: Lauf- und Alltagserfolge kommen dazu, alte bleiben, IDs eindeutig', async () => {
  await me(); const G = fresh(), ids = G.ach.map((a) => a.id); assert.equal(new Set(ids).size, ids.length);
  for (const x of ['train-0', 'protein-2', 'obsidian', 'km-0', 'long-2', 'hm2', 'check-1']) assert.ok(ids.includes(x), x);
  state.activities = [run(Date.now() - DAY, 21.2, { type: 'race', best: { 5000: 1700, 10000: 3500, 21097.5: 7100 } })];
  const done = fresh().ach.filter((a) => a.done).map((a) => a.id); for (const x of ['run1', 'r5', 'r10', 'hm', 'hm2', 'race', 'long-2']) assert.ok(done.includes(x), x);
});
test('Läufe anrechnen: nur wenn eingeschaltet, nur am Lauftag, alte Tage bleiben unverändert', async () => {
  await me(); const k = todayKey(), y = addDays(k, -1); state.activities = [run(Date.now() - 36e5, 10, { kcal: 800 }), run(Date.now() - DAY - 36e5, 10, { id: 'b', kcal: 800 })].sort((a, b) => a.start - b.start);
  const g0 = goalFor(k).kcal; changeFood(() => { state.settings.foodSplit = { on: false, pct: 25, wd: [], act: true }; });
  assert.equal(goalFor(k).kcal, g0 + 400); assert.equal(goalFor(k).extra, 400); assert.equal(goalFor(y).kcal, g0, 'gestern galt das alte Ziel'); assert.equal(goalFor(addDays(k, 1)).kcal, g0);
});
test('Trainingstage fürs Essen kommen aus dem Wochenplan, eigene Auswahl geht vor', async () => {
  await me(); state.week = { gym: [0, 2], run: [2, 5], long: 5 }; assert.deepEqual(plannedDays(), [0, 2, 5]);
  const nextSat = Array.from({ length: 7 }, (_, i) => addDays(todayKey(), i + 1)).find((x) => new Date(x + 'T12:00').getDay() === 6); assert.equal(isTrainDay(nextSat), true);
  state.settings.foodSplit.wd = [1]; assert.equal(isTrainDay(nextSat), false);
});
test('Monatsrückblick und Backup-Erinnerung kennen Läufe', async () => {
  await me(); const t = Date.now() - 36e5; state.activities = [run(t - 60 * DAY, 5, { id: 'x' }), run(t, 8)]; const S = monthStats(ymOf(new Date(t)));
  assert.equal(S.runs, 1); assert.equal(S.km, 8); assert.equal(S.total, 1); assert.equal(backupStatus().runs, 2); assert.equal(backupStatus().due, true);
});
test('Offline-Liste: jede Datei der App ist drin und vorhanden', async () => {
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8'), list = [...sw.slice(0, sw.indexOf('];')).matchAll(/'([\w./-]+\.\w+)'/g)].map((m) => m[1]);
  for (const f of list) await readFile(new URL('../' + f, import.meta.url));
  // Von app.js aus alle Importe verfolgen
  const seen = new Set(), go = async (f) => { if (seen.has(f)) return; seen.add(f); const s = await readFile(new URL('../js/' + f, import.meta.url), 'utf8'); for (const m of s.matchAll(/^import[^;]*?from '\.\/([\w-]+\.js)'/gm)) await go(m[1]); };
  await go('app.js'); for (const f of seen) assert.ok(list.includes('js/' + f), `${f} fehlt in sw.js`);
  assert.ok((await readdir(new URL('../js/', import.meta.url))).length >= seen.size);
});
test('Dateifelder für Läufe schränken nichts ein, sonst graut iOS FIT und GPX aus', async () => {
  const s = await readFile(new URL('../js/runui.js', import.meta.url), 'utf8'), f = s.match(/<input type="file"[^>]*>/g);
  assert.ok(f.length >= 3); for (const x of f) assert.ok(!x.includes('accept'), x);
});
