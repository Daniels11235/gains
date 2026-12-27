import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, deflateRawSync } from 'node:zlib';
import { state, reset, store } from './env.mjs';
import { parseGPX, parseTCX, parseFIT, parseCSV, parseDur, parseNum, parseDate, readFiles, parseRoute, sportOf } from '../js/formats.js';
import { normalize, bestEfforts, climb, planImport, commitImport, sameActivity, typeOf } from '../js/activity.js';
import { vdotOf, timeFor, paces, fitness, predict, zones, loadNow, insights, courseOf, raceSplits, goalCheck, records, fmtPace } from '../js/run.js';
import { buildPlan, makePlan, adjustPlan, matchPlan, moveSession, describe, gymDays, planICS, wdOf, quality } from '../js/runplan.js';
import { readiness, setDay, addPause, endPause, pausedWeek, toggleHabit, addHabit, habitStreak, applyHealth } from '../js/recovery.js';
import { todayKey, addDays, keyToDate, weekStart } from '../js/util.js';

const T0 = Date.UTC(2026, 10, 7, 9, 0, 0), DAY = 864e5;
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} statt ${b} (±${tol})`);
// Gleichmäßiger Lauf nach Norden: v m/s über n Sekunden
const LAT = 1 / 111194.9;
const track = (n, v = 2.5, hr = 150, step = 1) => Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => ({ t: T0 + i * step * 1000, lat: 52.52 + i * step * v * LAT, lon: 13.4, ele: 250, hr }));
const gpx = (pts, type = 'running') => `<?xml version="1.0"?><gpx creator="Test" xmlns:gpxtpx="x"><trk><name>Lauf &amp; Spaß</name><type>${type}</type><trkseg>${pts.map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><time>${new Date(p.t).toISOString()}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${p.hr}</gpxtpx:hr><gpxtpx:cad>82</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>`).join('')}</trkseg></trk></gpx>`;

// Kleiner FIT-Schreiber nach der Garmin-Beschreibung, auch mit Entwicklerfeldern und verkürztem Zeitstempel
function fit({ sport = 1, sub = 0, n = 1800, v = 2.5, be = false } = {}) {
  const out = [], u = (val, size) => { const b = Array.from({ length: size }, (_, i) => Math.floor(val / 256 ** i) % 256); return be ? b.reverse() : b; };
  const s0 = T0 / 1000 - 631065600, semi = (g) => { const x = Math.round((g * 2 ** 31) / 180); return x < 0 ? x + 2 ** 32 : x; };
  const def = (local, gm, f, dev) => out.push(0x40 | (dev ? 0x20 : 0) | local, 0, be ? 1 : 0, ...u(gm, 2), f.length, ...f.flat(), ...(dev ? [1, 0, 2, 0] : []));
  def(0, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [3, 1, 2], [4, 1, 2], [5, 4, 0x86], [78, 4, 0x86]], true);
  def(1, 20, [[3, 1, 2], [5, 4, 0x86]]);
  for (let i = 0; i <= n; i++) {
    const t = s0 + i;
    if (i % 7 === 3) { out.push(0x80 | (1 << 5) | (t & 0x1f), 150, ...u(Math.round(i * v * 100), 4)); continue; }
    out.push(0, ...u(t, 4), ...u(semi(52.52 + i * v * LAT), 4), ...u(semi(13.4), 4), i === 0 ? 255 : 150, 82, ...u(Math.round(i * v * 100), 4), ...u((250 + 500) * 5, 4), 9, 9);
  }
  def(2, 18, [[253, 4, 0x86], [2, 4, 0x86], [5, 1, 0], [6, 1, 0], [7, 4, 0x86], [8, 4, 0x86], [9, 4, 0x86], [11, 2, 0x84], [16, 1, 2], [17, 1, 2], [22, 2, 0x84]]);
  out.push(2, ...u(s0 + n, 4), ...u(s0, 4), sport, sub, ...u(n * 1000, 4), ...u((n - 60) * 1000, 4), ...u(Math.round(n * v * 100), 4), ...u(400, 2), 150, 171, ...u(35, 2));
  const h = [14, 0x20, 0, 0, ...[0, 8, 16, 24].map((x) => (out.length >> x) & 255), 0x2e, 0x46, 0x49, 0x54, 0, 0];
  return Uint8Array.from([...h, ...out, 0, 0]);
}
// Kleiner ZIP-Schreiber
function zip(files) {
  const parts = [], cd = []; let off = 0;
  for (const [name, data] of files) {
    const nb = Buffer.from(name), raw = Buffer.from(data), c = deflateRawSync(raw), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt16LE(nb.length, 26);
    const e = Buffer.alloc(46); e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(8, 10); e.writeUInt32LE(c.length, 20); e.writeUInt32LE(raw.length, 24); e.writeUInt16LE(nb.length, 28); e.writeUInt32LE(off, 42);
    parts.push(h, nb, c); cd.push(e, nb); off += 30 + nb.length + c.length;
  }
  const c = Buffer.concat(cd), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(off, 16);
  return new Blob([...parts, c, end]);
}
const collect = async (files) => { const rows = [], r = await readFiles(files, (x) => { rows.push(normalize(x)); }); return { rows, ...r }; };
// Einfacher Lauf für die Auswertung
const mk = (daysAgo, km, pace, hr, extra = {}) => ({ id: 'a' + daysAgo + km, sport: 'run', start: Date.now() - daysAgo * DAY, dist: km * 1000, dur: Math.round(km * pace), el: Math.round(km * pace), hr, hrMax: hr ? hr + 12 : null, up: 0, auto: 'easy', ...extra });

test('GPX: Strecke, Zeit, Puls, Kilometerzeiten und Name', () => {
  const [r] = parseGPX(gpx(track(2000))), { a, detail } = normalize(r);
  assert.equal(r.name, 'Lauf & Spaß'); assert.equal(a.sport, 'run');
  near(a.dist, 5000, 10, 'Strecke'); near(a.dur, 2000, 3, 'Zeit'); assert.equal(a.hr, 150); assert.equal(a.cad, 164);
  assert.equal(a.splits.length, a.dist >= 5000 ? 5 : 4); near(a.splits[0][0], 400, 2, 'Kilometer 1'); near(a.best[1000], 400, 2, '1 km');
  assert.ok(detail.t.length <= 302 && detail.p.length > 100);
});
test('GPX ohne Zeiten wird als Route abgelehnt, als Wettkampfstrecke gelesen', () => {
  const x = '<gpx><trk><name>Runde</name><trkseg><trkpt lat="52.52" lon="13.4"><ele>250</ele></trkpt><trkpt lat="52.57" lon="13.4"><ele>300</ele></trkpt></trkseg></trk></gpx>';
  assert.throws(() => parseGPX(x), /Route ohne Zeiten/);
  const c = courseOf(parseRoute(x)); near(c.dist, 5560, 10); near(c.up, 50, 3); assert.equal(c.name, 'Runde');
});
test('Pausen zählen nicht als Laufzeit, Bestzeiten laufen weiter', () => {
  const a = track(600), b = track(600).map((p) => ({ ...p, t: p.t + 900000, lat: p.lat + 1500 * LAT }));
  const { a: r } = normalize(parseGPX(gpx([...a, ...b]))[0]);
  near(r.dur, 1200, 8); near(r.el, 1500, 2); near(r.dist, 3000, 10); assert.equal(r.best[1000], 400);
});
test('TCX: Runden, Kalorien und Puls', () => {
  const pts = track(1000), x = `<TrainingCenterDatabase><Activities><Activity Sport="Running"><Id>${new Date(T0).toISOString()}</Id><Lap StartTime="${new Date(T0).toISOString()}"><TotalTimeSeconds>1000</TotalTimeSeconds><DistanceMeters>2500</DistanceMeters><Calories>180</Calories><AverageHeartRateBpm><Value>150</Value></AverageHeartRateBpm><Intensity>Active</Intensity><Track>${pts.map((p, i) => `<Trackpoint><Time>${new Date(p.t).toISOString()}</Time><DistanceMeters>${i * 2.5}</DistanceMeters><HeartRateBpm><Value>150</Value></HeartRateBpm><Extensions><ns3:TPX><ns3:RunCadence>81</ns3:RunCadence></ns3:TPX></Extensions></Trackpoint>`).join('')}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
  const { a } = normalize(parseTCX(x)[0]);
  assert.deepEqual([a.dist, a.dur, a.kcal, a.hr, a.cad, a.indoor], [2500, 1000, 180, 150, 162, true]);
});
for (const be of [false, true]) test(`FIT (${be ? 'Big' : 'Little'} Endian): Messpunkte, Zusammenfassung, Entwicklerfelder`, () => {
  const { a, detail } = normalize(parseFIT(fit({ be }))[0]);
  assert.equal(a.sport, 'run'); assert.equal(a.start, T0); assert.equal(a.dist, 4500); assert.equal(a.dur, 1740); assert.equal(a.el, 1800); assert.equal(a.up, 35); assert.equal(a.hrMax, 171); assert.equal(a.kcal, 400); assert.equal(a.cad, 164);
  near(a.best[1000], 400, 2); assert.equal(a.splits.length, 4); near(detail.p[0][0], 52.52, 0.001);
});
test('FIT: Laufband, Krafttraining, abgebrochene Datei, falsche Datei', () => {
  assert.equal(parseFIT(fit({ sub: 1 }))[0].indoor, true);
  assert.equal(parseFIT(fit({ sport: 10, sub: 20 }))[0].sport, 'gym');
  const cut = fit().slice(0, 9000), r = parseFIT(cut)[0]; assert.ok(r.points.length > 100);
  assert.throws(() => parseFIT(new Uint8Array(40)), /Keine FIT/);
});
test('CSV: Garmin deutsch und englisch, Strava, Zepp', () => {
  const de = parseCSV('Aktivitätstyp,Datum,Favorit,Titel,Distanz,Kalorien,Zeit,Ø Herzfrequenz,Maximale Herzfrequenz,Anstieg gesamt\nLaufen,2026-12-05 09:10:00,false,"Musterstadt, locker","10,02",780,01:20:30,146,165,85\nKrafttraining,2026-12-04 18:00:00,false,Kraft,"0,00",300,01:00:00,110,140,--\n');
  assert.equal(de[0].sum.dist, 10020); assert.equal(de[0].sum.dur, 4830); assert.equal(de[0].sum.hr, 146); assert.equal(de[0].sum.up, 85); assert.equal(de[1].sport, 'gym'); assert.equal(de[0].start, new Date(2026, 11, 5, 9, 10).getTime());
  const en = parseCSV('Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR\nTreadmill Running,2026-12-05 09:10:00,false,Easy,8.50,"1,020",1:10:00,146,165\n');
  assert.deepEqual([en[0].sum.dist, en[0].sum.kcal, en[0].indoor, en[0].sport], [8500, 1020, true, 'run']);
  const st = parseCSV('Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Max Heart Rate,Moving Time,Distance,Elevation Gain,Average Heart Rate\n1,"Dec 5, 2026, 8:10:00 AM",Morning Run,Run,3700,10.02,171,3600,10020.5,55.2,151\n');
  assert.deepEqual([st[0].sum.dist, st[0].sum.dur, st[0].sum.el, st[0].sum.hr], [10020, 3600, 3700, 151]); assert.equal(st[0].start, Date.UTC(2026, 11, 5, 8, 10));
  const z = parseCSV('type,startTime,sportTime(s),maxPace(/meter),minPace(/meter),distance(m),avgPace(/meter),calories(kcal)\n1,2026-12-05 08:10:00+0000,3600,0.3,0.5,8000.0,0.45,600.0\n');
  assert.deepEqual([z[0].sport, z[0].sum.dist, z[0].sum.dur, z[0].start], ['run', 8000, 3600, Date.UTC(2026, 11, 5, 8, 10)]);
  assert.throws(() => parseCSV('a,b\n1,2\n'), /Spalten nicht erkannt/);
});
test('Zahlen, Zeiten und Daten aus CSV', () => {
  assert.deepEqual([parseNum('1.234,5'), parseNum('1,234.5'), parseNum('5,02', true), parseNum('1,020'), parseNum('--')], [1234.5, 1234.5, 5.02, 1020, null]);
  assert.deepEqual([parseDur('1:02:03'), parseDur('32:10,5'), parseDur('1 h 2 min 3 s'), parseDur('--'), parseDur('90')], [3723, 1930.5, 3723, null, 90]);
  assert.equal(parseDate('05.12.2026, 17:30'), new Date(2026, 11, 5, 17, 30).getTime()); assert.equal(parseDate('2026-12-05T17:30:00+01:00'), Date.UTC(2026, 11, 5, 16, 30)); assert.equal(parseDate('quatsch'), null);
  assert.deepEqual(['Laufen', 'Trail Run', 'Radfahren', 'Wandern', 'Gehen', 'Krafttraining', 'Yoga'].map(sportOf), ['run', 'run', 'ride', 'hike', 'walk', 'gym', 'other']);
});
test('ZIP mit GZ, Ordnern und kaputter Datei', async () => {
  const r = await collect([{ name: 'export.zip', blob: zip([['activities/1.fit.gz', gzipSync(fit())], ['activities/2.gpx', gpx(track(1500).map((p) => ({ ...p, t: p.t + DAY })))], ['activities/3.gpx', '<gpx></gpx>'], ['media/foto.jpg', 'x'], ['__MACOSX/1.fit', 'x']]) }]);
  assert.equal(r.found, 2); assert.equal(r.errors.length, 1); assert.deepEqual(r.rows.map((x) => x.a.src), ['FIT', 'GPX']);
});
test('Apple Health: Läufe mit Strecke, Gewicht, Ruhepuls, Schlaf ohne Doppelte', async () => {
  const xml = `<?xml version="1.0"?><!DOCTYPE HealthData [<!ELEMENT HealthData (x)>]><HealthData locale="de_DE">
<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Waage" unit="kg" startDate="2026-11-06 07:00:00 +0100" endDate="2026-11-06 07:00:00 +0100" value="88.4"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" unit="count/min" startDate="2026-11-06 00:00:00 +0100" endDate="2026-11-06 23:00:00 +0100" value="51"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-11-05 23:00:00 +0100" endDate="2026-11-06 03:00:00 +0100" value="HKCategoryValueSleepAnalysisAsleepCore"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-11-05 23:30:00 +0100" endDate="2026-11-06 06:30:00 +0100" value="HKCategoryValueSleepAnalysisAsleepUnspecified"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-11-05 22:00:00 +0100" endDate="2026-11-06 07:30:00 +0100" value="HKCategoryValueSleepAnalysisInBed"/>
<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="33.3" durationUnit="min" startDate="2026-11-07 10:00:00 +0100" endDate="2026-11-07 10:33:20 +0100"><MetadataEntry key="HKIndoorWorkout" value="0"/><WorkoutEvent type="x"/><WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="5.0" unit="km"/><WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="149.6" minimum="90" maximum="168" unit="count/min"/><WorkoutRoute><FileReference path="/workout-routes/route_1.gpx"/></WorkoutRoute></Workout>
<Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="60" durationUnit="min" startDate="2026-11-08 10:00:00 +0100" endDate="2026-11-08 11:00:00 +0100"/>
</HealthData>`;
  const r = await collect([{ name: 'Export.zip', blob: zip([['apple_health_export/Export.xml', xml], ['apple_health_export/export_cda.xml', '<x/>'], ['apple_health_export/workout-routes/route_1.gpx', gpx(track(2000))]]) }]);
  assert.equal(r.found, 1); assert.equal(r.gym, 1); const a = r.rows[0].a;
  assert.equal(a.dist, 5000); near(a.dur, 1998, 2); assert.ok(a.splits.length >= 4);
  assert.equal(r.health.weight['2026-11-06'], 88.4); assert.equal(r.health.rest['2026-11-06'], 51); near(r.health.sleep['2026-11-06'], 7.5, 0.01);
  await reset(); state.bodyweight = [{ d: '2026-11-06', kg: 90 }];
  assert.deepEqual(applyHealth(r.health), { weight: 0, rest: 1, sleep: 1 }); assert.equal(state.bodyweight[0].kg, 90, 'eigener Wert bleibt');
});
test('Doppelte: gleicher Lauf aus zwei Quellen landet einmal, der ausführlichere gewinnt, eigene Angaben bleiben', async () => {
  await reset();
  const csv = normalize(parseCSV('Datum,Distanz,Zeit,Titel\n2026-11-07 09:00:10,"4,51",00:29:10,Morgenlauf\n'.replace('2026-11-07 09:00:10', (() => { const d = new Date(T0 + 10000), z = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; })()))[0]);
  await commitImport(planImport([csv]), store.putTrack);
  assert.equal(state.activities.length, 1); Object.assign(state.activities[0], { rpe: 4, type: 'tempo', note: 'windig' });
  const f = normalize(parseFIT(fit())[0]), p = planImport([f]);
  assert.deepEqual([p.add.length, p.better.length, p.same], [0, 1, 0]);
  await commitImport(p, store.putTrack);
  const a = state.activities[0]; assert.equal(state.activities.length, 1); assert.ok(a.splits && a.trk); assert.deepEqual([a.rpe, a.type, a.note, a.name], [4, 'tempo', 'windig', 'Morgenlauf']);
  assert.ok(await store.getTrack(a.id)); assert.equal(planImport([f]).same, 1);
  assert.ok(sameActivity({ start: T0, dist: 10000, dur: 3600 }, { start: T0 + 36e5, dist: 10003, dur: 3601 }), 'andere Zeitzone'); assert.ok(!sameActivity({ start: T0, dist: 5000, dur: 1500 }, { start: T0 + 36e5, dist: 5200, dur: 1500 }));
});
test('Höhenmeter: Rauschen zählt nicht, echte Hügel schon', () => {
  assert.equal(climb(Array.from({ length: 500 }, (_, i) => 250 + (i % 2))), 0);
  near(climb([...Array(100).keys()].map((i) => 200 + i).concat([...Array(100).keys()].map((i) => 300 - i), [...Array(51).keys()].map((i) => 200 + i))), 150, 8);
});
test('Bestzeiten: schnellster Kilometer mitten im Lauf', () => {
  const T = [], D = []; let d = 0; for (let i = 0; i <= 2400; i++) { T.push(i); D.push(d); d += i >= 1000 && i < 1300 ? 3.5 : 2.5; }
  near(bestEfforts(T, D)[1000], 300 - 50 / 3.5 + 0, 20); assert.ok(bestEfforts(T, D)[1000] < 300); assert.equal(bestEfforts(T, D)[10000], undefined);
});
test('Intervalle werden erkannt', () => {
  const pts = []; let d = 0; for (let i = 0; i <= 2700; i++) { const v = i < 600 ? 2.2 : (i - 600) % 420 < 240 ? 3.4 : 2.0; d += i ? v : 0; pts.push({ t: T0 + i * 1000, d, hr: 150 }); }
  assert.equal(normalize({ sport: 'run', points: pts, src: 'x' }).a.reps, 5); assert.equal(normalize({ sport: 'run', points: track(2700), src: 'x' }).a.reps, 0);
});

test('VDOT stimmt mit den bekannten Tabellen überein', () => {
  near(vdotOf(5000, 20 * 60), 49.8, 0.3); near(vdotOf(10000, 50 * 60), 40, 0.4); near(vdotOf(21097.5, 2 * 3600), 36.4, 0.5); near(timeFor(50, 5000), 1197, 6); near(timeFor(40, 42195), 3 * 3600 + 49 * 60 + 45, 60);
});
test('Leistungsstand, Prognose und Trainingstempo sind plausibel', async () => {
  await reset(); state.profile.age = 21; state.run.hrRest = 50;
  state.activities = [mk(40, 5, 420, 172, { type: 'test' }), mk(30, 5, 500, 146), mk(20, 6, 498, 146), mk(10, 7, 495, 146), mk(3, 8, 492, 145)];
  const f = fitness(); near(f.vdot, 25.7, 2.5); const p5 = predict(5000), hm = predict(21097.5);
  near(p5.t, 2100, 160); assert.ok(hm.t > timeFor(f.vdot, 21097.5), 'fehlende Ausdauer kostet Zeit'); assert.ok(hm.miss.length === 2 && hm.lo < hm.t && hm.t < hm.hi);
  const P = paces(); assert.ok(P.easy[0] > P.tempo[1] && P.tempo[0] > P.interval[1], 'locker langsamer als Tempo'); near(P.easy[1], 560, 60);
  const z = zones(); assert.equal(z.length, 5); for (let i = 1; i < 5; i++) assert.equal(z[i].from, z[i - 1].to + 1);
  assert.equal(records()[5000].sec, 2100);
});
test('Ohne Läufe stürzt nichts ab', async () => {
  await reset(); assert.equal(fitness(), null); assert.equal(predict(5000), null); assert.equal(paces(), null); assert.deepEqual(insights(), []); assert.equal(goalCheck(), null); assert.equal(loadNow().ready, false); assert.equal(readiness(), null);
});
test('Hinweise: Sprung im Umfang und zu viel mittleres Tempo', async () => {
  await reset(); state.profile.age = 21; state.run.hrRest = 50;
  const base = weekStart(Date.now()) - 2 * DAY + 36e5; // Samstag der letzten Woche
  state.activities = [];
  for (let w = 1; w <= 7; w++) for (const d of [0, 3]) state.activities.push({ ...mk(0, 5, 420, 158, { hz: { 155: 2100 } }), id: `x${w}${d}`, start: base - w * 7 * DAY - d * DAY });
  for (const d of [0, 2, 4]) state.activities.push({ ...mk(0, 9, 420, 158, { hz: { 155: 3700 } }), id: 'n' + d, start: base - d * DAY });
  state.activities.sort((a, b) => a.start - b.start);
  const t = insights().map((x) => x.t).join(' | '); assert.match(t, /km statt sonst/); assert.match(t, /Nur \d+\s% deiner Zeit locker/);
});

const goalHM = (weeks, over = {}) => { const mon = todayKey(new Date(weekStart(Date.now()))); return { dist: 21097.5, date: addDays(mon, weeks * 7 + 6), time: 7200, ...over }; };
test('Laufplan Halbmarathon: steigert sanft, entlastet, wird vor dem Rennen kürzer', async () => {
  await reset(); state.profile.age = 21; state.run.hrRest = 50;
  state.activities = [mk(24, 5, 500, 146), mk(17, 6, 500, 146), mk(10, 7, 500, 146), mk(3, 8, 500, 146)];
  const g = goalHM(17, { up: 280 }), plan = buildPlan({ goal: g, days: [1, 3, 5], long: 5 });
  assert.ok(plan.weeks.length >= 17); const last = plan.weeks.at(-1); assert.equal(last.s.at(-1).type, 'race'); assert.equal(last.s.at(-1).d, g.date);
  const km = (w) => w.s.reduce((a, s) => a + s.km, 0), full = plan.weeks.slice(1, -1), longs = full.map((w) => w.s.find((s) => s.type === 'long').km);
  for (let i = 1; i < longs.length; i++) assert.ok(longs[i] - longs[i - 1] <= 5.5, `langer Lauf springt: ${longs}`);
  assert.ok(Math.max(...longs) >= 14 && Math.max(...longs) <= 18, String(longs)); assert.ok(longs.at(-1) < Math.max(...longs) * 0.75, 'Tapering');
  assert.ok(full.some((w) => w.rest)); assert.ok(km(full.at(-1)) < Math.max(...full.map(km)) * 0.8);
  for (const w of full) { assert.equal(new Set(w.s.map((s) => s.d)).size, w.s.length, 'ein Lauf pro Tag'); assert.ok(w.s.filter((s) => ['interval', 'tempo', 'test'].includes(s.type)).length <= 1); assert.equal(wdOf(w.s.find((s) => s.type === 'long').d), 5); for (const s of w.s) assert.ok([1, 3, 5].includes(wdOf(s.d)) && s.km >= 3 && s.km < 25); }
  assert.ok(plan.weeks.flatMap((w) => w.s).some((s) => s.q === 'hill'), 'hügeliges Rennen braucht Hügelläufe'); assert.ok(plan.weeks.flatMap((w) => w.s).some((s) => s.n === 'Generalprobe'));
  const ids = plan.weeks.flatMap((w) => w.s.map((s) => s.id)); assert.equal(new Set(ids).size, ids.length);
});
test('Laufplan: alle Distanzen, Lauftage und Zeiträume ergeben brauchbare Pläne', async () => {
  await reset();
  for (const dist of [5000, 10000, 15000, 21097.5, 42195]) for (const days of [[2], [1, 5], [1, 3, 5], [0, 2, 4, 6], [0, 1, 3, 5, 6]]) for (const wks of [0, 1, 2, 5, 12, 26]) {
    const p = buildPlan({ goal: goalHM(wks, { dist }), days, long: days.at(-1) }), all = p.weeks.flatMap((w) => w.s);
    assert.ok(all.length, `${dist}/${days}/${wks}`); assert.equal(all.filter((s) => s.type === 'race').length, 1);
    for (const s of all) { assert.ok(Number.isFinite(s.km) && s.km >= 1 && s.d >= todayKey(), JSON.stringify(s)); if (s.q) assert.ok(quality(s.q)); const d = describe(s); assert.ok(d.steps.length && !/undefined|NaN/.test(JSON.stringify(d)), JSON.stringify(d)); }
  }
  assert.equal(buildPlan({ goal: { dist: 10000 }, days: [1, 5], long: 5 }).weeks.length >= 11, true, 'offener Plan ohne Datum');
});
test('Zuordnung, Verschieben und Anpassen', async () => {
  await reset(); state.week.run = [0, 1, 2, 3, 4, 5, 6]; state.week.long = 6; state.run.goal = goalHM(10);
  makePlan(); const today = todayKey(), w = state.run.plan.weeks[1], [s, o] = w.s;
  assert.ok(moveSession(s.id, o.d)); assert.equal(s.d > o.d, true); assert.ok(!moveSession(s.id, addDays(o.d, 14)));
  const now = state.run.plan.weeks[0].s.find((x) => x.d === today);
  state.activities = [mk(0, now.km, 480, 145)]; assert.equal(matchPlan()[now.id].st, 'done');
  const p2 = adjustPlan(); assert.ok(p2.adj && p2.weeks.flatMap((x) => x.s).filter((x) => x.type === 'race').length === 1);
  const ics = planICS(); assert.match(ics, /^BEGIN:VCALENDAR\r\n/); assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, (ics.match(/END:VEVENT/g) || []).length); assert.ok(!/undefined|NaN/.test(ics));
});
test('Krafttage weichen Lauftagen aus', async () => {
  await reset(); state.profile.days = 3; state.week.run = [1, 3, 5]; assert.deepEqual(gymDays(), [0, 2, 4]); state.week.run = [0, 2, 5]; assert.equal(gymDays().filter((d) => [0, 2, 5].includes(d)).length, 0);
});
test('Renneinteilung: Summe stimmt, bergauf langsamer', () => {
  const pts = Array.from({ length: 401 }, (_, i) => ({ lat: 52.52 + i * 25 * LAT, lon: 13.4, ele: i < 120 ? 250 + i : 370 - (i - 120) * 0.42 }));
  const c = courseOf({ name: 'x', pts }), s = raceSplits(c, 3600); near(c.dist, 10000, 5); assert.equal(s.length, 10); near(s.at(-1).cum, 3600, 0.5); assert.ok(s[0].pace > s[5].pace + 30); near(c.up, 120, 5);
});

test('Tagesform, Gewohnheiten und Pausen', async () => {
  await reset(); const k = todayKey();
  setDay(k, { sleep: 8, energy: 5, sore: 1 }); assert.equal(readiness().lv, 'ok'); setDay(k, { sleep: 4.5, energy: 1, sore: 5 }); assert.equal(readiness().lv, 'bad'); setDay(k, { sick: true }); assert.equal(readiness().t, 'Heute Pause');
  setDay(k, { sleep: null, energy: null, sore: null, sick: null }); assert.equal(state.day[k], undefined);
  const h = addHabit(' Kreatin '); assert.equal(addHabit('kreatin'), null); toggleHabit(h.id, addDays(k, -1)); toggleHabit(h.id); assert.equal(habitStreak(h.id), 2); toggleHabit(h.id); assert.equal(habitStreak(h.id), 1);
  const ws = weekStart(Date.now()), mon = todayKey(new Date(ws)); const p = addPause(mon, addDays(mon, 3), 'holiday'); assert.ok(pausedWeek(ws)); assert.ok(!pausedWeek(ws - 7 * DAY)); assert.equal(addPause(addDays(k, 1), k, 'ill'), null);
  endPause(p.id, mon); assert.equal(state.pauses.length, 0);
});
test('Alter Datenstand (v13) wird ohne Verlust übernommen, Läufe überstehen Backup und Einspielen', async () => {
  await reset(); state.workouts = [{ id: 'w1', name: 'x', start: T0, end: T0 + 1, items: [] }]; state.settings.foodSplit = { on: true, pct: 25, wd: [4, 0, 2] };
  const old = JSON.parse(JSON.stringify(state)); for (const x of ['activities', 'run', 'week', 'day', 'habits', 'pauses']) delete old[x]; old.appv = 13;
  const bk = await store.readBackup(new File([JSON.stringify({ app: 'GAINS', state: old, photos: {} })], 'alt.json')); await store.applyBackup(bk);
  assert.deepEqual(state.activities, []); assert.deepEqual(state.week.gym, [0, 2, 4]); assert.equal(state.workouts.length, 1); assert.equal(state.appv, 14);
  await commitImport(planImport([normalize(parseFIT(fit())[0])]), store.putTrack); const id = state.activities[0].id, f = await store.buildBackup();
  await store.delTrack(id); await reset(); const b2 = await store.readBackup(f); assert.equal(b2.info.runs, 1); await store.applyBackup(b2); assert.equal(state.activities[0].id, id); assert.ok((await store.getTrack(id)).p.length > 50);
});
