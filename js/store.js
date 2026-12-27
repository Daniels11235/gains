// Datenhaltung: ganzer App-Zustand als ein Objekt in IndexedDB (Fallback localStorage)
import { todayKey } from './util.js';
import { shareNative } from './native.js';

// Die App hieß früher GAINS. Speichernamen bleiben, damit vorhandene Daten und alte Backups weiter funktionieren.
const DB_NAME = 'gains-db', STORE = 'kv', KEY = 'state', PHOTOS = 'photos';
const LS_KEY = 'gains-state';

export const state = {};

function defaults() {
  return {
    v: 1,
    created: Date.now(),
    settings: {
      sex: 'm',
      restSec: 150,
      theme: 'dark',
      lsd: false,
      foodGoals: { kcal: 2800, p: 160, c: 330, f: 85 },
      foodSplit: { on: false, pct: 25, wd: [] }, // mehr Kohlenhydrate an Trainingstagen, wd: 0 = Montag
      seenIntro: false,
    },
    customEx: [],
    exSettings: {},
    plans: [], // Startpläne legt die Einrichtung an
    workouts: [],
    active: null,
    bodyweight: [],
    // fav: Favoriten · meals: eigene Mahlzeiten · dayType: von Hand gesetzte Trainings-/Ruhetage · goalLog: Ziele mit Datum
    food: { log: {}, recent: [], own: [], fav: [], meals: [], dayType: {}, goalLog: [], checkedAt: null },
    profile: { height: null, age: null, gear: null, fav: [] }, // gear null = alle Geräte
    photos: [],
    activities: [], // Läufe und andere Ausdauer-Einheiten, die Kurven dazu liegen im Fotospeicher unter trk-<id>
    run: { goal: null, plan: null, hrMax: null, hrRest: null }, // Laufziel, Laufplan, eigene Pulswerte
    week: { gym: null, run: null, long: null }, // feste Wochentage, 0 = Montag, null = noch nicht gewählt
    day: {}, // Tages-Check: { sleep, rhr, energy, sore, sick, hab }, aus Apple Health dazu { steps, act, hrv, vo2, ox, br, sl, au }
    health: { on: false, at: null, gone: [] }, // Abgleich mit Apple Health, gone: gelöschte Einheiten kommen nicht wieder
    habits: [],
    pauses: [], // Krank, verletzt, Urlaub: { id, from, to, why }
    game: {},
    backup: { last: null, every: 7, snooze: 0, enc: true }, // Erinnerung ans Sichern
    appv: APPV,
  };
}
// Datenstand der App. Steigt er, wird vorher automatisch ein Schnappschuss der alten Daten abgelegt.
export const APPV = 14;

let db;
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
      if (!d.objectStoreNames.contains(PHOTOS)) d.createObjectStore(PHOTOS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function idbGet() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const r = tx.objectStore(STORE).get(KEY);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function idbPut(val, key = KEY) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

const idbKeys = () => new Promise((resolve) => {
  const r = db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys();
  r.onsuccess = () => resolve(r.result || []); r.onerror = () => resolve([]);
});
const idbDel = (key) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(key);
  tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
});

export async function load() {
  let data = null;
  try {
    db = await openDB();
    data = await idbGet();
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar, nutze localStorage', e);
    db = null;
  }
  if (!data) {
    try { data = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { data = null; }
  }
  // Schnappschuss vor einem Update: alter Stand bleibt im Gerät, wiederherstellbar unter Profil → Daten
  if (data && (data.appv || 0) < APPV) {
    try {
      const snap = { at: Date.now(), from: data.appv || 10, state: JSON.parse(JSON.stringify(data)) };
      if (db) await idbPut(snap, 'snap-v' + (data.appv || 10));
      else localStorage.setItem('gains-snap-v' + (data.appv || 10), JSON.stringify(snap));
    } catch (e) { console.warn('Schnappschuss fehlgeschlagen', e); }
  }
  Object.assign(state, migrate(data || defaults()));
  state.appv = APPV;
  // Dauerhaften Speicher anfragen, damit iOS/Browser nichts löscht
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { /* egal */ }
}

function migrate(s) {
  const d = defaults();
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  s.settings = { ...d.settings, ...s.settings, foodGoals: { ...d.settings.foodGoals, ...(s.settings || {}).foodGoals } };
  s.food = { ...d.food, ...s.food };
  s.profile = { ...d.profile, ...s.profile };
  s.backup = { ...d.backup, ...s.backup };
  s.run = { ...d.run, ...s.run };
  s.week = { ...d.week, ...s.week };
  s.health = { ...d.health, ...s.health };
  s.game = s.game || {};
  delete s.friends; // Duelle gibt es in Zenit nicht
  // v12: 8er-Regel für alle Übungen (2 Arbeitssätze à 8 Wdh. → Gewicht hoch) und erster Satz = Aufwärmsatz
  if ((s.appv || 10) < 12) {
    for (const id of Object.keys(s.exSettings || {})) s.exSettings[id] = { ...s.exSettings[id], rmin: 6, rmax: 8 };
    for (const w of s.workouts || []) for (const it of w.items || []) {
      const sets = it.sets || [];
      if (sets.length < 2 || sets.some((x) => x.warm)) continue;
      const top = Math.max(...sets.map((x) => x.w || 0));
      if ((sets[0].w || 0) < top) sets[0].warm = true; // war leichter: das war das Aufwärmen
    }
  }
  // v13: Satzpause überall 2:30
  if ((s.appv || 10) < 13) {
    s.settings = { ...(s.settings || {}), restSec: 150 };
    for (const id of Object.keys(s.exSettings || {})) s.exSettings[id] = { ...s.exSettings[id], rest: 150 };
  }
  // v14: Laufen, Tages-Check und Gewohnheiten kommen dazu (nur neue Felder). Geplante Trainingstage wandern in den Wochenplan.
  if ((s.appv || 10) < 14 && !s.week.gym && ((s.settings.foodSplit || {}).wd || []).length) s.week.gym = [...s.settings.foodSplit.wd].sort();
  return s;
}

let saveTimer;
const watchers = new Set();
export const onSave = (fn) => watchers.add(fn);
export function save(now = false) {
  clearTimeout(saveTimer); watchers.forEach((f) => f());
  const run = async () => {
    const snap = JSON.parse(JSON.stringify(state));
    try {
      if (db) await idbPut(snap);
      else localStorage.setItem(LS_KEY, JSON.stringify(snap));
    } catch (e) {
      console.error('Speichern fehlgeschlagen', e);
      try { localStorage.setItem(LS_KEY, JSON.stringify(snap)); } catch { /* voll */ }
    }
  };
  if (now) return run();
  saveTimer = setTimeout(run, 250);
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });

// ---------- Backup ----------
// Datei bauen. wrap: optional async (text) => verschlüsselter Text (dann landet „verschluesselt“ im Dateinamen)
export async function buildBackup(wrap = null) {
  const photos = {};
  for (const p of state.photos || []) { const d = await getPhoto(p.id); if (d) photos[p.id] = d; }
  const tracks = {};
  for (const a of state.activities || []) if (a.trk) { const d = await getTrack(a.id); if (d) tracks[a.id] = d; }
  const now = new Date();
  let data = JSON.stringify({ app: 'Zenit', format: 1, exported: now.toISOString(), state, photos, tracks });
  if (wrap) data = await wrap(data);
  const z = (x) => String(x).padStart(2, '0');
  const name = `zenit-backup-${todayKey(now)}-${z(now.getHours())}${z(now.getMinutes())}${wrap ? '-verschluesselt' : ''}.json`;
  return new File([data], name, { type: 'application/json' });
}
// Teilen-Menü öffnen. Muss direkt aus einem Fingertipp heraus aufgerufen werden, sonst blockt iOS.
// Nur die Datei übergeben: mit Titel oder Text legt iOS sonst eine zweite Textdatei dazu.
export async function shareBackup(file) {
  const n = await shareNative(file); if (n) return n;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'abort'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}

// Datei lesen und prüfen, ohne etwas zu ändern.
// unwrap: async (obj) => entschlüsselter Text, wird nur bei verschlüsselten Dateien gerufen
export async function readBackup(file, unwrap = null) {
  const parse = (t) => { try { return JSON.parse(t); } catch { throw new Error('Die Datei ist beschädigt oder kein Backup'); } };
  let obj = parse(await file.text());
  if (obj && obj.enc) {
    if (!unwrap) throw new Error('Backup ist verschlüsselt');
    obj = parse(await unwrap(obj));
  }
  const s = obj && (obj.state || obj);
  const list = (x) => Array.isArray(x) && x.every((e) => e && Array.isArray(e.items));
  if (!s || !list(s.workouts) || !list(s.plans)) throw new Error('Keine gültige Zenit-Backup-Datei');
  if ((s.appv || 0) > APPV) throw new Error('Das Backup stammt aus einer neueren Version. Aktualisiere zuerst Zenit.');
  const exported = obj.exported ? Date.parse(obj.exported) || null : null;
  const log = (s.food || {}).log || {};
  return {
    state: s, photos: obj.photos || {}, tracks: obj.tracks || {},
    info: { exported, workouts: s.workouts.filter((w) => !w.baseline).length, plans: s.plans.length, runs: (s.activities || []).length, foodDays: Object.keys(log).filter((k) => (log[k] || []).length).length, photos: Object.keys(obj.photos || {}).length },
  };
}
// Geprüftes Backup einspielen. Reihenfolge: erst alles vorbereiten und den jetzigen Stand sichern, dann tauschen.
export async function applyBackup(bk) {
  const next = migrate(JSON.parse(JSON.stringify(bk.state)));
  next.appv = APPV;
  next.backup = { ...next.backup, last: bk.info.exported || (next.backup || {}).last || null, snooze: 0 };
  await snapshotNow('import');
  for (const [id, d] of Object.entries(bk.photos)) await putPhoto(id, d);
  for (const [id, d] of Object.entries(bk.tracks || {})) await putTrack(id, d);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
  await save(true);
}
// Kopie des jetzigen Stands, die letzten drei bleiben
async function snapshotNow(why) {
  const snap = { at: Date.now(), from: why, state: JSON.parse(JSON.stringify(state)) };
  const key = `snap-${why}-${snap.at}`;
  if (!db) { localStorage.setItem('gains-' + key, JSON.stringify(snap)); return; }
  await idbPut(snap, key);
  const old = (await idbKeys()).filter((k) => String(k).startsWith(`snap-${why}-`)).sort().slice(0, -3);
  for (const k of old) await idbDel(k);
}

export async function resetAll() {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, defaults());
  await save(true);
}

// ---------- Schnappschüsse ----------
export async function listSnapshots() {
  const out = [];
  if (db) {
    const keys = await idbKeys();
    for (const k of keys.filter((k) => String(k).startsWith('snap-'))) {
      const v = await new Promise((resolve) => { const tx = db.transaction(STORE, 'readonly'); const r = tx.objectStore(STORE).get(k); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(null); });
      if (v) out.push({ key: k, at: v.at, why: v.from, n: (v.state.workouts || []).filter((w) => !w.baseline).length, state: v.state });
    }
  } else {
    for (const k of Object.keys(localStorage).filter((k) => k.startsWith('gains-snap-'))) {
      try { const v = JSON.parse(localStorage.getItem(k)); out.push({ key: k, at: v.at, why: v.from, n: (v.state.workouts || []).filter((w) => !w.baseline).length, state: v.state }); } catch { /* kaputt */ }
    }
  }
  return out.sort((a, b) => b.at - a.at);
}
export async function restoreSnapshot(snap) {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, migrate(JSON.parse(JSON.stringify(snap.state))));
  state.appv = APPV;
  await save(true);
}

// ---------- Komfort-Getter ----------
export const currentBW = () => {
  const bw = state.bodyweight;
  return bw.length ? bw[bw.length - 1].kg : null;
};
export function setBW(kg, day = todayKey()) {
  const i = state.bodyweight.findIndex((b) => b.d === day);
  if (i >= 0) state.bodyweight[i].kg = kg; else state.bodyweight.push({ d: day, kg });
  state.bodyweight.sort((a, b) => a.d.localeCompare(b.d));
  save();
}

// ---------- Fortschrittsfotos (eigener Speicher, damit der Zustand klein bleibt) ----------
function photoTx(mode, fn) {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('Kein Speicher')); return; }
    const tx = db.transaction(PHOTOS, mode);
    const r = fn(tx.objectStore(PHOTOS));
    tx.oncomplete = () => resolve(r && r.result);
    tx.onerror = () => reject(tx.error);
  });
}
export const putPhoto = (id, dataUrl) => photoTx('readwrite', (st) => st.put(dataUrl, id));
export const getPhoto = (id) => photoTx('readonly', (st) => st.get(id)).catch(() => null);
export const delPhoto = (id) => photoTx('readwrite', (st) => st.delete(id));

// ---------- Kurven der Läufe (Strecke, Puls, Höhe): gleicher Speicher wie die Fotos ----------
export const putTrack = (id, d) => photoTx('readwrite', (st) => st.put(d, 'trk-' + id)).catch(() => null);
export const getTrack = (id) => photoTx('readonly', (st) => st.get('trk-' + id)).catch(() => null);
export const delTrack = (id) => photoTx('readwrite', (st) => st.delete('trk-' + id)).catch(() => null);
