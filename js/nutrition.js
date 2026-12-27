// Ernährungs-Rechnung: Bedarf, Tagesziele, Trainings- und Ruhetage, Wochenwerte, Kalorienziel-Check.
// Reine Logik, keine Oberfläche.
import { state, currentBW } from './store.js';
import { goalOf } from './goals.js';
import { todayKey, addDays, keyToDate, weekStart, uid } from './util.js';
import { kcalOf } from './activity.js';

const DAY = 864e5;
export const ACT = [
  [1.2, 'Wenig Bewegung', 'Bürojob, kaum Sport'],
  [1.375, 'Leicht aktiv', 'Bürojob und 1 bis 3 Trainings pro Woche'],
  [1.55, 'Aktiv', '3 bis 5 Trainings pro Woche'],
  [1.725, 'Sehr aktiv', '6 bis 7 Trainings oder körperlicher Job'],
];

// ---------- Einträge ----------
export const entryVals = (e) => {
  const k = e.quick ? 1 : (e.g || 0) / 100, v = e.per100 || {};
  return { kcal: (v.kcal || 0) * k, p: (v.p || 0) * k, c: (v.c || 0) * k, f: (v.f || 0) * k };
};
export const sumVals = (list) => list.reduce((a, e) => { const v = entryVals(e); a.kcal += v.kcal; a.p += v.p; a.c += v.c; a.f += v.f; return a; }, { kcal: 0, p: 0, c: 0, f: 0 });

// ---------- Bedarf ----------
// Grundumsatz nach Mifflin-St Jeor
export const bmrOf = ({ w, h, a, sex }) => (w && h && a ? 10 * w + 6.25 * h - 5 * a + (sex === 'w' ? -161 : 5) : null);
// Darunter schlägt Zenit nie etwas vor
export const kcalFloor = (d) => Math.max(bmrOf(d) || 0, d.sex === 'w' ? 1200 : 1500);
const me = () => ({ w: currentBW(), h: state.profile.height, a: state.profile.age, sex: state.settings.sex });

// Kalorien auf Makros verteilen: Protein nach Ziel, Fett 0,9 g je kg, der Rest sind Kohlenhydrate
export function macrosFor(kcal, w, goal) {
  const p = Math.round(w * goalOf(goal).p), f = Math.round(w * 0.9);
  return { kcal, p, c: Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4)), f };
}

export function calcNeeds({ w, h, a, sex, act, goal }) {
  const bmr = bmrOf({ w, h, a, sex });
  if (!bmr) return null;
  const tdee = bmr * act;
  const floor = kcalFloor({ w, h, a, sex });
  let kcal = Math.round((tdee + goalOf(goal).adj) / 10) * 10;
  const clamped = kcal < floor;
  if (clamped) kcal = Math.round(floor / 10) * 10;
  const weekly = ((kcal - tdee) * 7) / 7700; // kg pro Woche
  return { bmr: Math.round(bmr), tdee: Math.round(tdee / 10) * 10, ...macrosFor(kcal, w, goal), weekly, clamped };
}

// ---------- Trainings- und Ruhetage ----------
export const SPLIT_PCT = [[15, 'Leicht'], [25, 'Mittel'], [35, 'Deutlich']]; // Abstand in % vom Tagesziel
const wdOf = (key) => (keyToDate(key).getDay() + 6) % 7; // 0 = Montag

// Verschiebt Kalorien (nur Kohlenhydrate) auf die Trainingstage. Der Wochenschnitt bleibt gleich.
// pct = Abstand zwischen Trainings- und Ruhetag, n = Trainingstage pro Woche.
// Ruhetage sinken höchstens um 25 % und nie unter floor.
export function splitGoals(base, { pct = 25, n = 3 } = {}, floor = 1500) {
  const t = Math.min(6, Math.max(1, n)), r = 7 - t;
  const room = Math.max(0, Math.min(base.kcal * 0.25, base.kcal - floor, (base.c - 50) * 4));
  const down = Math.min((base.kcal * (pct / 100) * t) / 7, room);
  const up = (down * r) / t;
  const mk = (d) => ({ ...base, kcal: Math.round((base.kcal + d) / 10) * 10, c: Math.round(base.c + d / 4) });
  return { t: mk(up), r: mk(-down) };
}
export const splitOn = () => !!(state.settings.foodSplit || {}).on;
// Feste Trainingstage: eigene Auswahl fürs Essen, sonst der Wochenplan aus Kraft und Laufen
export const plannedDays = () => { const wd = (state.settings.foodSplit || {}).wd || []; return wd.length ? wd : [...new Set([...(state.week.gym || []), ...(state.week.run || [])])]; };
const splitDays = () => Math.min(6, plannedDays().length || state.profile.days || 3);
const actsOn = (key) => state.activities.filter((a) => todayKey(new Date(a.start)) === key);

// Trainingstag? Von Hand gesetzt geht vor, dann echtes Training, dann (ab heute) die geplanten Wochentage.
export function isTrainDay(key, today = todayKey()) {
  const man = (state.food.dayType || {})[key];
  if (man) return man === 't';
  if (state.workouts.some((w) => !w.baseline && todayKey(new Date(w.start)) === key)) return true;
  if (actsOn(key).some((a) => (a.dur || 0) >= 1200)) return true;
  if (key < today) return false;
  if (key === today && state.active) return true;
  return plannedDays().includes(wdOf(key));
}

// ---------- Ziele mit Verlauf ----------
// Jede Änderung wird mit Datum gemerkt. So werden alte Tage weiter an dem Ziel gemessen, das damals galt.
const START = '2000-01-01';
const snap = () => {
  const { kcal, p, c, f } = state.settings.foodGoals, s = state.settings.foodSplit || {};
  return { kcal, p, c, f, split: s.on ? { pct: s.pct, n: splitDays() } : null, ...(s.act ? { act: true } : {}) };
};
export function changeFood(fn, today = todayKey()) {
  const log = (state.food.goalLog ||= []);
  if (!log.length) log.push({ from: START, ...snap() });
  fn();
  const e = { from: today, ...snap() }, i = log.findIndex((x) => x.from === today);
  if (i >= 0) log[i] = e; else log.push(e);
  log.sort((a, b) => a.from.localeCompare(b.from));
}
export const setGoals = (g, today) => changeFood(() => { state.settings.foodGoals = g; }, today);

export function goalFor(key, today = todayKey()) {
  const log = state.food.goalLog || [];
  const e = [...log].reverse().find((x) => x.from <= key) || log[0] || snap();
  const base = { kcal: e.kcal, p: e.p, c: e.c, f: e.f };
  // Läufe anrechnen: die Hälfte, weil dein Alltag schon Training enthält. Kommt als Kohlenhydrate dazu.
  const extra = e.act ? Math.round((actsOn(key).reduce((a, x) => a + kcalOf(x), 0) * 0.5) / 10) * 10 : 0;
  const plus = (g) => (extra ? { ...g, kcal: g.kcal + extra, c: g.c + Math.round(extra / 4), extra } : g);
  if (!e.split) return { ...plus(base), kind: null };
  const kind = isTrainDay(key, today) ? 't' : 'r';
  return { ...plus(splitGoals(base, e.split, kcalFloor(me()))[kind]), kind };
}

// ---------- Schneller eintragen ----------
export const foodKey = (f) => f.fid || f.code || (f.own ? f.id : null) || f.name;
export const isFavFood = (f) => (state.food.fav || []).some((x) => foodKey(x) === foodKey(f));
const slim = (f) => ({ id: f.own ? f.id : foodKey(f), name: f.name, brand: f.brand, img: f.img, code: f.code, serving: f.serving ?? null, per100: f.per100, ...(f.own ? { own: true } : {}), ...(f.fid ? { fid: f.fid } : {}), ...(f.lastG ? { lastG: f.lastG } : {}) });
export function toggleFavFood(f) {
  const list = (state.food.fav ||= []), k = foodKey(f), i = list.findIndex((x) => foodKey(x) === k);
  if (i >= 0) { list.splice(i, 1); return false; }
  list.unshift(slim({ ...f, lastG: f.lastG || f.g }));
  return true;
}
// Nach dem Eintragen merken: Reihenfolge der letzten Lebensmittel und die Menge für den nächsten Tipp
export function remember(food, g) {
  const k = foodKey(food), item = { ...slim(food), lastG: g };
  state.food.recent = [item, ...state.food.recent.filter((x) => foodKey(x) !== k)].slice(0, 40);
  const fav = (state.food.fav || []).find((x) => foodKey(x) === k);
  if (fav) fav.lastG = g;
}
const cloneEntry = (e, meal) => ({ ...JSON.parse(JSON.stringify(e)), id: uid('e'), meal: meal || e.meal });
export const entryOf = (food, g, meal) => ({ id: uid('e'), meal, name: food.name, brand: food.brand, img: food.img, code: food.code, fid: foodKey(food), g, per100: food.per100 });

// Letzter Tag (höchstens eine Woche zurück), an dem diese Mahlzeit eingetragen war
export function lastMeal(day, meal) {
  for (let i = 1; i <= 7; i++) {
    const k = addDays(day, -i), items = (state.food.log[k] || []).filter((e) => e.meal === meal);
    if (items.length) return { key: k, ago: i, items };
  }
  return null;
}
export function copyEntries(items, day, meal = null) {
  const made = items.map((e) => cloneEntry(e, meal));
  (state.food.log[day] ||= []).push(...made);
  return made;
}
export function saveMeal(name, items) {
  const m = { id: uid('m'), name, items: items.map((e) => { const c = cloneEntry(e); delete c.id; delete c.meal; return c; }) };
  (state.food.meals ||= []).unshift(m);
  return m;
}

// ---------- Woche ----------
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export function weekSummary(ws, today = todayKey()) {
  const first = todayKey(new Date(ws));
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(first, i), log = state.food.log[key] || [], v = sumVals(log), goal = goalFor(key, today);
    return { key, i, n: log.length, ...v, goal, future: key > today, today: key === today,
      kHit: log.length > 0 && v.kcal >= goal.kcal * 0.9 && v.kcal <= goal.kcal * 1.1, pHit: log.length > 0 && v.p >= goal.p * 0.95 };
  });
  const logged = days.filter((d) => d.n && !d.future);
  // Heute ist noch nicht vorbei und würde den Schnitt drücken
  const done = logged.filter((d) => !d.today), used = done.length ? done : logged;
  const bw = (from, to) => mean(state.bodyweight.filter((b) => b.d >= from && b.d <= to).map((b) => b.kg));
  const now = bw(first, addDays(first, 6)), prev = bw(addDays(first, -7), addDays(first, -1));
  return {
    days, n: used.length, skipsToday: done.length > 0 && logged.length > done.length,
    avg: used.length ? { kcal: mean(used.map((d) => d.kcal)), p: mean(used.map((d) => d.p)), c: mean(used.map((d) => d.c)), f: mean(used.map((d) => d.f)) } : null,
    goal: used.length ? { kcal: mean(used.map((d) => d.goal.kcal)), p: mean(used.map((d) => d.goal.p)) } : null,
    kHits: used.filter((d) => d.kHit).length, pHits: used.filter((d) => d.pHit).length,
    weight: now, weightDiff: now != null && prev != null ? now - prev : null,
  };
}
export const thisWeek = () => weekStart(Date.now());

// ---------- Kalorienziel-Check ----------
// Vergleicht, was du gegessen hast, mit dem, was die Waage macht, und schätzt daraus deinen echten Bedarf.
// Ändert nie etwas selbst, sondern liefert nur einen Vorschlag.
export const CHECK = { window: 28, food: 10, weights: 5, span: 14, pause: 14, min: 80, max: 200 };
export function checkGoal(today = todayKey()) {
  const G = goalOf(state.profile.goal), base = state.settings.foodGoals.kcal;
  if (!state.profile.goal || !bmrOf(me())) return { state: 'profile' };
  const from = addDays(today, -CHECK.window), wts = state.bodyweight.filter((b) => b.d >= from && b.d <= today);
  const t = (k) => Math.round(keyToDate(k).getTime() / DAY);
  const span = wts.length > 1 ? t(wts.at(-1).d) - t(wts[0].d) : 0;
  // Nur ganze Tage zählen: heute läuft noch, und fast leere Tage sind meist nur halb eingetragen
  const full = Object.keys(state.food.log).filter((k) => k >= (wts.length > 1 ? wts[0].d : from) && k < today)
    .map((k) => sumVals(state.food.log[k]).kcal).filter((v) => v >= Math.max(800, base * 0.4));
  const needFood = Math.max(CHECK.food, Math.ceil(span * 0.6));
  const need = { food: Math.max(0, needFood - full.length), weights: Math.max(0, CHECK.weights - wts.length), span: Math.max(0, CHECK.span - span) };
  if (need.food || need.weights || need.span) return { state: 'need', ...need };
  // Gewichtstrend per Ausgleichsgerade, damit ein einzelner Wert nicht zu viel zählt
  const xs = wts.map((b) => t(b.d)), ys = wts.map((b) => b.kg), mx = mean(xs), my = mean(ys);
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const eaten = mean(full), tdee = eaten - slope * 7700, bmr = bmrOf(me());
  const res = { eaten: Math.round(eaten), trend: slope * 7, target: (G.adj * 7) / 7700, tdee: Math.round(tdee / 10) * 10, days: full.length };
  if (tdee < bmr || tdee > bmr * 2.6) return { state: 'unclear', ...res };
  const floor = kcalFloor(me());
  const want = Math.max(floor, tdee + G.adj);
  const step = Math.max(-CHECK.max, Math.min(CHECK.max, want - base));
  const kcal = Math.max(Math.ceil(floor / 10) * 10, Math.round((base + step) / 10) * 10);
  if (Math.abs(kcal - base) < CHECK.min) return { state: 'ok', ...res };
  const last = state.food.checkedAt;
  if (last && t(today) - t(last) < CHECK.pause) return { state: 'wait', left: CHECK.pause - (t(today) - t(last)), ...res };
  return { state: 'propose', ...res, ...macrosFor(kcal, currentBW(), state.profile.goal), diff: kcal - base };
}
export function acceptCheck(r, today = todayKey()) {
  setGoals({ kcal: r.kcal, p: r.p, c: r.c, f: r.f, calc: true }, today);
  state.food.checkedAt = today;
}
