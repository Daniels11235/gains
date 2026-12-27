// Apple Health: Übernahme, Vorrang eigener Angaben, Einordnung und Schlafenszeit
import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { state } = await import('../js/store.js');
const { todayKey, addDays } = await import('../js/util.js');
const H = await import('../js/health.js');
const { readiness, checked, setDay } = await import('../js/recovery.js');
const { fakeHealth } = await import('./ui/health.js');
const k = todayKey(), reset = () => { Object.assign(state, { day: {}, bodyweight: [], activities: [], habits: [], workouts: [], health: { on: true, at: null, gone: [] } }); state.settings.sleepGoal = undefined; };

test('Abgleich übernimmt Tage, Gewicht und Einheiten, zweimal ändert nichts', async () => {
  reset(); const raw = fakeHealth(), r = await H.takeIn(raw); assert.equal(r.days, 91); assert.equal(r.acts, 2); assert.ok(r.weight > 10);
  const run = state.activities.find((a) => a.sport === 'run'); assert.equal(run.dist, 5540); assert.ok(run.hr > 130 && run.hr < 150); assert.ok(run.splits.length >= 5); assert.equal(run.src, 'Apple Health');
  const before = JSON.stringify(state.day), r2 = await H.takeIn(raw); assert.equal(r2.acts, 0); assert.equal(state.activities.length, 2); assert.equal(JSON.stringify(state.day), before);
});
test('Von Hand Eingetragenes gewinnt, Automatisches wird aktualisiert', () => {
  reset(); setDay(k, { sleep: 5, energy: 3 }); H.applyDays({ [k]: { rhr: 50, sl: { h: 7.4, from: 1, to: 2 } } }); assert.equal(state.day[k].sleep, 5); assert.equal(state.day[k].rhr, 50); assert.equal(state.day[k].energy, 3);
  H.applyDays({ [k]: { rhr: 53 } }); assert.equal(state.day[k].rhr, 53);
});
test('Unsinnige Werte kommen nicht rein', () => { reset(); H.applyDays({ [k]: { steps: -5, rhr: 400, hrv: NaN, ox: 3, sl: { h: 40 } }, quatsch: { steps: 5 }, __proto__: { steps: 1 } }); assert.deepEqual(state.day, {}); });
test('Gelöschte Läufe kommen nicht wieder', async () => { reset(); const raw = fakeHealth(); await H.takeIn(raw); const a = state.activities[0]; H.forget(a.start); state.activities = state.activities.filter((x) => x !== a); assert.equal((await H.takeIn(raw)).acts, 0); assert.equal(state.activities.length, 1); });
test('Automatische Werte zählen für die Tagesform, aber nicht als ausgefüllter Check', () => { reset(); H.applyDays(fakeHealth().days); assert.ok(readiness().score > 0); assert.equal(checked(state.day[k]), false); setDay(k, { energy: 4 }); assert.equal(checked(state.day[k]), true); });
test('Schlechte Woche wird erkannt, gute gelobt', () => {
  reset(); H.applyDays(fakeHealth({ bad: true }).days); const t = H.healthInsights().map((x) => x.t).join('|'); assert.match(t, /nur 5 h|nur 6 h/); assert.match(t, /Ruhepuls \d+ Schläge über/); assert.match(t, /HRV unter/); assert.doesNotMatch(t, /NaN|undefined/); const bad = readiness().score;
  reset(); H.applyDays(fakeHealth().days); assert.ok(readiness().score > bad); assert.ok(!H.healthInsights().some((x) => x.lv === 'bad')); reset(); assert.deepEqual(H.healthInsights(), []);
});
test('Schlafenszeit: Aufstehzeit minus Schlafziel, mit etwas Aufholen', () => {
  reset(); assert.equal(H.bedtime(), null); H.applyDays(fakeHealth({ bad: true }).days); const b = H.bedtime(); assert.ok(b.wake > 5.5 && b.wake < 9.5); assert.ok(b.extra > 0 && b.extra <= 0.75); assert.ok(Math.abs(b.wake - 8 - b.extra - 0.25 - b.ideal) < 0.09); assert.equal(b.step, true); assert.ok(b.at > b.ideal); assert.match(H.hhmm(b.at), /^2[0-3]:\d\d$|^0:\d\d$/); assert.equal(H.hhmm(-1.5), '22:30'); assert.equal(H.hm(7.999), '8 h 00');
});
test('Gewohnheiten haken sich selbst ab', () => {
  reset(); state.habits = [{ id: 'a', n: '8.000 Schritte' }, { id: 'b', n: 'Vor 23 Uhr ins Bett' }, { id: 'c', n: 'Kreatin' }]; const at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
  H.applyDays({ [k]: { steps: 8400, sl: { h: 7.5, from: at(22, 40), to: at(6, 20) } }, [addDays(k, -1)]: { steps: 7900, sl: { h: 7, from: at(23, 20), to: at(6, 20) } } }); assert.deepEqual(state.day[k].hab, { a: true, b: true }); assert.equal(state.day[addDays(k, -1)].hab, undefined);
});
