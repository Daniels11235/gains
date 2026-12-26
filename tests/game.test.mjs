import test from 'node:test';
import assert from 'node:assert/strict';
import { state, reset } from './env.mjs';
import { game, fresh, weekQuests, refreshQuests, questText, ACCENTS, markShown, syncSteps } from '../js/game.js';
import { monthStats, firstMonth, ymOf, ymShift } from '../js/month.js';
import { GOALS } from '../js/goals.js';
import { todayKey, weekStart } from '../js/util.js';
import { readFile } from 'node:fs/promises';

const DAY = 864e5, BENCH = 'Barbell_Bench_Press_-_Medium_Grip';
const set = (r, w) => ({ r, w, done: true, warm: false });
const wo = (ts, sets, exId = BENCH) => ({ id: 'w' + ts + exId, name: 'x', start: ts, end: ts + 36e5, bw: 80, items: [{ exId, sets }] });
const me = async (goal) => { await reset(); Object.assign(state.profile, { goal, days: 4, height: 180, age: 25 }); state.bodyweight = [{ d: '2026-01-01', kg: 80 }]; };

test('Quests: drei je Woche, alle mit Text, passend zum Ziel', async () => {
  const kinds = {};
  for (const goal of Object.keys(GOALS)) {
    kinds[goal] = new Set();
    // sechs Wochen durchspielen, damit jede Rotation drankommt
    const real = Date.now;
    try {
      for (let i = 0; i < 6; i++) {
        await me(goal);
        const now = real() + i * 7 * DAY; Date.now = () => now;
        state.food.log[todayKey(new Date(now - DAY))] = [{ id: 'e', quick: true, per100: { kcal: 2000, p: 100 } }];
        const q = weekQuests();
        assert.equal(q.list.length, 3);
        assert.equal(new Set(q.list.map((x) => x.k)).size, 3, `${goal}: doppelte Quest`);
        for (const x of q.list) { assert.ok(x.of > 0 && x.t !== 'Quest' && x.s, JSON.stringify(x)); kinds[goal].add(x.k); }
      }
    } finally { Date.now = real; }
  }
  assert.ok(kinds.strength.has('heavy') && !kinds.cut.has('heavy'));
  assert.ok(kinds.cut.has('kcal') && kinds.bulk.has('vol') && kinds.fit.has('groups'));
});

test('Quests ohne Ernährungs-Modul fragen nicht nach Essen', async () => {
  await me('cut'); state.settings.mod = { food: false };
  const k = weekQuests().list.map((x) => x.k);
  for (const f of ['protein', 'kcal', 'log', 'weigh']) assert.ok(!k.includes(f), f);
  assert.equal(new Set(k).size, 3);
});

test('Zielwechsel: neue Quests, solange keine geschafft ist', async () => {
  await me('strength');
  const ws = weekStart(Date.now());
  state.game.quests = { [ws]: [{ k: 'heavy', of: 2 }, { k: 'pr', of: 2 }, { k: 'log', of: 3 }] };
  refreshQuests();
  assert.equal(state.game.quests[ws], undefined);
  state.game.quests = { [ws]: [{ k: 'heavy', of: 2 }] };
  state.workouts = [wo(Math.max(ws, Date.now() - 36e5), [set(5, 80), set(5, 80)])];
  refreshQuests();
  assert.ok(state.game.quests[ws], 'geschaffte Quest darf nicht verschwinden');
});

test('Erfolge: Stufen steigen an, IDs eindeutig, Startwerte zählen nicht', async () => {
  await me('bulk');
  const G = fresh(), ids = G.ach.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(G.ach.length >= 45, String(G.ach.length));
  for (const f of new Set(G.ach.filter((a) => a.fam).map((a) => a.fam))) { const L = G.ach.filter((a) => a.fam === f); assert.equal(L.length, 3); assert.ok(L[0].of < L[1].of && L[1].of < L[2].of); }
  state.workouts = [{ ...wo(1e12, [set(5, 120)]), baseline: true }];
  assert.equal(fresh().ach.find((a) => a.id === 'bench').v, 0);
  state.workouts = [wo(1e12, [set(5, 70)])]; // Maximum etwa 82 kg bei 80 kg
  const g = fresh();
  assert.ok(g.ach.find((a) => a.id === 'bench').done && g.ach.find((a) => a.id === 'first').done);
  assert.equal(g.ach.find((a) => a.id === 'squat').v, 0);
  state.workouts = Array.from({ length: 10 }, (_, i) => wo(1e12 + i * 3 * DAY, [set(8, 60)]));
  const t = fresh().ach;
  assert.ok(t.find((a) => a.id === 'train-0').done && !t.find((a) => a.id === 'train-1').done);
  assert.equal(t.find((a) => a.id === 'comeback').done, false);
  state.workouts.push(wo(1e12 + 60 * DAY, [set(8, 60)]));
  assert.equal(fresh().ach.find((a) => a.id === 'comeback').done, true);
});

test('Akzentfarben: aufsteigend und jede hat Stil für Hell und Dunkel', async () => {
  const css = await readFile(new URL('../css/app.css', import.meta.url), 'utf8'), ex = await readFile(new URL('../js/exlib.js', import.meta.url), 'utf8');
  assert.equal(new Set(ACCENTS.map((a) => a.id)).size, ACCENTS.length);
  ACCENTS.forEach((a, i) => { if (i) assert.ok(a.lvl >= ACCENTS[i - 1].lvl, a.id); });
  for (const { id } of ACCENTS) {
    assert.ok(new RegExp(`GLOW = \\{.*\\b${id}: '#`).test(ex), `3D-Farbe ${id}`);
    if (id === 'platin') continue;
    assert.ok(css.includes(`html[data-accent="${id}"]`) || css.includes(`[data-accent="${id}"] {`), id);
    assert.ok(css.includes(`html[data-theme="light"][data-accent="${id}"]`), `${id} hell`);
  }
});

test('Monatsrückblick: nur dieser Monat, Rekorde ab Stand davor', async () => {
  await me('bulk');
  const d = (m, day, h = 18) => new Date(2026, m - 1, day, h).getTime();
  state.workouts = [wo(d(10, 5), [set(8, 60), set(8, 60)]), wo(d(11, 2), [set(8, 65), set(8, 60)]), wo(d(11, 9), [set(8, 70)]), wo(d(11, 30, 23), [set(8, 50)], 'Barbell_Squat'), wo(d(12, 1, 0), [set(8, 75)])];
  state.food.log = { '2026-11-03': [{ quick: true, per100: { kcal: 2800, p: 170 } }], '2026-11-04': [{ quick: true, per100: { kcal: 1000, p: 40 } }], '2026-12-02': [{ quick: true, per100: { kcal: 1, p: 1 } }] };
  state.bodyweight = [{ d: '2026-11-01', kg: 80 }, { d: '2026-11-28', kg: 81.5 }];
  state.game.rankLog = [{ d: '2026-11-02', m: 'chest', from: 3, to: 4 }, { d: '2026-11-09', m: 'chest', from: 4, to: 6 }, { d: '2026-12-01', m: 'chest', from: 6, to: 7 }];
  const s = monthStats('2026-11');
  assert.equal(s.workouts, 3); assert.equal(s.sets, 4); assert.equal(s.minutes, 180);
  assert.ok(Math.abs(s.tons - (8 * 65 + 8 * 60 + 8 * 70 + 8 * 50) / 1000) < 1e-9);
  assert.equal(s.prCount, 2); assert.equal(s.prs.length, 1);
  assert.ok(Math.abs(s.prs[0].gain - 10 * (1 + 8 / 30)) < 1e-6); // von 60 auf 70 kg
  assert.deepEqual(s.ranks, [{ m: 'chest', from: 3, to: 6 }]);
  assert.deepEqual([s.foodDays, s.proteinDays, s.kcalDays], [2, 1, 1]);
  assert.equal(s.weight.diff, 1.5); assert.equal(s.prev.workouts, 1); assert.equal(s.fav.sets, 3);
  assert.equal(firstMonth(), '2026-10');
  assert.equal(monthStats('2026-09').workouts, 0);
  assert.equal(ymShift('2026-12', 1), '2027-01'); assert.equal(ymShift('2026-01', -1), '2025-12');
});

test('Rang-Aufstiege werden mit Datum gemerkt, der erste Stand nicht', async () => {
  await me('strength');
  const now = Date.now();
  state.workouts = [wo(now - 5 * DAY, [set(5, 50)])];
  markShown();
  assert.equal((state.game.rankLog || []).length, 0);
  state.workouts.push(wo(now - DAY, [set(5, 90)]));
  fresh(); syncSteps(); markShown();
  const log = state.game.rankLog;
  assert.equal(log.filter((x) => x.m === 'chest').length, 1);
  assert.ok(log[0].to > log[0].from && log[0].d.startsWith(ymOf()));
});
void questText; void game;
