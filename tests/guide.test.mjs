// Geführte Intervalle: Abschnitte und Uhr
import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { buildSteps, totalOf, guideAt, TIMER } = await import('../js/guide.js');
const { guideSteps } = await import('../js/runplan.js');

test('Norwegisches 4 × 4: 10 warm, 4 hart, 3 locker, 10 aus', () => {
  const S = buildSteps(TIMER); assert.deepEqual(S.map((s) => s.s / 60), [10, 4, 3, 4, 3, 4, 3, 4, 10]); assert.equal(totalOf(S), 45 * 60);
  assert.deepEqual(S.filter((s) => s.k === 'hard').map((s) => s.r), [1, 2, 3, 4]); assert.match(S[1].say, /Schnell, 4 Minuten\. Runde 1 von 4/); assert.match(S[7].say, /Letzte Runde/); assert.ok(S.every((s) => !/NaN|undefined/.test(s.say)));
});
test('Die Uhr stimmt an jedem Übergang, in der Pause und am Ende', () => {
  const g = { steps: buildSteps(TIMER), start: 1e6, paused: null }, at = (s) => guideAt(g, 1e6 + s * 1000);
  assert.equal(at(0).step.n, 'Einlaufen'); assert.equal(at(599.9).i, 0); assert.equal(at(600).i, 1); assert.equal(at(600).left, 240); assert.equal(at(840).step.n, 'Locker'); assert.equal(at(2699).i, 8); assert.equal(at(2700).done, true); assert.equal(at(-5).left, 600, 'Uhr leicht verstellt');
  assert.equal(guideAt({ ...g, paused: 1e6 + 700e3 }, 1e6 + 9e9).left, 140);
});
test('Einheiten aus dem Plan: nach Zeit ja, nach Strecke nein', () => { assert.deepEqual(guideSteps('i4x4').c, { warm: 10, hard: 4, easy: 3, reps: 4, cool: 10 }); assert.equal(guideSteps('hill').words.hard, 'Bergauf'); assert.equal(guideSteps('t20').c.reps, 1); for (const k of ['i6x800', 'rp3x2', 'strides', undefined]) assert.equal(guideSteps(k), null); });
