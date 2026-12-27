// Verläufe für die großen Kurven: Form, Kraft, Laufprognose, Gewicht. Reine Logik, keine Oberfläche.
// Jeder Verlauf ist eine Liste { x: Zeitpunkt, y: Wert }, nach Zeit sortiert.
import { state } from './store.js';
import { getEx, nameKey, e1rm, setLoad } from './data.js';
import { dayLoads, fitness, predict } from './run.js';
import { runs } from './activity.js';
import { todayKey, addDays, keyToDate } from './util.js';

const DAY = 864e5, noon = (k) => keyToDate(k).getTime() + DAY / 2;

// Form: gleitender Schnitt deiner Trainingsbelastung über etwa sechs Wochen, aus Kraft, Laufen und allem anderen.
// Startet bei null und wächst mit jeder Einheit, in Ruhephasen sinkt sie langsam.
export function formSeries(today = todayKey()) {
  const d = dayLoads(), keys = Object.keys(d).sort(); if (!keys.length) return [];
  const out = [{ x: noon(addDays(keys[0], -1)), y: 0 }]; let f = 0;
  for (let k = keys[0], i = 0; k <= today && i < 6000; k = addDays(k, 1), i++) { const v = d[k]; f += ((v ? v.run + v.gym + v.other : 0) - f) / 42; out.push({ x: noon(k), y: f }); }
  return out;
}

// Kraft: wie viel stärker du seit dem ersten Training geworden bist, in Prozent.
// Verkettet: Eine Übung verändert den Wert erst ab ihrem zweiten Mal, neue Übungen drücken ihn also nie nach unten.
export function strengthSeries() {
  const last = {}, out = []; let idx = 1;
  for (const w of [...state.workouts].sort((a, b) => a.start - b.start)) {
    const top = {};
    for (const it of w.items) {
      const e = getEx(it.exId), k = nameKey(it.exId), v = Math.max(0, ...it.sets.filter((s) => !s.warm && s.r).map((s) => e1rm(setLoad(e, s.w, w.bw), s.r)));
      if (v > 0) top[k] = Math.max(top[k] || 0, v);
    }
    const ks = Object.keys(top); if (!ks.length) continue;
    // Ausreißer dämpfen: Ein Tippfehler soll nicht die ganze Kurve verbiegen
    const ch = ks.filter((k) => last[k]).map((k) => Math.max(-0.25, Math.min(0.25, top[k] / last[k] - 1)));
    for (const k of ks) last[k] = top[k];
    if (ch.length) idx *= 1 + ch.reduce((a, b) => a + b, 0) / Object.keys(last).length;
    out.push({ x: w.start, y: (idx - 1) * 100 });
  }
  return out;
}

// Laufprognose in Sekunden, so wie sie nach jedem Lauf stand
export function runSeries(dist, now = Date.now(), up = 0) {
  const R = runs().filter((a) => a.start <= now), st = Math.max(1, Math.ceil(R.length / 90)), out = [];
  R.forEach((a, i) => {
    if (i % st && i !== R.length - 1) return;
    const t = a.start + 1, fit = fitness(t), p = fit && predict(dist, { up, now: t, fit }); if (p) out.push({ x: a.start, y: p.t });
  });
  // Bis heute weiterziehen: Ohne Läufe wird die Prognose mit der Zeit schlechter
  const f = fitness(now), p = f && predict(dist, { up, now, fit: f });
  if (p && out.length && now - out.at(-1).x > DAY) out.push({ x: now, y: p.t });
  return out;
}
export const weightSeries = () => state.bodyweight.map((b) => ({ x: noon(b.d), y: b.kg }));

// Ausschnitt für einen Zeitraum. Der letzte Punkt davor kommt mit, damit die Kurve am Rand beginnt.
export function slice(pts, days, now = Date.now()) {
  if (!pts.length) return [];
  const from = now - days * DAY, i = pts.findIndex((p) => p.x >= from);
  if (i < 0) return [{ x: from, y: pts.at(-1).y }, pts.at(-1)].map((p, j) => (j ? { ...p, x: now } : p));
  const s = pts.slice(i); if (i > 0) { const a = pts[i - 1], b = pts[i]; s.unshift({ x: from, y: a.y + (b.y - a.y) * Math.max(0, Math.min(1, (from - a.x) / (b.x - a.x || 1))) }); }
  return s;
}
export const change = (pts, days, now) => { const s = slice(pts, days, now); return s.length > 1 ? s.at(-1).y - s[0].y : null; };
