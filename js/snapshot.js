// Kleiner Stand für Widgets und Kurzbefehle der iOS-App. Reine Logik, keine Oberfläche.
import { SEP } from './i18n.js';
import { state } from './store.js';
import { todayKey, addDays, weekStart, fmtDayKey } from './util.js';
import { formSeries, change, slice } from './trend.js';
import { sumVals, goalFor } from './nutrition.js';
import { gymDays, sessionOn, matchPlan, wdOf, describe } from './runplan.js';
import { game, accentId } from './game.js';
import { mod } from './privacy.js';
import { SPORTS, TYPES, typeOf } from './activity.js';

const INK = { klar: '#9db8ff', sonne: '#ffbe6b', saphir: '#8aa6ff', platin: '#ffffff', gold: '#e9bd5c', kupfer: '#e79c7c', smaragd: '#5fd48d', jade: '#6fd1ac', eis: '#a9dcef', amethyst: '#b99af0', magma: '#ff9a55', rubin: '#ff7d91', rose: '#f3b3c1', prisma: '#d8ccff', neon: '#cdf53f', lagune: '#4fd6d3', aurora: '#8fd0ff' };
const INK_LIGHT = { klar: '#2f5bd8', sonne: '#1f3c96', saphir: '#2447c9', platin: '#16171a', gold: '#8a6210', kupfer: '#9a4e35', smaragd: '#19703b', jade: '#1c7356', eis: '#2b637a', amethyst: '#6a43b8', magma: '#a63c0b', rubin: '#b8273e', rose: '#8d4459', prisma: '#6a43b8', neon: '#4c6900', lagune: '#00666a', aurora: '#1f66bd' };
const acc = (I) => I[accentId()] || I.klar;
export const accentInk = () => acc(INK);
const km = (v) => `${String(Math.round(v * 10) / 10).replace('.', SEP())} km`;

export function snapshot(nextPlan = null, today = todayKey()) {
  const F = formSeries(today), S = slice(F, 60), st = Math.max(1, Math.ceil(S.length / 40)), G = game(), m = mod('run') ? matchPlan(state.run.plan, today) : {}, w = G.wk[weekStart(Date.now())] || {};
  const trained = new Set(state.workouts.filter((x) => !x.baseline).map((x) => todayKey(new Date(x.start)))), ran = new Set(state.activities.map((x) => todayKey(new Date(x.start))));
  let gymSeen = false; // Welcher Plan danach dran ist, hängt vom nächsten Training ab
  // Sieben Tage im Voraus, damit das Widget auch stimmt, wenn du die App tagelang nicht öffnest
  const days = Array.from({ length: 7 }, (_, i) => {
    const k = addDays(today, i), g = goalFor(k, today), t = sumVals(state.food.log[k] || []), ses = mod('run') ? sessionOn(k) : null, U = [];
    if (ses) { const d = describe(ses); U.push({ icon: ses.type === 'race' ? 'flag' : 'run', t: ses.n, s: [km(ses.km), d.min ? `${d.min} min` : ''].filter(Boolean).join(' · '), done: (m[ses.id] || {}).st === 'done' }); }
    // Heute zählt auch, was nicht geplant war
    if (i === 0 && mod('run')) for (const x of state.activities) if (todayKey(new Date(x.start)) === k && !(ses && (m[ses.id] || {}).st === 'done' && m[ses.id].run.id === x.id)) U.push({ icon: x.sport === 'run' ? 'run' : 'move', t: x.name || (x.sport === 'run' ? TYPES[typeOf(x)].n : SPORTS[x.sport].one), s: x.dist ? km(x.dist / 1000) : '', done: true });
    const did = i === 0 ? state.workouts.filter((x) => !x.baseline && todayKey(new Date(x.start)) === k).at(-1) : null;
    if (mod('train') && did) U.push({ icon: 'gym', t: did.name, s: `${did.items.length} Übungen`, done: true });
    else if (mod('train') && nextPlan && gymDays().includes(wdOf(k))) { U.push(gymSeen ? { icon: 'gym', t: 'Krafttraining', s: 'nach Plan', done: false } : { icon: 'gym', t: nextPlan.name, s: `${nextPlan.items.length} Übungen`, done: false }); gymSeen = true; }
    return { d: k, label: fmtDayKey(k), units: U, kcal: Math.round(g.kcal - t.kcal), kcalGoal: Math.round(g.kcal), p: Math.max(0, Math.round(g.p - t.p)), pGoal: Math.round(g.p) };
  });
  const mon = weekStart(Date.now()), wk = Array.from({ length: 7 }, (_, i) => { const k = todayKey(new Date(mon + i * 864e5 + 432e5)); return trained.has(k) || ran.has(k); });
  const c = change(F, 30);
  return { v: 1, day: today, accent: accentInk(), accentLight: acc(INK_LIGHT), bg: ({ black: '#0e0e10', navy: '#0f1935' })[state.settings.tone] || '#10141d', name: (state.settings.name || '').trim(), form: F.length > 1 ? Math.round(F.at(-1).y * 10) / 10 : null, delta: c == null ? null : Math.round(c * 10) / 10, line: S.filter((_, i) => i % st === 0 || i === S.length - 1).map((p) => Math.round(p.y * 10) / 10),
    week: { done: (w.sessions || 0) + (w.acts || 0), goal: G.goalW.all, days: wk }, streak: G.streak, level: mod('game') ? G.L : null, weight: state.bodyweight.length ? state.bodyweight.at(-1).kg : null, food: mod('food'), days };
}
