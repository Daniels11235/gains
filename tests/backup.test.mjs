import test from 'node:test';
import assert from 'node:assert/strict';
import { state, store, reset } from './env.mjs';
import { encrypt, decrypt } from '../js/privacy.js';
import { backupStatus, backupLabel } from '../js/backup.js';

const { buildBackup, readBackup, applyBackup, shareBackup, listSnapshots, restoreSnapshot, putPhoto, getPhoto, load, save } = store;
const DAY = 864e5;
const copy = (x) => JSON.parse(JSON.stringify(x));
const PW = 'nur-ein-testwert';

async function fill() {
  await reset();
  state.settings.name = 'Jörg „Öl“ 💪';
  state.plans = [{ id: 'p1', name: 'Push', items: [{ id: 'i1', exId: 'Pushups', sets: 3 }] }];
  state.workouts = [{ id: 'w1', name: 'Push', start: 1000, end: 2000, bw: 80.5, items: [{ exId: 'Pushups', sets: [{ r: 10, w: 2.5, done: true, warm: false }] }] }];
  state.food.log['2026-12-24'] = [{ id: 'e1', meal: 'b', name: 'Skyr', g: 200, per100: { kcal: 63, p: 11, c: 4, f: 0.2 } }];
  state.bodyweight = [{ d: '2026-12-24', kg: 80.5 }];
  state.photos = [{ id: 'ph1', d: '2026-12-24', pose: 'front' }];
  state.profile.fav = ['Pushups'];
  await putPhoto('ph1', 'data:image/jpeg;base64,AAAA');
  await save(true);
}
const data = () => { const s = copy(state); delete s.backup; return s; };

test('Export und Import ergeben exakt dieselben Daten, auch mit Fotos', async () => {
  await fill();
  const want = data(), file = await buildBackup();
  assert.match(file.name, /^zenit-backup-\d{4}-\d\d-\d\d-\d{4}\.json$/);
  await reset();
  await putPhoto('ph1', 'weg');
  assert.equal(state.workouts.length, 0);
  const bk = await readBackup(file);
  assert.deepEqual([bk.info.workouts, bk.info.plans, bk.info.foodDays, bk.info.photos], [1, 1, 1, 1]);
  assert.equal(state.workouts.length, 0, 'Lesen darf nichts ändern');
  await applyBackup(bk);
  assert.deepEqual(data(), want);
  assert.equal(await getPhoto('ph1'), 'data:image/jpeg;base64,AAAA');
  // auch nach einem Neustart der App
  await load();
  assert.deepEqual(data(), want);
});

test('Verschlüsseltes Backup: Inhalt unlesbar, richtiges Passwort öffnet, falsches nicht', async () => {
  await fill();
  const want = data(), file = await buildBackup(async (t) => JSON.stringify(await encrypt(t, PW)));
  const txt = await file.text();
  assert.match(file.name, /verschluesselt/);
  for (const geheim of ['Skyr', 'Push', 'workouts', PW]) assert.ok(!txt.includes(geheim), geheim);
  await assert.rejects(readBackup(file), /verschlüsselt/);
  await assert.rejects(readBackup(file, (o) => decrypt(o, 'falsches-passwort')), /Falsches Passwort/);
  await reset();
  await applyBackup(await readBackup(file, (o) => decrypt(o, PW)));
  assert.deepEqual(data(), want);
});

test('Manipulierte verschlüsselte Datei wird abgelehnt', async () => {
  await fill();
  const o = JSON.parse(await (await buildBackup(async (t) => JSON.stringify(await encrypt(t, PW)))).text());
  o.data = (o.data[0] === 'A' ? 'B' : 'A') + o.data.slice(1);
  await assert.rejects(readBackup(new File([JSON.stringify(o)], 'x.json'), (x) => decrypt(x, PW)));
});

test('Kaputte oder fremde Dateien ändern nichts', async () => {
  await fill();
  const want = data(), good = await (await buildBackup()).text();
  const bad = [['', /beschädigt/], [good.slice(0, good.length / 2), /beschädigt/], ['{"foo":1}', /Keine gültige/], ['null', /Keine gültige/], ['{"state":{"workouts":[{}],"plans":[]}}', /Keine gültige/],
    [JSON.stringify({ state: { workouts: [], plans: [], appv: 9999 } }), /neueren Version/]];
  for (const [txt, msg] of bad) await assert.rejects(readBackup(new File([txt], 'x.json')), msg);
  assert.deepEqual(data(), want);
});

test('Vor dem Einspielen wird der alte Stand gesichert und lässt sich zurückholen', async () => {
  await fill();
  const file = await buildBackup();
  state.workouts.push({ ...copy(state.workouts[0]), id: 'w2', start: 5000, end: 6000 });
  await applyBackup(await readBackup(file));
  assert.equal(state.workouts.length, 1);
  const snap = (await listSnapshots()).find((s) => s.why === 'import' && s.n === 2);
  assert.ok(snap);
  await restoreSnapshot(snap);
  assert.deepEqual(state.workouts.map((w) => w.id), ['w1', 'w2']);
  for (let i = 0; i < 5; i++) { await applyBackup(await readBackup(file)); await new Promise((r) => setTimeout(r, 2)); }
  assert.equal((await listSnapshots()).filter((s) => s.why === 'import').length, 3);
});

test('Teilen: nur die Datei wird übergeben, Abbruch zählt nicht als Backup', async () => {
  await fill();
  const file = await buildBackup();
  let got;
  navigator.canShare = () => true;
  navigator.share = async (x) => { got = x; };
  assert.equal(await shareBackup(file), 'shared');
  assert.deepEqual(Object.keys(got), ['files']);
  navigator.share = async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); };
  assert.equal(await shareBackup(file), 'abort');
});

test('Erinnerung: kommt, wenn Neues ungesichert ist, und nur dann', async () => {
  await reset();
  const now = new Date(2026, 11, 26, 12).getTime();
  const wo = (daysAgo, id) => ({ id, name: 'x', start: now - daysAgo * DAY, end: now - daysAgo * DAY + 36e5, items: [] });
  assert.equal(backupStatus(now).due, false);
  assert.equal(backupLabel(now), 'Noch nichts zu sichern');
  state.workouts = [wo(1, 'a')];
  assert.equal(backupStatus(now).due, false); // erst ein Training, ein Tag alt
  state.workouts = [wo(3, 'a'), wo(2, 'b'), wo(1, 'c')];
  assert.equal(backupStatus(now).due, true); // drei Trainings, nie gesichert
  state.backup.last = now - 6 * DAY;
  assert.equal(backupStatus(now).due, false);
  state.backup.last = now - 7 * DAY;
  assert.equal(backupStatus(now).due, true);
  assert.equal(backupLabel(now), 'Zuletzt vor 7 Tagen, seitdem 3 Trainings');
  state.backup.snooze = now + DAY;
  assert.equal(backupStatus(now).due, false);
  state.backup.snooze = 0; state.backup.every = 0;
  assert.equal(backupStatus(now).due, false); // ausgeschaltet
  state.backup.every = 7; state.workouts = [wo(20, 'a')];
  assert.equal(backupStatus(now).due, false); // nichts Neues seit dem Backup
  state.food.log['2026-12-25'] = [{ id: 'e' }];
  assert.equal(backupStatus(now).due, true); // Ernährung zählt auch
});
