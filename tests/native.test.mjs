// Stand für die Widgets. Training und Schnellaktionen prüft der Bedientest (Gruppe iOS-App)
import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { state } = await import('../js/store.js');
const { todayKey, addDays } = await import('../js/util.js');
const { snapshot } = await import('../js/snapshot.js');
const now = Date.now(), k = todayKey();
const reset = () => { state.workouts = []; state.activities = []; state.active = null; state.run.plan = null; state.food.log = {}; };

test('Widget: ein ungeplanter Lauf heute ist kein Ruhetag', () => {
  reset(); state.activities = [{ id: 'a', sport: 'run', start: now, dist: 6200, time: 2400, src: 'hand' }];
  const s = snapshot(null, k); assert.equal(s.days.length, 7); assert.equal(s.days[0].d, k); assert.equal(s.days[6].d, addDays(k, 6));
  assert.equal(s.days[0].units.length, 1); assert.equal(s.days[0].units[0].done, true); assert.equal(s.days[0].units[0].s, '6,2 km');
});
test('Widget: helle und dunkle Farbe sind gültige Hexwerte', () => { reset(); const s = snapshot(null, k); for (const c of [s.accent, s.accentLight]) assert.match(c, /^#[0-9a-f]{6}$/); });
test('Widget: Kalorien nie als NaN, auch ganz ohne Angaben', () => { reset(); for (const d of snapshot(null, k).days) for (const v of [d.kcal, d.kcalGoal, d.p, d.pGoal]) assert.ok(Number.isInteger(v), String(v)); });
