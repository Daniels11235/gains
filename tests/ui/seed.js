// Realistische Testdaten für den Bedientest und die lokale Vorschau
import { state, save, resetAll, putTrack } from '/js/store.js';
import { normalize, planImport, commitImport } from '/js/activity.js';
import { buildPlans, applyPlans, ALL_GEAR } from '/js/planner.js';
import { makePlan } from '/js/runplan.js';
import { markShown } from '/js/game.js';
import { todayKey, addDays } from '/js/util.js';
export async function seed() {
  await resetAll(); const D = 864e5, now = Date.now(), k = todayKey();
  Object.assign(state.settings, { name: 'Test', onboarded: true, foodGoals: { kcal: 2400, p: 180, c: 250, f: 75, calc: true } }); Object.assign(state.profile, { goal: 'recomp', days: 3, exp: 'mid', height: 180, age: 30, gear: ALL_GEAR, activity: 1.55 });
  applyPlans(buildPlans({ goal: 'recomp', exp: 'mid', days: 3, gear: ALL_GEAR, fav: [], split: null }));
  state.week = { gym: [0, 2, 4], run: [1, 3, 5], long: 5 }; let sd = 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const rows = []; const mk = (ago, km, pace, hr, kind) => { const d = new Date(now - ago * D); d.setHours(17, 10, 0, 0); let x = 0, la = 52.52, lo = 13.40, i = 0; const P = [], n = km * 1000; while (x < n) { let p = pace, h = hr + (x / n) * 5 + Math.sin(i / 20) * 2; if (kind && x > 1800 && x < n - 1400) { const c = (i * 5) % 420 < 240; p = c ? 298 : 560; h = c ? 172 : 150; } const v = (1000 / p) * (1 + (rnd() - 0.5) * 0.08), a = (x / n) * Math.PI * 2; la += (Math.cos(a) + Math.sin(a * 5) * 0.5) * v * 5 / 111195; lo += (Math.sin(a) + Math.cos(a * 4) * 0.4) * v * 5 / 71600; P.push({ t: d.getTime() + i * 5000, lat: la, lon: lo, ele: 250 + Math.sin(a) * 25 + Math.sin(x / 700) * 5, hr: Math.round(h), cad: 81, d: x }); x += v * 5; i++; } rows.push(normalize({ sport: 'run', src: 'Zepp', points: P, start: d.getTime() })); };
  for (let w = 16; w >= 1; w--) { const b = w * 7 - 6, g = 16 - w; if (w === 9) continue; mk(b + 5, 5, 540 - g * 3.5, 146); if (w % 3) mk(b + 3, 6.4, 430, 160, true); mk(b, 6 + g * 0.45, 548 - g * 3.5, 146); }
  await commitImport(planImport(rows), putTrack);
  for (let w = 16; w >= 1; w--) for (const o of [6, 4, 2]) { if (w === 9 || rnd() < 0.12) continue; const d = new Date(now - (w * 7 - o) * D); d.setHours(18, 30, 0, 0); if (d.getTime() > now - D * 0.5) continue; const p = state.plans[(w * 3 + o / 2) % state.plans.length], g = 16 - w; state.workouts.push({ id: 'w' + w + o, planId: p.id, name: p.name, start: d.getTime(), end: d.getTime() + 64 * 6e4, bw: 88, items: p.items.map((it, i) => ({ exId: it.exId, sets: Array.from({ length: it.sets }, (_, j) => ({ r: 8 + (rnd() > 0.6 ? 1 : 0), w: 30 + i * 6 + Math.floor(g / 2) * 1.25, done: true, warm: j === 0 })) })) }); }
  state.workouts.sort((a, b) => a.start - b.start);
  for (let i = 40; i >= 1; i--) { if (i % 3 === 0) state.bodyweight.push({ d: addDays(k, -i), kg: Math.round((80 + i * 0.05 + rnd() * 0.5) * 10) / 10 }); if (i < 20) state.day[addDays(k, -i)] = { sleep: 7 + (i % 3) * 0.5, energy: 3 + (i % 2), sore: 2, rhr: 50 + (i % 3) }; if (i < 15) state.food.log[addDays(k, -i)] = [{ id: 'f' + i, meal: 'l', quick: true, g: 1, name: 'Tag', per100: { kcal: 2250 + (i % 4) * 90, p: 178, c: 230, f: 70 } }]; }
  state.food.log[k] = [{ id: 'fa', meal: 'b', quick: true, g: 1, name: 'Haferflocken und Skyr', per100: { kcal: 420, p: 48, c: 40, f: 7 } }, { id: 'fb', meal: 'l', g: 420, name: 'Hähnchen mit Reis', per100: { kcal: 145, p: 14, c: 17, f: 2.4 } }];
  state.habits = [{ id: 'h1', n: '2 Liter trinken' }, { id: 'h2', n: 'Kreatin' }, { id: 'h3', n: '10 Minuten dehnen' }]; for (let i = 1; i < 6; i++) state.day[addDays(k, -i)].hab = { h2: true, h1: i < 3 };
  state.day[k] = { sleep: 7.5, energy: 4, sore: 2, rhr: 50, hab: { h2: true } };
  state.run.goal = { dist: 21097.5, date: addDays(k, 126), time: 6900, name: 'Stadtlauf', up: 150, climbs: [{ a: 3, b: 6, up: 90 }, { a: 14, b: 15, up: 30 }] }; makePlan();
  state.backup.last = now - 2 * D; state.game.shownLevel = 1; markShown(); state.game.recap = now; state.game.month = '2099-01'; await save(true); return { runs: state.activities.length, gym: state.workouts.length };
}
