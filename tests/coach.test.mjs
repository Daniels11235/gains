// Plan aus Text, Plan-Check und Antworten des Coachs
import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.fetch = async () => ({ json: async () => JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')) });
const D = await import('../js/data.js'); await D.loadExercises();
const { state } = await import('../js/store.js');
const { parsePlan, planText, findExercise } = await import('../js/plantext.js');
const { planCheck, plannedSets, applyFix } = await import('../js/plancheck.js');
const { buildPlan } = await import('../js/runplan.js');
const id = (t) => (findExercise(t) || {}).id;
const PLAN = 'plan 12\n\nOberkörper schwer:\n-4x bankdrücken langhantel\n-3x seitheben kabelturm unilateral \n-3x schulterdrücken kurzhantel\n-3x enges rudern am kabelzug\n-3x breiter latzug\n-3x bizepscurls kurzhantel\n-2x resverse butterfly\n-3x trizeps pushdown/overhead\n\nUnterkörper leicht:\n-3x kniebuegen\n-2x RDL\n-1x Beinpresse\n-2x beinstrecker\n-3x beinbeuger';
const adopt = (t) => { state.plans = parsePlan(t).plans.map((p, i) => ({ id: 'p' + i, name: p.name, items: p.items.map((x, k) => ({ id: `i${i}${k}`, exId: x.exId, sets: x.sets })) })); };

test('Plan aus Notizen: Umgangssprache, Tippfehler, Überschriften', () => {
  const { plans, skipped } = parsePlan(PLAN); assert.deepEqual(plans.map((p) => p.name), ['Oberkörper schwer', 'Unterkörper leicht']); assert.deepEqual(skipped, []);
  assert.deepEqual(plans[0].items.map((i) => i.exId), ['Barbell_Bench_Press_-_Medium_Grip', 'Standing_Low-Pulley_Deltoid_Raise', 'Dumbbell_Shoulder_Press', 'Seated_Cable_Rows', 'Wide-Grip_Lat_Pulldown', 'Dumbbell_Bicep_Curl', 'Reverse_Machine_Flyes', 'Triceps_Pushdown']); assert.deepEqual(plans[0].items.map((i) => i.sets), [4, 3, 3, 3, 3, 3, 2, 3]);
  assert.deepEqual(plans[1].items.map((i) => i.exId), ['Barbell_Squat', 'Romanian_Deadlift', 'Leg_Press', 'Leg_Extensions', 'Seated_Leg_Curl']); assert.deepEqual(plans[1].items.map((i) => i.sets), [3, 2, 1, 2, 3]);
  // Umgangssprache, die früher schon einmal nicht erkannt wurde
  for (const [t, e] of [['schrägbankdrücken smith', 'Smith_Machine_Incline_Bench_Press'], ['butterfly sitzend kabelturm', 'Cable_Crossover'], ['breiter latzug', 'Wide-Grip_Lat_Pulldown'], ['breites brustgestütztes rudern', 'Leverage_Iso_Row'], ['preacher curls kurzhantel', 'One_Arm_Dumbbell_Preacher_Curl']]) assert.equal(id(t), e, t);
});
test('Schreibweisen für Sätze, Wiederholungen, Gewicht und Zeit', () => {
  const one = (t) => { const i = parsePlan(t).plans[0].items[0]; return [i.exId, i.sets, i.r, i.w]; };
  assert.deepEqual(one('1. Bankdrücken Langhantel 4x6-8 @ 80kg'), ['Barbell_Bench_Press_-_Medium_Grip', 4, [6, 8], 80]); assert.deepEqual(one('* Klimmzüge – 3 Sätze à 8 Wdh'), ['Pullups', 3, [8, 8], null]); assert.deepEqual(one('Schulterdrücken KH: 3 x 10–12'), ['Dumbbell_Shoulder_Press', 3, [10, 12], null]); assert.deepEqual(one('**Squats** 3×5 102,5 kg'), ['Barbell_Squat', 3, [5, 5], 102.5]);
  const p = parsePlan('Plank 3x45s').plans[0].items[0]; assert.equal(p.r, null); assert.match(p.note, /45 Sekunden/);
});
test('Einzelne Übungen finden, Unbekanntes nicht erfinden', () => {
  assert.equal(id('Kniebuegen'), 'Barbell_Squat'); assert.equal(id('Brustpresse'), 'Machine_Bench_Press'); assert.equal(id('Lat pulldown'), 'Wide-Grip_Lat_Pulldown'); assert.equal(id('RDL'), 'Romanian_Deadlift'); assert.equal(id('Rudern Kurzhantel einarmig'), 'One-Arm_Dumbbell_Row');
  assert.equal(findExercise('Fantasie Xyz Dings'), null); assert.equal(parsePlan('Hallo, wie geht es dir?').plans.length, 0); assert.equal(parsePlan('').plans.length, 0); assert.equal(parsePlan('Beinpresse\nLatzug\nBrustpresse').plans[0].items.length, 3);
});
test('Alle Übungen der Texterkennung gibt es in der Datenbank', () => { const src = readFileSync(new URL('../js/plantext.js', import.meta.url), 'utf8').split('const C = [')[1].split('].map(')[0], all = new Set(D.allExercises().map((e) => e.id)); const ids = [...src.matchAll(/, '([^']+)'\]/g)].flatMap((m) => m[1].split(' ').map((x) => x.slice(0, x.lastIndexOf(':')))); assert.ok(ids.length > 100); assert.deepEqual(ids.filter((x) => !all.has(x)), []); });
test('Plan als Text lässt sich wieder einlesen', () => { adopt(PLAN); const again = parsePlan(planText(state.plans)).plans; assert.deepEqual(again.map((p) => [p.name, p.items.map((i) => [i.exId, i.sets])]), state.plans.map((p) => [p.name, p.items.map((i) => [i.exId, i.sets])])); });
test('Plan-Check: Lücken finden und mit einem Tipp schließen', () => {
  adopt(PLAN); state.week = { gym: [0, 2, 4], run: [1, 3, 5], long: 5 }; state.profile.gear = null; const c = planCheck(), t = c.list.map((x) => x.t).join('|'); assert.match(t, /Bauch fehlt/); assert.match(t, /Waden/); assert.doesNotMatch(t, /NaN|undefined/);
  const s = Object.fromEntries(plannedSets().map((v) => [v.n, v.sets])); assert.equal(s.Brust, 6); assert.equal(s.Bauch, 0);
  for (let i = 0; i < 6; i++) { const f = planCheck().list.find((x) => x.fix); if (!f) break; assert.ok(applyFix(f.fix)); } assert.doesNotMatch(planCheck().list.map((x) => x.t).join('|'), /fehlt im Plan/);
  state.plans = []; assert.equal(planCheck().list.length, 0);
});
test('Laufplan: 4 × 4 jede Woche, oder ganz ohne schnelle Einheit', () => {
  const mk = (fast, days = [1, 3, 5]) => buildPlan({ goal: { dist: 21097.5, date: '2027-04-18', time: 6900, fast }, days, long: 5, today: '2026-12-28', fit: null, base: 20, longest: 8 });
  const q = (p) => p.weeks.filter((w) => !w.rest && !['taper', 'race'].includes(w.phase)).map((w) => w.s.find((s) => s.q)?.q);
  const a = q(mk('i4x4')); assert.ok(a.every(Boolean)); assert.ok(a.filter((x) => x === 'i4x4').length >= a.length * 0.6); assert.ok(q(mk('i4x4', [1, 5])).every(Boolean), 'auch mit zwei Lauftagen');
  assert.ok(q(mk('easy')).every((x) => !x)); assert.ok(new Set(q(mk('mix'))).size > 3);
});
