// Erholung und Alltag: Tages-Check, Gewohnheiten, Pausen und die Tagesform. Reine Logik, keine Oberfläche.
import { state } from './store.js';
import { todayKey, addDays, keyToDate, uid } from './util.js';
import { loadNow } from './run.js';

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
export const dayOf = (k = todayKey()) => state.day[k] || {};
export function setDay(k, patch) {
  const d = { ...(state.day[k] || {}), ...patch };
  for (const x of Object.keys(d)) if (d[x] == null || d[x] === false) delete d[x];
  if (Object.keys(d).length) state.day[k] = d; else delete state.day[k];
}
// au: automatisch aus Apple Health (s Schlaf, r Ruhepuls). Das zählt für die Tagesform, aber nicht als ausgefüllter Check.
export const checked = (d) => d.energy != null || d.sore != null || !!d.sick || (d.sleep != null && !(d.au || {}).s) || (d.rhr != null && !(d.au || {}).r);

// ---------- Tagesform ----------
// 0 bis 100 aus Schlaf, Energie, Muskelkater, Ruhepuls und Belastung. Zählt nur, was eingetragen ist.
export function readiness(k = todayKey()) {
  const d = dayOf(k);
  if (d.sick) return { score: 10, lv: 'bad', t: 'Heute Pause', s: 'Krank oder Schmerzen: Ruhe bringt dich schneller zurück als Training.', why: [] };
  const parts = [], why = [], add = (v, w) => parts.push([Math.max(0, Math.min(100, v)), w]);
  if (d.sleep != null) { add(d.sleep >= 8 ? 100 : 100 - (8 - d.sleep) * 22, 3); if (d.sleep < 6.5) why.push('wenig geschlafen'); else if (d.sleep >= 8) why.push('gut geschlafen'); }
  if (d.energy != null) { add((d.energy - 1) * 25, 3); if (d.energy <= 2) why.push('wenig Energie'); }
  if (d.sore != null) { add(100 - (d.sore - 1) * 22, 2); if (d.sore >= 4) why.push('starker Muskelkater'); }
  const base = median(Array.from({ length: 30 }, (_, i) => dayOf(addDays(k, -i - 1)).rhr).filter(Boolean));
  if (d.rhr != null && base) { const up = d.rhr - base; add(85 - up * 7, 2); if (up >= 5) why.push(`Ruhepuls ${up} über normal`); else if (up <= -3) why.push('Ruhepuls niedrig'); }
  const hv = Array.from({ length: 60 }, (_, i) => dayOf(addDays(k, -i - 1)).hrv).filter(Boolean);
  if (d.hrv != null && hv.length >= 10) { const m = hv.reduce((a, b) => a + b, 0) / hv.length, z = (d.hrv - m) / (Math.sqrt(hv.reduce((a, b) => a + (b - m) ** 2, 0) / hv.length) || 1); add(80 + z * 18, 2.5); if (z <= -1) why.push('HRV niedrig'); else if (z >= 1) why.push('HRV hoch'); }
  if (!parts.length) return null;
  const L = loadNow(k);
  if (L.ready) { add(L.ratio <= 1 ? 90 : 90 - (L.ratio - 1) * 90, 2); if (L.ratio > 1.4) why.push('viel trainiert in den letzten Tagen'); }
  const score = Math.round(parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0));
  const lv = score >= 70 ? 'ok' : score >= 45 ? 'warn' : 'bad';
  return { score, lv, why, t: lv === 'ok' ? 'Bereit für Training' : lv === 'warn' ? 'Lieber etwas ruhiger' : 'Erholung geht vor',
    s: lv === 'ok' ? 'Du kannst heute wie geplant trainieren.' : lv === 'warn' ? 'Trainier, aber nimm Tempo oder Gewicht etwas raus.' : 'Ein ruhiger Tag oder nur locker bewegen bringt dir heute mehr.' };
}
export function checkStreak(today = todayKey()) {
  let n = 0;
  for (let k = checked(dayOf(today)) ? today : addDays(today, -1); checked(dayOf(k)); k = addDays(k, -1)) n++;
  return n;
}
export const avgOf = (f, days = 7, today = todayKey()) => { const v = Array.from({ length: days }, (_, i) => dayOf(addDays(today, -i))[f]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

// ---------- Gewohnheiten ----------
export const HABIT_IDEAS = ['2 Liter trinken', '10 Minuten dehnen', '8.000 Schritte', 'Vor 23 Uhr ins Bett', 'Kreatin', 'Vitamin D', 'Omega-3', 'Obst und Gemüse', 'Kein Alkohol', '10 Minuten lesen'];
export function addHabit(name) {
  const t = String(name || '').trim().slice(0, 40);
  if (!t || state.habits.some((h) => h.n.toLowerCase() === t.toLowerCase())) return null;
  const h = { id: uid('h'), n: t, since: todayKey() };
  state.habits.push(h); return h;
}
export const habitDone = (id, k = todayKey()) => !!(dayOf(k).hab || {})[id];
export function toggleHabit(id, k = todayKey()) {
  const hab = { ...(dayOf(k).hab || {}) };
  if (hab[id]) delete hab[id]; else hab[id] = true;
  setDay(k, { hab: Object.keys(hab).length ? hab : null });
  return !!hab[id];
}
export function habitStreak(id, today = todayKey()) {
  let n = 0;
  for (let k = habitDone(id, today) ? today : addDays(today, -1); habitDone(id, k); k = addDays(k, -1)) n++;
  return n;
}
export const removeHabit = (id) => { state.habits = state.habits.filter((h) => h.id !== id); };

// ---------- Pausen ----------
export const WHY = [['ill', 'Krank'], ['injury', 'Verletzt'], ['holiday', 'Urlaub'], ['other', 'Anderes']];
export const pauseOn = (k = todayKey()) => state.pauses.find((p) => p.from <= k && k <= p.to) || null;
export function addPause(from, to, why) {
  if (!from || !to || to < from) return null;
  const p = { id: uid('ps'), from, to, why };
  state.pauses.push(p); state.pauses.sort((a, b) => a.from.localeCompare(b.from)); return p;
}
// Vorzeitig zurück: Pause endet gestern. War sie noch gar nicht richtig da, verschwindet sie ganz.
export function endPause(id, today = todayKey()) {
  const p = state.pauses.find((x) => x.id === id); if (!p) return;
  const y = addDays(today, -1);
  if (p.from > y) state.pauses = state.pauses.filter((x) => x !== p); else if (p.to > y) p.to = y;
}
// Eine Woche gilt als Pause, wenn mindestens drei Tage darin frei waren
export function pausedWeek(ws) {
  const first = todayKey(new Date(ws));
  let n = 0;
  for (let i = 0; i < 7; i++) if (pauseOn(addDays(first, i))) n++;
  return n >= 3;
}
export const pauseDaysLeft = (p, today = todayKey()) => Math.round((keyToDate(p.to) - keyToDate(today)) / 864e5) + 1;

// ---------- Werte aus Apple Health ----------
// Füllt nur Lücken: was von Hand eingetragen ist, bleibt
export function applyHealth(h) {
  const res = { weight: 0, rest: 0, sleep: 0 };
  const have = new Set(state.bodyweight.map((b) => b.d));
  for (const [k, kg] of Object.entries(h.weight || {})) if (!have.has(k) && kg >= 30 && kg <= 300) { state.bodyweight.push({ d: k, kg: Math.round(kg * 10) / 10 }); res.weight++; }
  if (res.weight) state.bodyweight.sort((a, b) => a.d.localeCompare(b.d));
  for (const [k, v] of Object.entries(h.rest || {})) if (dayOf(k).rhr == null && v >= 28 && v <= 120) { setDay(k, { rhr: v }); res.rest++; }
  for (const [k, v] of Object.entries(h.sleep || {})) if (dayOf(k).sleep == null && v >= 2 && v <= 16) { setDay(k, { sleep: Math.round(v * 10) / 10 }); res.sleep++; }
  return res;
}
