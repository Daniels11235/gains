// Monatsrückblick: Zahlen eines Monats aus Verlauf, Ernährung, Gewicht und Rängen.
// Reine Logik, keine Oberfläche.
import { state } from './store.js';
import { getEx } from './data.js';
import { game, dayFood, XP } from './game.js';
import { sumVals } from './nutrition.js';
import { todayKey } from './util.js';

export const ymOf = (d = new Date()) => todayKey(d).slice(0, 7);
export const ymShift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return ymOf(new Date(y, m - 1 + n, 1)); };
export const ymLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
const real = () => state.workouts.filter((w) => !w.baseline);
const inMonth = (ym) => real().filter((w) => ymOf(new Date(w.start)) === ym);

// Erster Monat mit Daten, damit man nicht endlos zurückblättert
export function firstMonth() {
  const a = [...real().map((w) => ymOf(new Date(w.start))), ...Object.keys(state.food.log).filter((k) => state.food.log[k].length).map((k) => k.slice(0, 7))].sort();
  return a[0] || ymOf();
}

export function monthStats(ym) {
  const G = game(), W = inMonth(ym);
  const s = { ym, label: ymLabel(ym), workouts: W.length, minutes: 0, sets: 0, tons: 0, ghosts: 0, xp: 0, prCount: 0 };
  const pr = {}, ex = {}, mus = {};
  for (const w of W) {
    const b = G.byW[w.id]; if (!b) continue;
    s.minutes += Math.max(0, Math.round((w.end - w.start) / 60000));
    s.sets += b.nSets; s.tons += b.vol / 1000; s.ghosts += b.ghosts; s.xp += b.xp; s.prCount += b.prs.length;
    // Je Übung zählt der Weg vom Stand vor dem Monat bis zum besten Wert im Monat
    for (const p of b.prs) { const o = (pr[p.exId] ||= { exId: p.exId, name: p.name, from: p.prev, to: 0 }); o.to = Math.max(o.to, p.e1rm); }
    for (const it of w.items) { const n = it.sets.filter((x) => !x.warm && x.r).length; if (n) ex[it.exId] = (ex[it.exId] || 0) + n; }
    for (const [m, n] of Object.entries(b.musc)) mus[m] = (mus[m] || 0) + n;
  }
  s.prs = Object.values(pr).map((p) => ({ ...p, gain: p.to - p.from, pct: (p.to / p.from - 1) * 100 })).sort((a, b) => b.pct - a.pct);
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);
  s.fav = top(ex)[0] ? { name: getEx(top(ex)[0][0]).n, sets: top(ex)[0][1] } : null;
  s.muscles = top(mus).slice(0, 3);
  // Rang-Aufstiege: je Muskel vom niedrigsten Start bis zum höchsten Ziel
  const rk = {};
  for (const r of (state.game.rankLog || []).filter((x) => x.d.startsWith(ym))) { const o = (rk[r.m] ||= { m: r.m, from: r.from, to: r.to }); o.from = Math.min(o.from, r.from); o.to = Math.max(o.to, r.to); }
  s.ranks = Object.values(rk).sort((a, b) => (b.to - b.from) - (a.to - a.from));
  // Ernährung: heute zählt nicht mit, der Tag ist noch nicht vorbei
  const days = Object.keys(state.food.log).filter((k) => k.startsWith(ym) && k !== todayKey() && state.food.log[k].length);
  s.foodDays = days.length; s.proteinDays = 0; s.kcalDays = 0; s.avgKcal = null;
  for (const k of days) { const f = dayFood(k); if (f.pHit) { s.proteinDays++; s.xp += XP.protein; } if (f.kHit) { s.kcalDays++; s.xp += XP.kcal; } s.xp += (G.day[k] || {}).combo || 0; }
  if (days.length) s.avgKcal = days.reduce((a, k) => a + sumVals(state.food.log[k]).kcal, 0) / days.length;
  const bw = state.bodyweight.filter((b) => b.d.startsWith(ym));
  s.weight = bw.length > 1 ? { from: bw[0].kg, to: bw.at(-1).kg, diff: bw.at(-1).kg - bw[0].kg } : null;
  // Vergleich mit dem Vormonat
  const P = inMonth(ymShift(ym, -1));
  s.prev = P.length ? { workouts: P.length, tons: P.reduce((a, w) => a + ((G.byW[w.id] || {}).vol || 0), 0) / 1000 } : null;
  s.running = ym === ymOf();
  return s;
}
