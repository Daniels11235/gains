// Laufplan: baut Wochen bis zum Wettkampf (oder einen offenen Aufbauplan), ordnet gelaufene Einheiten zu
// und passt den Rest an, wenn etwas dazwischenkam. Reine Logik, keine Oberfläche.
import { SEP } from './i18n.js';
import { state } from './store.js';
import { runs, typeOf } from './activity.js';
import { fitness, paces, paceAt, fmtPace, hrFor, distName } from './run.js';
import { todayKey, addDays, keyToDate, weekStart } from './util.js';
import { pauseOn } from './recovery.js';

const DAY = 864e5, WEEK = 7 * DAY;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const half = (v) => Math.round(v * 2) / 2;
export const wdOf = (k) => (keyToDate(k).getDay() + 6) % 7;
export const monOf = (k) => todayKey(new Date(weekStart(keyToDate(k).getTime())));

// Eckwerte je Zieldistanz: Wochenumfang in der Spitze, längster Lauf (km und Minuten), Umfang in den Wochen direkt vor dem Rennen
const SHAPE = [
  { to: 6000, peak: 26, long: 10, mins: 80, cut: [0.8] }, { to: 11000, peak: 34, long: 14, mins: 110, cut: [0.7] }, { to: 16500, peak: 38, long: 16, mins: 130, cut: [0.65, 0.85] },
  { to: 22000, peak: 44, long: 18, mins: 150, cut: [0.62, 0.85] }, { to: 1e9, peak: 62, long: 32, mins: 195, cut: [0.5, 0.68, 0.85] },
];
const shapeOf = (dist) => SHAPE.find((s) => (dist || 10000) <= s.to);

// ---------- Tempoeinheiten ----------
// work: Dauer in min oder Strecke in m, p: Tempobereich (interval, tempo, short, race)
const Q = {
  strides: { n: 'Lockerer Lauf mit Steigerungen', type: 'easy', easyMin: 35, reps: 6, work: { s: 20 }, p: 'short', rest: 1.5, why: 'Kurze, zügige Abschnitte machen den Schritt runder, ohne dich müde zu machen.' },
  fartlek: { n: 'Fahrtspiel', type: 'interval', reps: 8, work: { min: 1 }, p: 'interval', rest: 2, why: 'Gewöhnt dich spielerisch an schnelleres Laufen.' },
  hill: { n: 'Hügelläufe', type: 'interval', reps: 8, work: { min: 1 }, p: 'hill', rest: 2, why: 'Kraft für die Beine und Vorbereitung auf Anstiege im Rennen.' },
  i4x4: { n: '4 × 4 Minuten', type: 'interval', reps: 4, work: { min: 4 }, p: 'interval', rest: 3, why: 'Der Klassiker für mehr Sauerstoffaufnahme (VO2max).' },
  i6x800: { n: '6 × 800 m', type: 'interval', reps: 6, work: { m: 800 }, p: 'interval', rest: 2.5, why: 'Macht dein Zieltempo gefühlt leichter.' },
  i5x1000: { n: '5 × 1000 m', type: 'interval', reps: 5, work: { m: 1000 }, p: 'interval', rest: 3, why: 'Hält ein hohes Tempo über längere Zeit.' },
  t20: { n: 'Tempolauf 20 Minuten', type: 'tempo', reps: 1, work: { min: 20 }, p: 'tempo', rest: 0, why: 'Verschiebt die Schwelle, ab der die Beine schwer werden.' },
  t2x15: { n: 'Schwelle 2 × 15 Minuten', type: 'tempo', reps: 2, work: { min: 15 }, p: 'tempo', rest: 3, why: 'Viel Zeit an der Schwelle, aber gut verdaulich.' },
  t3x10: { n: 'Schwelle 3 × 10 Minuten', type: 'tempo', reps: 3, work: { min: 10 }, p: 'tempo', rest: 2, why: 'Einstieg ins Schwellentraining.' },
  rp3x2: { n: 'Zieltempo 3 × 2 km', type: 'tempo', reps: 3, work: { m: 2000 }, p: 'race', rest: 2, why: 'So fühlt sich dein Wettkampftempo an.' },
  rp2x4: { n: 'Zieltempo 2 × 4 km', type: 'tempo', reps: 2, work: { m: 4000 }, p: 'race', rest: 3, why: 'Längere Blöcke im Wettkampftempo.' },
};
export const quality = (k) => Q[k];
const CYCLE = {
  base: ['strides', 'fartlek', 'strides', 't3x10'], baseHill: ['strides', 'hill', 'fartlek', 'hill'],
  build: ['i4x4', 't20', 'i6x800', 't3x10'], buildHill: ['i4x4', 't20', 'hill', 'i6x800'],
  peak: ['t2x15', 'i5x1000', 'rp3x2', 'i4x4'], peakLong: ['t2x15', 'rp3x2', 'i4x4', 'rp2x4'],
};
// Kilometer einer Tempoeinheit schätzen, mit je 2 km Ein- und Auslaufen
function qKm(k, P) {
  const q = Q[k], v = 60 / (((P || {})[q.p === 'race' || q.p === 'hill' ? 'tempo' : q.p] || [390])[0] / 60); // km/h
  const w = q.work.m ? q.work.m / 1000 : (v / 60) * (q.work.min || q.work.s / 60), ez = 60 / ((((P || {}).easy || [480, 500])[1]) / 60);
  return q.easyMin ? half((ez / 60) * (q.easyMin + q.reps * (q.rest + 0.33))) : half(3.6 + q.reps * w + (q.reps - (q.reps > 1 ? 1 : 0)) * (q.rest / 60) * ez * 0.8);
}

// Zeiten für die geführte Einheit. Nur Einheiten nach Zeit, nicht nach Strecke.
export function guideSteps(key) {
  const q = Q[key]; if (!q || q.work.m || q.easyMin) return null;
  return { c: { warm: 10, hard: q.work.min || q.work.s / 60, easy: q.rest, reps: q.reps, cool: 10 }, words: q.p === 'hill' ? { hard: 'Bergauf', easy: 'Locker bergab' } : q.p === 'tempo' ? { hard: 'Tempo', zone: 'tempo' } : {} };
}

// ---------- Plan bauen ----------
// goal: { dist, date, time, up } · days: Lauftage (0 = Montag) · long: Tag des langen Laufs
export function buildPlan({ goal, days, long, today = todayKey(), fit = fitness(), base = null, longest = null, keep = [] }) {
  const D = [...new Set(days)].sort((a, b) => a - b); if (!D.length) return null;
  const L = D.includes(long) ? long : D.at(-1), n = D.length, P = paces(fit), shape = shapeOf(goal.dist);
  const now = keyToDate(today).getTime() + DAY, R = runs().filter((a) => a.start < now && now - a.start < 28 * DAY);
  const wkBase = base ?? (R.length ? R.reduce((a, r) => a + r.dist / 1000, 0) / clamp((now - R[0].start) / WEEK, 2, 4) : 0), lg = longest ?? Math.max(0, ...runs().filter((a) => now - a.start < 42 * DAY).map((a) => a.dist / 1000));
  const easyMin = P ? (P.easy[0] + P.easy[1]) / 120 : 7.5; // Minuten je km
  const race = goal.date && goal.date >= today ? goal.date : null;
  const first = monOf(today), last = race ? monOf(race) : addDays(first, 11 * 7);
  const N = Math.round((keyToDate(last) - keyToDate(first)) / WEEK) + 1;
  const factor = { 1: 0.4, 2: 0.68, 3: 0.86, 4: 1, 5: 1.14, 6: 1.26, 7: 1.32 }[n];
  const peak = Math.max(wkBase, Math.min(shape.peak * factor, (n * 75 + 60) / easyMin));
  const longMax = Math.min(shape.long, shape.mins / easyMin, peak * 0.62);
  const taper = race ? Math.min(shape.cut.length + 1, Math.max(1, N - 2)) : 0; // Rennwoche eingerechnet
  let vol = clamp(wkBase, n * 4, peak), lng = clamp(lg || vol * 0.42, 4, longMax);
  // Entlastungswochen vom Rennen aus rückwärts zählen: die Woche nach jeder Entlastung ist wieder voll
  const isRest = (i) => (race ? i >= 2 && N - 1 - i >= taper && (N - 1 - i - taper) % 4 === 2 : i % 4 === 3);
  const grow = Math.max(1, Array.from({ length: N }, (_, i) => i).filter((i) => i && !isRest(i) && N - 1 - i > taper).length);
  const stepL = clamp((longMax - lng) / grow, 0, 1.6), stepV = clamp((peak / vol) ** (1 / grow), 1, 1.12);
  const hilly = (goal.up || 0) >= (goal.dist || 10000) * 0.008;
  // Zwischentests in Entlastungswochen: abwechselnd kürzer und länger, aber nie länger als das Ziel
  const TESTS = (goal.dist || 10000) > 11000 ? [5000, 10000] : (goal.dist || 10000) > 6000 ? [3000, 5000] : [3000, 3000];
  const weeks = []; let qi = 0, ti = 0;
  for (let i = 0; i < N; i++) {
    const ws = addDays(first, i * 7), left = N - 1 - i;
    const phase = race && left < taper ? 'taper' : race ? (left < taper + Math.max(3, Math.round(N * 0.3)) ? 'peak' : i < Math.max(2, Math.round(N * 0.3)) ? 'base' : 'build') : i < 4 ? 'base' : 'build';
    const isRace = race && left === 0, rest = !isRace && phase !== 'taper' && isRest(i);
    if (i && phase !== 'taper' && !rest) { vol = Math.min(peak, vol * stepV); lng = Math.min(longMax, lng + stepL); }
    const cut = isRace ? 0.4 : phase === 'taper' ? shape.cut[left - 1] ?? 0.8 : rest ? 0.78 : 1;
    const wkKm = vol * cut, S = [];
    if (isRace) {
      S.push({ d: race, type: 'race', km: Math.round(goal.dist / 100) / 10, n: goal.name || distName(goal.dist) });
      const pre = D.map((x) => addDays(ws, x)).filter((k) => k < addDays(race, -1)).slice(-2);
      pre.forEach((d, j) => S.push(j === pre.length - 1 ? { d, type: 'easy', km: 4, n: 'Anschwitzen', q: 'strides', why: 'Kurz die Beine wecken, mehr nicht.' } : { d, type: 'easy', km: 5, n: 'Lockerer Lauf' }));
    } else {
      const rehearsal = race && goal.dist > 16500 && left === taper && N > 6;
      const lk = half(lng * (phase === 'taper' ? cut * 0.95 : rest ? 0.75 : rehearsal && goal.dist < 25000 ? 0.92 : 1));
      // Generalprobe
      const longS = { d: addDays(ws, L), type: 'long', km: lk, n: rehearsal ? 'Generalprobe' : 'Langer Lauf' };
      if (rehearsal) longS.fin = Math.round(lk * 0.3); else if (phase === 'peak' && !rest && i % 2) longS.fin = Math.round(lk * 0.25);
      S.push(longS);
      const others = D.filter((x) => x !== L);
      if (others.length) {
        // Tempo auf den Tag mit dem größten Abstand zum langen Lauf
        const gap = (x) => Math.min((x - L + 7) % 7, (L - x + 7) % 7), qd = [...others].sort((a, b) => gap(b) - gap(a) || a - b)[0];
        const test = rest && i > 1;
        // goal.fast: 'i4x4' jede Woche 4 × 4 Minuten, 'easy' nur locker, sonst Abwechslung
        if (test || (goal.fast !== 'easy' && (n >= 3 || i % 2 === 1 || goal.fast === 'i4x4'))) {
          if (test) { const td = TESTS[ti++ % 2]; S.push({ d: addDays(ws, qd), type: 'test', km: td / 1000 + 3, dist: td, n: `Testlauf ${distName(td)}`, why: 'Zeigt, wo du stehst. Danach stimmen deine Tempobereiche wieder.' }); }
          else {
            const key = phase === 'taper' ? 'rp3x2' : goal.fast === 'i4x4' ? (phase === 'peak' && goal.time && qi++ % 2 ? 'rp3x2' : 'i4x4') : (CYCLE[phase === 'peak' && goal.dist > 16500 ? 'peakLong' : phase + (hilly && phase !== 'peak' ? 'Hill' : '')])[qi++ % 4];
            S.push({ d: addDays(ws, qd), type: Q[key].type, km: qKm(key, P), n: Q[key].n, q: key });
          }
        } else S.push({ d: addDays(ws, qd), type: 'easy', km: 0, n: 'Lockerer Lauf' });
        for (const x of others.filter((o) => o !== qd)) S.push({ d: addDays(ws, x), type: 'easy', km: 0, n: 'Lockerer Lauf' });
      }
      // Den Rest auf die lockeren Läufe verteilen: mindestens zwei Fünftel, höchstens drei Viertel des langen Laufs
      const open = S.filter((s) => !s.km), used = S.reduce((a, s) => a + s.km, 0);
      for (const s of open) s.km = half(clamp((wkKm - used) / open.length, clamp(lk * 0.4, 3, 8), Math.max(3, lk * 0.75)));
    }
    S.sort((a, b) => a.d.localeCompare(b.d));
    weeks.push({ ws, phase: isRace ? 'race' : phase, rest, s: S.filter((s) => s.d >= today).map((s) => ({ id: 's' + s.d + s.type[0], ...s })) });
  }
  return { v: 1, made: today, blind: !fit, goal: { dist: goal.dist, date: race, time: goal.time || null }, days: D, long: L, weeks: [...keep, ...weeks.filter((w) => w.s.length)] };
}
export const PHASES = { base: ['Grundlage', 'Ruhige Kilometer sammeln'], build: ['Aufbau', 'Mehr Umfang, eine harte Einheit pro Woche'], peak: ['Spitze', 'Lange Läufe und Wettkampftempo'], taper: ['Ausruhen', 'Weniger Umfang, frische Beine'], race: ['Wettkampfwoche', 'Alles ist getan, jetzt nur noch locker bleiben'] };

export function makePlan(today = todayKey()) {
  const g = state.run.goal, w = state.week;
  if (!g || !(w.run || []).length) return null;
  state.run.plan = buildPlan({ goal: { ...g, up: (g.course || {}).up ?? g.up }, days: w.run, long: w.long, today });
  return state.run.plan;
}
// Vergangene Wochen bleiben stehen, ab heute wird mit deinem echten Umfang neu gerechnet
export function adjustPlan(today = todayKey()) {
  const g = state.run.goal, old = state.run.plan; if (!g || !old) return makePlan(today);
  const mon = monOf(today), keep = old.weeks.filter((w) => w.ws < mon), cur = old.weeks.find((w) => w.ws === mon);
  const neu = buildPlan({ goal: { ...g, up: (g.course || {}).up ?? g.up }, days: state.week.run || old.days, long: state.week.long ?? old.long, today });
  const past = cur ? cur.s.filter((s) => s.d < today) : [];
  if (past.length) { const w = neu.weeks.find((x) => x.ws === mon); if (w) w.s = [...past, ...w.s]; else neu.weeks.unshift({ ...cur, s: past }); }
  neu.weeks = [...keep, ...neu.weeks]; neu.made = old.made; neu.adj = today;
  state.run.plan = neu; return neu;
}

// ---------- Zuordnung: was ist erledigt? ----------
export function matchPlan(plan = state.run.plan, today = todayKey()) {
  const map = {}; if (!plan) return map;
  const R = runs().map((a) => ({ a, k: todayKey(new Date(a.start)) })), used = new Set();
  for (const w of plan.weeks) {
    const end = addDays(w.ws, 6), mine = R.filter((r) => r.k >= w.ws && r.k <= end);
    const pair = (test) => { for (const s of w.s) { if (map[s.id] && map[s.id].run) continue; const r = mine.filter((x) => !used.has(x.a.id) && test(s, x)).sort((x, y) => Math.abs(x.a.dist / 1000 - s.km) - Math.abs(y.a.dist / 1000 - s.km))[0]; if (r) { used.add(r.a.id); map[s.id] = { st: 'done', run: r.a }; } } };
    pair((s, x) => x.k === s.d);
    pair((s, x) => typeOf(x.a) === s.type && s.type !== 'easy');
    pair((s, x) => x.a.dist / 1000 >= s.km * 0.7 && x.a.dist / 1000 <= s.km * 1.6);
    for (const s of w.s) if (!map[s.id]) map[s.id] = { st: s.d === today ? 'today' : s.d > today ? 'open' : pauseOn(s.d) ? 'pause' : 'missed' };
  }
  return map;
}
export const weekOf = (k = todayKey(), plan = state.run.plan) => (plan ? plan.weeks.find((w) => w.ws === monOf(k)) || null : null);
export function sessionOn(k = todayKey(), plan = state.run.plan) { const w = weekOf(k, plan); return w ? w.s.find((s) => s.d === k) || null : null; }
export function nextSession(today = todayKey(), plan = state.run.plan, m = matchPlan(plan, today)) {
  if (!plan) return null;
  for (const w of plan.weeks) for (const s of w.s) if (s.d >= today && m[s.id].st !== 'done') return s;
  return null;
}
// Einheit auf einen anderen Tag derselben Woche schieben. Liegt dort schon eine, tauschen beide.
export function moveSession(id, day, plan = state.run.plan) {
  const w = plan.weeks.find((x) => x.s.some((s) => s.id === id)); if (!w || monOf(day) !== w.ws) return false;
  const s = w.s.find((x) => x.id === id), o = w.s.find((x) => x.d === day && x !== s);
  if (o) o.d = s.d; s.d = day; w.s.sort((a, b) => a.d.localeCompare(b.d)); return true;
}
// Lohnt es sich, neu zu rechnen? Zu viel verpasst oder deutlich mehr gelaufen als geplant
export function planHint(today = todayKey(), plan = state.run.plan) {
  if (!plan) return null;
  const m = matchPlan(plan, today), from = addDays(today, -14), past = plan.weeks.flatMap((w) => w.s).filter((s) => s.d < today && s.d >= from && s.d > (plan.adj || '')), miss = past.filter((s) => m[s.id].st === 'missed' || m[s.id].st === 'pause');
  if (past.length >= 3 && miss.length >= Math.ceil(past.length / 2)) return { t: `${miss.length} von ${past.length} Läufen ausgefallen`, s: 'Kein Problem, das passiert. Soll ich den Rest an deinen echten Stand anpassen? Nachholen brauchst du nichts.' };
  return null;
}

// ---------- Beschreibung einer Einheit ----------
const rng = (p) => (p ? `${fmtPace(p[0])} bis ${fmtPace(p[1])} min/km` : null);
export function describe(s, fit = fitness()) {
  const P = paces(fit), g = state.run.goal || {}, racePace = g.time && g.dist ? g.time / (g.dist / 1000) : fit ? paceAt(fit.vdot, 0.84) : null;
  const hr = (k) => { const h = hrFor(k); return h ? `Puls ${h[0]} bis ${h[1]}` : ''; }, ez = P ? rng(P.easy) : 'so, dass du dich unterhalten kannst';
  const out = { steps: [], min: null, pace: null, hr: null, why: s.why || null };
  if (s.type === 'race') { out.pace = racePace ? `${fmtPace(racePace)} min/km` : null; out.steps = ['Starte die ersten 2 km bewusst etwas langsamer als dein Zieltempo.', 'In der Mitte ruhig und gleichmäßig bleiben.', 'Ab dem letzten Viertel darfst du alles geben.']; return out; }
  if (s.type === 'test') { out.steps = ['10 bis 15 Minuten locker einlaufen', `${distName(s.dist)} so schnell, wie du gleichmäßig durchhältst`, '10 Minuten locker auslaufen']; out.why = s.why; out.min = P ? Math.round((s.km - s.dist / 1000) * P.easy[1] / 60 + (s.dist / 1000) * P.tempo[0] / 60) : null; return out; }
  if (s.q) {
    const q = Q[s.q], w = q.work.m ? `${q.work.m >= 2000 ? q.work.m / 1000 + ' km' : q.work.m + ' m'}` : q.work.s ? `${q.work.s} Sekunden` : `${q.work.min} ${q.work.min === 1 ? 'Minute' : 'Minuten'}`;
    const p = q.p === 'race' ? (racePace ? `im Zieltempo, etwa ${fmtPace(racePace)} min/km` : 'im Wettkampftempo') : q.p === 'hill' ? 'bergauf, kräftig, aber kein Sprint' : q.p === 'short' ? 'flott, aber locker' : P ? `mit ${rng(P[q.p])}` : q.p === 'tempo' ? 'zügig, nur noch kurze Sätze möglich' : 'schnell, aber gleichmäßig';
    out.steps = q.easyMin ? [`${Math.round(s.km)} km locker laufen`, `Zum Ende ${q.reps} × ${w} ${p}, dazwischen ${q.rest === 1.5 ? '90 Sekunden' : q.rest + ' Minuten'} traben`]
      : ['10 bis 15 Minuten locker einlaufen', `${q.reps > 1 ? `${q.reps} × ` : ''}${w} ${p}${q.reps > 1 ? `, dazwischen ${String(q.rest).replace('.', SEP())} Minuten ${q.p === 'hill' ? 'locker bergab' : 'traben'}` : ''}`, '10 Minuten locker auslaufen'];
    out.pace = P && P[q.p] && !q.easyMin ? rng(P[q.p]) : q.p === 'race' && racePace ? `${fmtPace(racePace)} min/km` : q.p === 'hill' || (!P && !q.easyMin) ? null : ez; out.hr = hr(q.easyMin ? 'easy' : q.p === 'hill' ? 'interval' : q.p === 'race' ? 'tempo' : q.p); out.why = s.why || q.why;
  } else {
    const long = s.type === 'long';
    out.steps = long ? [`${String(s.km).replace('.', SEP())} km ruhig, das Tempo ist zweitrangig`, ...(s.fin ? [`Die letzten ${s.fin} km im Zieltempo${racePace ? `, etwa ${fmtPace(racePace)} min/km` : ''}`] : [])] : [`${String(s.km).replace('.', SEP())} km locker, du kannst dich dabei unterhalten`];
    out.pace = P ? rng(long ? P.long : P.easy) : null; out.hr = hr(long ? 'long' : 'easy');
    out.why = s.why || (long ? (s.fin ? 'Testet Ausdauer, Tempo und Verpflegung unter echten Bedingungen.' : 'Die wichtigste Einheit der Woche: baut die Ausdauer für die Distanz auf.') : 'Baut Grundlage auf und lässt dich erholen. Langsam ist hier richtig.');
  }
  if (P) out.min = Math.round((s.km * (s.type === 'easy' || s.type === 'long' ? (P.easy[0] + P.easy[1]) / 2 : (P.easy[0] + P.tempo[1]) / 2)) / 60 / 5) * 5;
  // Verpflegung bei langen Einheiten
  if ((out.min || 0) >= 80) out.fuel = 'Über 80 Minuten: 30 bis 60 g Kohlenhydrate pro Stunde mitnehmen (Gel, Riegel oder Banane) und trinken. So übst du das auch fürs Rennen.';
  return out;
}

// ---------- Wochenplan aus Kraft und Laufen ----------
// Ohne eigene Wahl werden Krafttage gleichmäßig verteilt, möglichst nicht auf Lauftage
export function gymDays() {
  if ((state.week.gym || []).length) return state.week.gym;
  const n = Math.min(6, state.profile.days || 0), run = state.week.run || []; if (!n) return [];
  const pref = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] }[n] || [0];
  const free = pref.filter((d) => !run.includes(d)), more = [0, 1, 2, 3, 4, 5, 6].filter((d) => !run.includes(d) && !free.includes(d));
  return [...free, ...more, ...pref.filter((d) => run.includes(d))].slice(0, n).sort((a, b) => a - b);
}

// ---------- Kalender-Datei ----------
export function planICS(plan = state.run.plan, today = todayKey(), app = 'Zenit') {
  const c = (s) => String(s).replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'), z = (k) => k.replace(/-/g, '');
  const ev = plan.weeks.flatMap((w) => w.s).filter((s) => s.d >= today).map((s) => { const d = describe(s); return ['BEGIN:VEVENT', `UID:${s.id}-${plan.made}@${app.toLowerCase()}`, `DTSTAMP:${z(today)}T000000Z`, `DTSTART;VALUE=DATE:${z(s.d)}`, `DTEND;VALUE=DATE:${z(addDays(s.d, 1))}`, `SUMMARY:${c(`${s.n}, ${String(s.km).replace('.', SEP())} km`)}`, `DESCRIPTION:${c([...d.steps, d.pace ? `Tempo: ${d.pace}` : '', d.hr || ''].filter(Boolean).join('\n'))}`, 'END:VEVENT'].join('\r\n'); });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${app}//Laufplan//DE`, 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}
