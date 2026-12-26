import test from 'node:test';
import assert from 'node:assert/strict';
import { state, data, reset } from './env.mjs';
import { GOALS, repsFor } from '../js/goals.js';
import { PRESETS, buildPlans, applyPlans, canDo, untouched, needs } from '../js/planner.js';

const { getEx, exCfg, allExercises } = data;

test('Jede Kombination aus Ziel, Tagen, Erfahrung und Geräten ergibt brauchbare Pläne', () => {
  for (const goal of Object.keys(GOALS)) for (const days of [2, 3, 4, 5, 6]) for (const exp of ['new', 'back', 'mid', 'pro']) for (const [key, , , gear] of PRESETS) {
    const b = buildPlans({ goal, days, exp, gear }), at = `${goal}/${days}/${exp}/${key}`;
    assert.ok(b.plans.length >= (key === 'body' ? 1 : 2), at);
    for (const p of b.plans) {
      const ids = p.items.map((i) => i.exId);
      assert.equal(new Set(ids).size, ids.length, `doppelte Übung: ${at}`);
      if (key !== 'body') assert.ok(ids.length >= 5 && ids.length <= 8, `${at} ${p.name}: ${ids.length} Übungen`);
      for (const it of p.items) {
        assert.notEqual(getEx(it.exId).n, 'Unbekannte Übung', it.exId);
        assert.ok(canDo(getEx(it.exId), gear), `${it.exId} geht nicht mit ${key}`);
        assert.ok(it.sets >= 3 && it.sets <= 5);
      }
    }
  }
});

test('Ohne Gerät für den Rücken sagt der Generator das', () => {
  assert.ok(buildPlans({ goal: 'fit', days: 3, gear: [] }).missing.includes('Rücken'));
  assert.ok(!buildPlans({ goal: 'fit', days: 3, gear: ['pull'] }).missing.includes('Rücken'));
  assert.deepEqual(buildPlans({ goal: 'bulk', days: 4 }).missing, []);
});

test('Lieblingsübungen kommen in die Pläne, unpassende Geräte nicht', () => {
  const fav = ['Hammer_Grip_Incline_DB_Bench_Press', 'T-Bar_Row_with_Handle', 'Arnold_Dumbbell_Press', 'Hack_Squat'];
  const ids = buildPlans({ goal: 'recomp', days: 4, fav }).plans.flatMap((p) => p.items.map((i) => i.exId));
  for (const f of fav) assert.equal(ids.filter((x) => x === f).length, 1, f);
  const home = buildPlans({ goal: 'recomp', days: 4, fav, gear: ['db', 'bench'] }).plans.flatMap((p) => p.items.map((i) => i.exId));
  assert.ok(home.includes('Arnold_Dumbbell_Press'));
  assert.ok(!home.includes('Hack_Squat'));
});

test('Das Ziel bestimmt die Wiederholungen, eigene Einstellungen gehen vor', async () => {
  await reset();
  const bench = 'Barbell_Bench_Press_-_Medium_Grip';
  const range = () => [exCfg(bench).rmin, exCfg(bench).rmax];
  assert.deepEqual(range(), [6, 8]); // ohne Ziel: 8er-Regel
  state.profile.goal = 'strength'; state.profile.exp = 'pro';
  assert.deepEqual(range(), [3, 6]);
  assert.deepEqual([exCfg('Arnold_Dumbbell_Press').rmin, exCfg('Arnold_Dumbbell_Press').rmax], [5, 8]);
  state.profile.exp = 'new';
  assert.deepEqual(range(), [5, 8]);
  state.profile.goal = 'recomp'; state.profile.exp = 'mid';
  assert.deepEqual(range(), [6, 10]);
  state.exSettings[bench] = { rmin: 4, rmax: 4 };
  assert.deepEqual(range(), [4, 4]);
  for (const e of allExercises()) for (const g of Object.keys(GOALS)) { const [a, b] = repsFor(e, g, 'new'); assert.ok(a > 0 && a <= b, e.id); }
});

test('Einsteiger bekommen zuerst die einfacheren Übungen', () => {
  const ids = (exp) => buildPlans({ goal: 'recomp', days: 3, exp }).plans.flatMap((p) => p.items.map((i) => i.exId));
  assert.ok(ids('mid').includes('Barbell_Squat'));
  assert.ok(!ids('new').includes('Barbell_Squat'));
});

test('Neue Pläne ersetzen nur unveränderte automatische Pläne', async () => {
  await reset();
  state.plans = [{ id: 'own', name: 'Oberkörper', items: [] }];
  applyPlans(buildPlans({ goal: 'bulk', days: 4 }));
  assert.deepEqual(state.plans.map((p) => p.name), ['Oberkörper (2)', 'Unterkörper', 'Oberkörper']);
  state.plans[0].items[0].sets++; // von Hand geändert
  assert.equal(untouched(state.plans[0]), false);
  const r = applyPlans(buildPlans({ goal: 'bulk', days: 3 }));
  assert.equal(r.replaced, 1);
  assert.deepEqual(state.plans.map((p) => p.name), ['Ganzkörper A', 'Ganzkörper B', 'Oberkörper (2)', 'Oberkörper']);
});

test('Bank wird erkannt', () => {
  assert.deepEqual(needs(getEx('Dumbbell_Bench_Press')), ['db', 'bench']);
  assert.deepEqual(needs(getEx('Reverse_Flyes')), ['db']);
  assert.deepEqual(needs(getEx('Seated_Cable_Rows')), ['cable']);
});
