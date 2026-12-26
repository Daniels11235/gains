import test from 'node:test';
import assert from 'node:assert/strict';
import { state, reset } from './env.mjs';
import * as N from '../js/nutrition.js';
import { GOALS } from '../js/goals.js';
import { addDays, keyToDate } from '../js/util.js';
import { dayFood } from '../js/game.js';

const T = '2026-12-26'; // Samstag
const food = (kcal, p = 0, meal = 'b') => ({ id: 'e' + Math.random(), meal, quick: true, g: 1, name: 'x', per100: { kcal, p, c: 0, f: 0 } });
const me = async (goal = 'recomp') => {
  await reset();
  Object.assign(state.profile, { height: 180, age: 25, activity: 1.55, goal, days: 4 });
  state.bodyweight = [{ d: '2026-11-01', kg: 80 }];
};

test('Kalorienbedarf je Ziel, nie unter dem Grundumsatz', () => {
  const d = { w: 80, h: 180, a: 25, sex: 'm', act: 1.55 };
  for (const [k, G] of Object.entries(GOALS)) {
    const r = N.calcNeeds({ ...d, goal: k });
    assert.ok(Math.abs(r.kcal - (1805 * 1.55 + G.adj)) <= 5, k);
    assert.ok(Math.abs(r.p * 4 + r.c * 4 + r.f * 9 - r.kcal) <= 4, k);
  }
  const small = N.calcNeeds({ w: 50, h: 155, a: 40, sex: 'w', act: 1.2, goal: 'cut' });
  assert.ok(small.clamped && small.kcal >= 1200);
});

test('Trainings- und Ruhetage: Wochenschnitt bleibt, Protein bleibt, Untergrenze hält', () => {
  const base = { kcal: 2600, p: 176, c: 312, f: 72 };
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const rest = N.SPLIT_PCT.map(([pct]) => N.splitGoals(base, { pct, n }, 1805).r.kcal);
    assert.ok(rest[0] > rest[1] && rest[1] > rest[2], `Stufen unterscheiden sich nicht: ${n} ${rest}`);
  }
  for (const n of [1, 2, 3, 4, 5, 6]) for (const pct of [15, 25, 35]) {
    const { t, r } = N.splitGoals(base, { pct, n }, 1805);
    assert.ok(t.kcal > r.kcal, `${n}/${pct}`);
    assert.ok(Math.abs((t.kcal * n + r.kcal * (7 - n)) / 7 - 2600) <= 6, `${n}/${pct}: ${t.kcal}/${r.kcal}`);
    assert.ok(r.kcal >= 1950 - 5 && t.p === 176 && r.p === 176);
  }
  const low = N.splitGoals({ kcal: 1850, p: 170, c: 130, f: 70 }, { pct: 20, n: 4 }, 1800);
  assert.ok(low.r.kcal >= 1800);
});

test('Trainingstag: von Hand vor echtem Training vor Wochentag', async () => {
  await me();
  state.settings.foodSplit = { on: true, pct: 15, wd: [0, 5] }; // Mo, Sa
  assert.equal(N.isTrainDay(T, T), true); // Samstag geplant
  assert.equal(N.isTrainDay('2026-12-21', T), false); // Montag geplant, aber vorbei und nicht trainiert
  state.workouts = [{ id: 'w', start: keyToDate('2026-12-22').getTime() + 36e5, items: [] }];
  assert.equal(N.isTrainDay('2026-12-22', T), true);
  state.food.dayType[T] = 'r';
  assert.equal(N.isTrainDay(T, T), false);
});

test('Alte Tage werden am damaligen Ziel gemessen', async () => {
  await me();
  state.settings.foodGoals = { kcal: 2600, p: 150, c: 300, f: 70 };
  state.food.log['2026-12-20'] = [food(2600, 150)];
  assert.ok(dayFood('2026-12-20').kHit);
  N.setGoals({ kcal: 2000, p: 200, c: 200, f: 60 }, '2026-12-24');
  assert.ok(dayFood('2026-12-20').kHit && dayFood('2026-12-20').pHit);
  assert.equal(N.goalFor('2026-12-23').kcal, 2600);
  assert.equal(N.goalFor('2026-12-24').kcal, 2000);
  N.setGoals({ kcal: 2100, p: 200, c: 200, f: 60 }, '2026-12-24');
  assert.equal(state.food.goalLog.length, 2);
});

test('Wochenschnitt: nur eingetragene Tage, heute zählt nicht mit', async () => {
  await me();
  N.setGoals({ kcal: 2500, p: 160, c: 300, f: 70 }, '2026-12-01');
  state.food.log = { '2026-12-21': [food(2400, 160)], '2026-12-22': [food(2600, 100), food(100, 60)], '2026-12-26': [food(300, 20)] };
  state.bodyweight = [{ d: '2026-12-15', kg: 80.4 }, { d: '2026-12-22', kg: 80 }];
  const s = N.weekSummary(keyToDate('2026-12-21').getTime(), T);
  assert.equal(s.n, 2);
  assert.equal(Math.round(s.avg.kcal), 2550);
  assert.equal(s.kHits, 2); assert.equal(s.pHits, 2); assert.equal(s.skipsToday, true);
  assert.ok(Math.abs(s.weightDiff + 0.4) < 1e-9);
  assert.equal(N.weekSummary(keyToDate('2026-11-02').getTime(), T).avg, null);
});

test('Schnell eintragen: Menge gemerkt, Favoriten, Kopien sind unabhängig', async () => {
  await me();
  const skyr = { code: '123', name: 'Skyr', brand: 'A', per100: { kcal: 63, p: 11, c: 4, f: 0 }, serving: 150 };
  N.remember(skyr, 200); N.remember({ name: 'Apfel', per100: { kcal: 52 } }, 120); N.remember(skyr, 250);
  assert.deepEqual(state.food.recent.map((x) => [x.name, x.lastG]), [['Skyr', 250], ['Apfel', 120]]);
  assert.equal(N.toggleFavFood(state.food.recent[0]), true);
  N.remember(skyr, 300);
  assert.equal(state.food.fav[0].lastG, 300);
  const e = N.entryOf(skyr, 300, 'b');
  assert.ok(N.isFavFood(e)); // auch vom Tagebuch aus erkannt
  assert.equal(N.toggleFavFood(e), false);
  state.food.log['2026-12-24'] = [e, N.entryOf(skyr, 100, 'l')];
  const last = N.lastMeal(T, 'b');
  assert.deepEqual([last.key, last.ago, last.items.length], ['2026-12-24', 2, 1]);
  const made = N.copyEntries(last.items, T);
  made[0].g = 1; made[0].per100.kcal = 1;
  assert.equal(e.g, 300); assert.equal(e.per100.kcal, 63);
  assert.notEqual(made[0].id, e.id);
  assert.equal(N.lastMeal('2026-12-10', 'b'), null);
  const m = N.saveMeal('Frühstück', state.food.log['2026-12-24']);
  assert.equal(m.items.length, 2); assert.equal(m.items[0].id, undefined);
});

// Simuliert eine Person mit bekanntem Bedarf
async function sim({ goal = 'recomp', tdee = 2600, eat = 2600, base = 2600, days = 24, noise = 0 }) {
  await me(goal);
  state.settings.foodGoals = { kcal: base, p: 176, c: 300, f: 72, calc: true };
  state.bodyweight = [];
  for (let i = days; i >= 0; i--) {
    const k = addDays(T, -i);
    if (i > 0) state.food.log[k] = [food(eat, 170)];
    if (i % 3 === 0) state.bodyweight.push({ d: k, kg: 80 + ((eat - tdee) / 7700) * (days - i) + (i % 2 ? noise : -noise) });
  }
  return N.checkGoal(T);
}
test('Kalorienziel-Check: erkennt den echten Bedarf und schlägt in die richtige Richtung vor', async () => {
  let r = await sim({ tdee: 2800, eat: 2600, base: 2600 });
  assert.equal(r.state, 'ok'); // Bedarf 2800, Ziel −200: passt genau
  assert.equal(r.tdee, 2800);
  r = await sim({ tdee: 2500, eat: 2600, base: 2600 }); // nimmt zu statt ab
  assert.equal(r.state, 'propose'); assert.ok(r.diff < 0 && r.diff >= -N.CHECK.max); assert.ok(r.trend > 0);
  r = await sim({ goal: 'bulk', tdee: 3000, eat: 2700, base: 2700 }); // soll zunehmen, nimmt aber ab
  assert.ok(r.state === 'propose' && r.diff === N.CHECK.max);
  r = await sim({ goal: 'cut', tdee: 2100, eat: 1900, base: 1900 });
  assert.ok(r.state !== 'propose' || r.kcal >= N.kcalFloor({ w: state.bodyweight.at(-1).kg, h: 180, a: 25, sex: 'm' }), 'nie unter dem Grundumsatz');
});
test('Kalorienziel-Check: wartet auf genug Daten und drängelt nicht', async () => {
  await me();
  assert.equal(N.checkGoal(T).state, 'need');
  let r = await sim({ days: 8, tdee: 2400 });
  assert.equal(r.state, 'need'); assert.ok(r.span > 0);
  r = await sim({ tdee: 2500 });
  N.acceptCheck(r, T);
  assert.equal(state.settings.foodGoals.kcal, r.kcal);
  state.settings.foodGoals.kcal = 2900;
  assert.equal(N.checkGoal(T).state, 'wait');
  r = await sim({ tdee: 5000, eat: 1200, base: 2600 }); // unglaubwürdig: Einträge fehlen
  assert.equal(r.state, 'unclear');
});
