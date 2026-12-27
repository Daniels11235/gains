// Spielmechanik: XP, Level, Muskel-Ränge, Rhythmus-Serie, Wochen-Quests, Ghost-Duell, Erfolge, Freischaltungen.
// Idee: Andere Apps belohnen, dass du da warst. Zenit belohnt, dass du stärker wirst – genau da, wo du schwach bist.
// Alles wird aus dem Verlauf berechnet (rückwirkend), gespeichert wird nur, was schon gefeiert wurde.
import { LOC } from './i18n.js';
import { state, save, currentBW } from './store.js';
import { getEx, e1rm, setLoad, bwFactor, exCfg, perHand, nameKey, MUSCLES, GROUPS, sessionsFor } from './data.js';
import { muscleStrength, STRENGTH_MUSCLES } from './strength.js';
import { weekStart, todayKey } from './util.js';
import { mod } from './privacy.js';
import { sumVals, goalFor } from './nutrition.js';
import { typeOf, DISTS } from './activity.js';
import { pausedWeek, checked } from './recovery.js';
import { weekOf } from './runplan.js';

const DAY = 864e5, WEEK = 7 * DAY;

// ---------- Ränge ----------
export const TIERS = [
  { id: 'eisen', n: 'Eisen', min: 0 },
  { id: 'bronze', n: 'Bronze', min: 35 },
  { id: 'silber', n: 'Silber', min: 55 },
  { id: 'gold', n: 'Gold', min: 75 },
  { id: 'platin', n: 'Platin', min: 95 },
  { id: 'obsidian', n: 'Obsidian', min: 120 },
];
const ROMAN = ['III', 'II', 'I'];
// Kraft-Index (100 = solides Fortgeschrittenen-Niveau) → Rang mit Unterstufe
export function rankOf(idx) {
  let t = 0;
  for (let i = TIERS.length - 1; i >= 0; i--) if (idx >= TIERS[i].min) { t = i; break; }
  const tier = TIERS[t];
  if (t === TIERS.length - 1) return { t, tier, sub: 0, step: t * 3, label: tier.n, frac: 1, nextAt: null };
  const lo = tier.min, hi = TIERS[t + 1].min, w = (hi - lo) / 3;
  const sub = Math.min(2, Math.floor((idx - lo) / w));
  const subLo = lo + sub * w;
  return { t, tier, sub, step: t * 3 + sub, label: `${tier.n} ${ROMAN[sub]}`, frac: Math.max(0, Math.min(1, (idx - subLo) / w)), nextAt: subLo + w, tierNext: hi };
}
export const stepLabel = (step) => {
  const t = Math.min(TIERS.length - 1, Math.floor(step / 3));
  return t === TIERS.length - 1 ? TIERS[t].n : `${TIERS[t].n} ${ROMAN[step % 3]}`;
};

// Was muss ich heben, um den nächsten Rang zu holen? Gerechnet an der Übung, die du am häufigsten machst.
export function nextTarget(m, ms) {
  const mm = ms.muscles[m];
  if (!mm) return null;
  const r = rankOf(mm.score);
  if (r.t === TIERS.length - 1) return null;
  const since = Date.now() - 90 * DAY;
  const pick = [...mm.list].sort((a, b) => sessionsFor(b.id).filter((s) => s.date >= since).length - sessionsFor(a.id).filter((s) => s.date >= since).length || b.idx - a.idx)[0];
  if (!pick) return null;
  const goal = r.tierNext;
  const needIdx = pick.idx + (goal - mm.score) * mm.list.length;
  const needE1 = (needIdx / 100) * pick.std;
  const e = getEx(pick.id), cfg = exCfg(pick.id);
  const reps = Math.round((cfg.rmin + cfg.rmax) / 2);
  const bw = currentBW() || 0;
  const load = needE1 / (1 + Math.min(reps, 15) / 30);
  let w = load - (bwFactor(e) || 0) * bw;
  const inc = cfg.inc || 2.5;
  w = Math.max(0, Math.ceil(w / inc) * inc);
  return { tier: TIERS[r.t + 1], exId: pick.id, name: e.n, w, reps, perHand: perHand(e), bwEx: !!bwFactor(e) };
}

export function muscleRanks(ms = muscleStrength()) {
  const out = {};
  for (const m of STRENGTH_MUSCLES) if (ms.muscles[m]) out[m] = { ...rankOf(ms.muscles[m].score), score: ms.muscles[m].score };
  return out;
}

// ---------- Level ----------
export const needFor = (L) => 400 + 150 * (L - 1);            // XP von Level L nach L+1
export const xpAt = (L) => 400 * (L - 1) + 75 * (L - 1) * (L - 2); // Gesamt-XP für Level L
export function levelOf(xp) {
  let L = 1;
  while (xp >= xpAt(L + 1)) L++;
  const into = xp - xpAt(L), need = needFor(L);
  return { L, into, need, frac: into / need };
}
const TITLES = [[1, 'Neuling'], [3, 'Stammgast'], [5, 'Eisenbeißer'], [8, 'Hantelheld'], [12, 'Kraftpaket'], [16, 'Maschine'], [20, 'Koloss'], [25, 'Titan'], [30, 'Legende'], [40, 'Mythos'], [50, 'Unsterblich']];
export const titleFor = (L) => TITLES.filter(([l]) => L >= l).at(-1)[1];
export const TITLE_LIST = TITLES;

// ---------- Freischaltungen ----------
export const ACCENTS = [
  { id: 'klar', n: 'Klar', lvl: 1, sw: 'linear-gradient(135deg,#ffffff 50%,#9db8ff 50%)' },
  { id: 'sonne', n: 'Sonne', lvl: 1, sw: '#ffb454' },
  { id: 'saphir', n: 'Saphir', lvl: 1, sw: '#2a50d8' },
  { id: 'platin', n: 'Schwarz-Weiß', lvl: 1, sw: 'linear-gradient(135deg,#ffffff 50%,#1c1c1f 50%)' },
  { id: 'gold', n: 'Gold', lvl: 3, sw: '#e2b44c' },
  { id: 'kupfer', n: 'Kupfer', lvl: 6, sw: '#d88a6a' },
  { id: 'smaragd', n: 'Smaragd', lvl: 8, sw: '#3fbe74' },
  { id: 'jade', n: 'Jade', lvl: 10, sw: '#5fc29d' },
  { id: 'eis', n: 'Eis', lvl: 12, sw: '#9fd3e6' },
  { id: 'amethyst', n: 'Amethyst', lvl: 15, sw: '#a37de6' },
  { id: 'magma', n: 'Magma', lvl: 18, sw: '#ec7a35' },
  { id: 'rubin', n: 'Rubin', lvl: 20, sw: '#d23a50' },
  { id: 'rose', n: 'Roségold', lvl: 23, sw: '#e6a5b4' },
  { id: 'prisma', n: 'Prisma', lvl: 25, sw: 'linear-gradient(135deg,#ffd6e8,#d6f0ff 33%,#e8ffd6 66%,#fff0c9)' },
  { id: 'neon', n: 'Neon', lvl: 28, sw: '#c4ec2e' },
  { id: 'lagune', n: 'Lagune', lvl: 34, sw: '#30b5b5' },
  { id: 'aurora', n: 'Aurora', lvl: 40, sw: 'linear-gradient(135deg,#4ff0b0,#4fa8ff 45%,#b06bff)' },
];
export const SECRET_LVL = 30;

// ---------- XP-Regeln ----------
export const XP = { workout: 100, set: 5, setCap: 40, pr: 50, ghost: 10, protein: 40, kcal: 30, comboMul: 0.5, quest: 150, questAll: 200, perfectWeek: 150, rankStep: 60, achievement: 100, act: 60, km: 8, kmCap: 200, runPr: 50, ach: [50, 100, 200] };

// Tageswerte, gemessen am Ziel, das an diesem Tag galt
export function dayFood(key) {
  const list = state.food.log[key] || [];
  const t = sumVals(list), g = goalFor(key);
  return { kcal: t.kcal, p: t.p, n: list.length, pHit: list.length > 0 && t.p >= g.p * 0.95, kHit: list.length > 0 && t.kcal >= g.kcal * 0.9 && t.kcal <= g.kcal * 1.1, pGoal: g.p };
}
export const weeklyTarget = () => Math.max(2, Math.min(6, state.profile.days || 3));
// Wochenziel über alles: Krafttage plus Lauftage, je nachdem, was du nutzt
export function weekGoal() {
  const gym = mod('train') ? weeklyTarget() : 0, run = mod('run') ? (state.week.run || []).length : 0;
  return { gym, run, all: gym + run || 2 };
}
// XP für Ausdauer: Grundwert plus Kilometer, andere Sportarten nach Zeit
const actXP = (a) => (a.sport === 'run' ? XP.act + Math.min(XP.kmCap, Math.round(((a.dist || 0) / 1000) * XP.km)) : Math.min(120, 20 + Math.round((a.dur || 0) / 60)));

// Satz schlägt Ghost (gleicher Satz im letzten Training dieser Übung)?
export function beatsGhost(e, s, ghost, bw) {
  if (!ghost || !ghost.r || s.warm || !s.r) return false;
  return e1rm(setLoad(e, s.w, bw), s.r) > e1rm(setLoad(e, ghost.w, bw), ghost.r) + 0.01;
}

// ---------- Kern: alles aus dem Verlauf berechnen ----------
function compute() {
  const g = state.game || {};
  const W = [...state.workouts].sort((a, b) => a.start - b.start);
  const best = {}, last = {};
  const byW = {};             // Aufschlüsselung je Training
  const day = {};             // Tageswerte
  const wk = {};              // Wochenwerte
  const tot = { workouts: 0, sets: 0, prs: 0, ghosts: 0, tons: 0, proteinDays: 0, kcalDays: 0, logDays: 0, comboDays: 0, quests: 0, weighs: 0, early: 0, late: 0, comeback: 0, runs: 0, km: 0, up: 0, long: 0, runPrs: 0, duo: 0, checks: 0, habits: 0 };
  const byA = {}, bestRun = {}; // Ausdauer: Aufschlüsselung je Einheit und Bestzeiten bis dahin
  const own = {}, reps = {}, kinds = new Set(); // ohne Startwerte: nur, was du wirklich trainiert hast
  let lastStart = 0;
  const wkOf = (ts) => (wk[weekStart(ts)] ||= { ws: weekStart(ts), sessions: 0, sets: {}, ghosts: 0, prs: 0, protein: 0, kcal: 0, logged: 0, weigh: 0, heavy: 0, all: 0, groups: {}, xp: 0, runs: 0, acts: 0, km: 0, long: 0, checks: 0 });

  for (const w of W) {
    const base = !!w.baseline;
    let sets = 0, prs = [], ghosts = 0, ghostTot = 0, vol = 0, heavy = 0;
    const musc = {};
    for (const it of w.items) {
      const e = getEx(it.exId), k = nameKey(it.exId);
      const work = it.sets.filter((s) => !s.warm && s.r);
      if (!work.length) continue;
      const ph = perHand(e) ? 2 : 1;
      let top = 0;
      const prev = last[k];
      const prevWork = prev ? prev.filter((x) => !x.warm) : [];
      it.sets.forEach((s, j) => {
        if (s.warm || !s.r) return;
        top = Math.max(top, e1rm(setLoad(e, s.w, w.bw), s.r));
        vol += s.r * (s.w || 0) * ph;
        if (!base && s.w > 0 && s.r <= 6 && e.m !== 'i') heavy++;
        if (!base) reps[it.exId] = Math.max(reps[it.exId] || 0, s.r);
        if (!base && prev) {
          const pv = prev[j] && !prev[j].warm ? prev[j] : prevWork.at(-1);
          if (pv) { ghostTot++; if (beatsGhost(e, s, pv, w.bw)) ghosts++; }
        }
      });
      if (!base) {
        sets += work.length; kinds.add(k);
        own[k] = Math.max(own[k] || 0, top);
        for (const m of e.p) musc[m] = (musc[m] || 0) + work.length;
        if (best[k] && top > best[k] + 0.01) prs.push({ exId: it.exId, name: e.n, e1rm: top, prev: best[k] });
      }
      best[k] = Math.max(best[k] || 0, top);
      last[k] = it.sets;
    }
    if (base) continue;
    const parts = { workout: XP.workout, sets: Math.min(sets, XP.setCap) * XP.set, prs: prs.length * XP.pr, ghosts: ghosts * XP.ghost };
    const xp = parts.workout + parts.sets + parts.prs + parts.ghosts;
    byW[w.id] = { ...parts, xp, nSets: sets, prs, ghosts, ghostTot, vol, musc, day: todayKey(new Date(w.start)) };
    const d = (day[byW[w.id].day] ||= { train: 0, xp: 0 });
    d.train++; d.xp += xp;
    const wkk = wkOf(w.start);
    wkk.xp += xp;
    wkk.sessions++; wkk.ghosts += ghosts; wkk.prs += prs.length; wkk.heavy += heavy; wkk.all += sets;
    for (const m of Object.keys(musc)) { const gr = GROUPS.find((x) => x[2].includes(m)); if (gr) wkk.groups[gr[0]] = 1; }
    const hr = new Date(w.start).getHours();
    if (hr >= 4 && hr < 8) tot.early++; else if (hr >= 21 || hr < 4) tot.late++;
    if (lastStart && w.start - lastStart >= 14 * DAY) tot.comeback = 1;
    lastStart = w.start;
    for (const [m, n] of Object.entries(musc)) wkk.sets[m] = (wkk.sets[m] || 0) + n;
    tot.workouts++; tot.sets += sets; tot.prs += prs.length; tot.ghosts += ghosts; tot.tons += vol / 1000;
  }

  // Laufen und andere Ausdauer-Einheiten
  if (mod('run')) for (const a of state.activities) {
    const isRun = a.sport === 'run', prs = [], key = todayKey(new Date(a.start));
    if (isRun) for (const [d] of DISTS) {
      const s = (a.best || {})[d]; if (!s) continue;
      if (bestRun[d] && s < bestRun[d]) prs.push({ d, sec: s, prev: bestRun[d] });
      bestRun[d] = Math.min(bestRun[d] || Infinity, s);
    }
    const xp = actXP(a) + (prs.length ? XP.runPr : 0); // mehrere Strecken in einem Lauf zählen als ein Rekord
    byA[a.id] = { xp, prs };
    const d = (day[key] ||= { train: 0, xp: 0 }), w = wkOf(a.start);
    if (isRun && d.train && !d.run) tot.duo++;
    d.xp += xp; w.xp += xp;
    if (isRun || (a.dur || 0) >= 1200) { d.train++; w.acts++; }
    if (isRun) {
      const km = (a.dist || 0) / 1000;
      d.run = true; w.runs++; w.km += km; w.long = Math.max(w.long, km);
      tot.runs++; tot.km += km; tot.up += a.up || 0; tot.long = Math.max(tot.long, km); if (prs.length) tot.runPrs++;
    }
  }
  if (mod('day')) for (const [k, d] of Object.entries(state.day)) {
    tot.habits += Object.keys(d.hab || {}).length;
    if (!checked(d)) continue;
    const [y, mo, dd] = k.split('-').map(Number);
    tot.checks++; wkOf(new Date(y, mo - 1, dd).getTime()).checks++;
  }

  // Ernährung + Combo
  let xpFood = 0, xpCombo = 0;
  for (const key of Object.keys(state.food.log)) {
    const f = dayFood(key);
    if (!f.n) continue;
    const d = (day[key] ||= { train: 0, xp: 0 });
    d.food = f;
    const [y, mo, dd] = key.split('-').map(Number);
    const wkk = wkOf(new Date(y, mo - 1, dd).getTime());
    wkk.logged++; tot.logDays++;
    if (f.pHit) { xpFood += XP.protein; wkk.protein++; tot.proteinDays++; wkk.xp += XP.protein; }
    if (f.kHit) { xpFood += XP.kcal; wkk.xp += XP.kcal; wkk.kcal++; tot.kcalDays++; }
    if (f.pHit && d.train) { d.combo = Math.round(d.xp * XP.comboMul); xpCombo += d.combo; tot.comboDays++; wkk.xp += d.combo; }
  }

  for (const b of state.bodyweight) { const [y, mo, dd] = b.d.split('-').map(Number); wkOf(new Date(y, mo - 1, dd).getTime()).weigh++; tot.weighs++; }

  // Rhythmus: Wochen am Stück mit Wochenziel, Schutzschild für verpasste Wochen
  // Wer nur sein Krafttrainings-Ziel schafft, behält die Serie: Laufen kommt dazu, macht es aber nie strenger
  const goalW = weekGoal(), target = goalW.all;
  const nowWs = weekStart(Date.now());
  const realW = W.filter((w) => !w.baseline);
  let streak = 0, shields = 0, run = 0, bestStreak = 0, perfectWeeks = 0;
  const weeks = [];
  const starts = [realW[0]?.start, mod('run') ? state.activities[0]?.start : null].filter(Boolean);
  if (starts.length) {
    for (let ws = weekStart(Math.min(...starts)); ws <= nowWs; ws = weekStart(ws + WEEK + 3 * 36e5)) {
      const w = wk[ws] || {}, n = (w.sessions || 0) + (w.acts || 0);
      const cur = ws === nowWs;
      const perfect = n >= target || (goalW.gym > 0 && (w.sessions || 0) >= goalW.gym) || (!goalW.gym && goalW.run > 0 && (w.runs || 0) >= goalW.run);
      let st = 'miss';
      if (perfect) { streak++; run++; perfectWeeks++; st = 'perfect'; if (run % 4 === 0) shields = Math.min(2, shields + 1); }
      else if (cur) st = 'open';
      else if (pausedWeek(ws)) st = 'pause'; // krank, verletzt oder Urlaub: die Serie wartet
      else if (shields > 0) { shields--; st = 'shield'; }
      else { streak = 0; run = 0; }
      bestStreak = Math.max(bestStreak, streak);
      weeks.push({ ws, n, st });
    }
  }
  const xpWeeks = perfectWeeks * XP.perfectWeek;

  // Wochen-Quests (gespeicherte Wochen)
  let xpQuests = 0;
  for (const [ws, qs] of Object.entries(g.quests || {})) {
    const res = qs.map((q) => questProgress(q, wk[+ws] || {}));
    const done = res.filter((r) => r.done).length;
    const qx = done * XP.quest + (done === qs.length && qs.length ? XP.questAll : 0);
    xpQuests += qx; if (wk[+ws]) wk[+ws].xp += qx;
    tot.quests += done;
  }

  // Ränge: höchster je erreichter Schritt zählt (sinkt nie)
  const ms = muscleStrength();
  const ranks = muscleRanks(ms);
  const bestSteps = { ...(g.best || {}) };
  for (const [m, r] of Object.entries(ranks)) bestSteps[m] = Math.max(bestSteps[m] || 0, r.step);
  const xpRanks = Object.values(bestSteps).reduce((a, b) => a + b, 0) * XP.rankStep;

  // Erfolge
  const rk = Object.values(ranks);
  const big = ['chest', 'shoulders', 'lats', 'midback', 'quads', 'hamstrings', 'biceps', 'triceps'];
  const minBig = big.every((m) => ranks[m]) ? Math.min(...big.map((m) => ranks[m].t)) : -1;
  const bw = currentBW();
  // Geschätztes Maximum im Verhältnis zum Körpergewicht, in Prozent
  const rel = (...ids) => (bw ? Math.round((Math.max(0, ...ids.map((id) => own[nameKey(id)] || 0)) / bw) * 100) : 0);
  const cnt = (min) => big.filter((m) => ranks[m] && ranks[m].t >= min).length;
  // Erfolge in drei Stufen: Bronze, Silber, Gold
  const fam = [
    { id: 'train', n: 'Gewohnheit', d: (x) => `${x} Trainings`, v: tot.workouts, lv: [10, 50, 150] },
    { id: 'streak', n: 'Eiserner Rhythmus', d: (x) => `${x} Wochen am Stück dein Wochenziel`, v: bestStreak, lv: [4, 12, 26] },
    { id: 'prs', n: 'Rekordjäger', d: (x) => `${x} neue Rekorde`, v: tot.prs, lv: [10, 50, 150] },
    { id: 'ghost', n: 'Ghostbuster', d: (x) => `${x} Sätze stärker als letztes Mal`, v: tot.ghosts, lv: [50, 250, 1000] },
    { id: 'tons', n: 'Schwertransport', d: (x) => `${x} Tonnen insgesamt bewegt`, v: Math.floor(tot.tons), lv: [50, 250, 1000] },
    { id: 'sets', n: 'Arbeitstier', d: (x) => `${x} Arbeitssätze`, v: tot.sets, lv: [250, 1000, 5000] },
    { id: 'kinds', n: 'Entdecker', d: (x) => `${x} verschiedene Übungen`, v: kinds.size, lv: [15, 40, 80] },
    { id: 'quest', n: 'Questmeister', d: (x) => `${x} Wochen-Quests geschafft`, v: tot.quests, lv: [5, 25, 100] },
    { id: 'weigh', n: 'Auf der Waage', d: (x) => `${x} Mal gewogen`, v: tot.weighs, lv: [10, 50, 150] },
    ...(mod('food') ? [
      { id: 'protein', n: 'Proteinmaschine', d: (x) => `${x} Tage Protein-Ziel`, v: tot.proteinDays, lv: [10, 50, 150] },
      { id: 'kcal', n: 'Punktlandung', d: (x) => `${x} Tage im Kalorienziel`, v: tot.kcalDays, lv: [10, 50, 150] },
      { id: 'combo', n: 'Combo-König', d: (x) => `${x} Tage Training plus Protein-Ziel`, v: tot.comboDays, lv: [5, 25, 75] },
      { id: 'log', n: 'Buchhalter', d: (x) => `${x} Tage Essen eingetragen`, v: tot.logDays, lv: [14, 60, 180] },
    ] : []),
    ...(mod('run') ? [
      { id: 'km', n: 'Kilometerfresser', d: (x) => `${x} km gelaufen`, v: Math.floor(tot.km), lv: [50, 250, 1000] },
      { id: 'runs', n: 'Läuferherz', d: (x) => `${x} Läufe`, v: tot.runs, lv: [10, 50, 200] },
      { id: 'long', n: 'Langer Atem', d: (x) => `${x} km am Stück`, v: Math.floor(tot.long + 0.05), lv: [10, 15, 21] },
      { id: 'climb', n: 'Gipfelstürmer', d: (x) => `${x} Höhenmeter gelaufen`, v: Math.round(tot.up), lv: [1000, 5000, 20000] },
      { id: 'runpr', n: 'Schneller werden', d: (x) => `${x} Läufe mit neuer Bestzeit`, v: tot.runPrs, lv: [5, 20, 60] },
    ] : []),
    ...(mod('day') ? [
      { id: 'check', n: 'Selbstkenner', d: (x) => `${x} Tages-Checks`, v: tot.checks, lv: [10, 50, 150] },
      { id: 'habit', n: 'Routine', d: (x) => `${x} Gewohnheiten abgehakt`, v: tot.habits, lv: [25, 200, 1000] },
    ] : []),
  ].flatMap((f) => f.lv.map((of, i) => ({ id: `${f.id}-${i}`, fam: f.id, tier: i, n: f.n, d: f.d(of.toLocaleString(LOC())), v: f.v, of, xp: XP.ach[i] })));
  // Einzelne Erfolge
  const single = [
    { id: 'first', n: 'Erster Schritt', d: 'Dein erstes Training', v: tot.workouts, of: 1 },
    { id: 'bench', n: 'Eigengewicht', d: 'Bankdrücken: Maximum so schwer wie du', v: rel('Barbell_Bench_Press_-_Medium_Grip', 'Wide-Grip_Barbell_Bench_Press'), of: 100, u: '%' },
    { id: 'squat', n: 'Tiefgang', d: 'Kniebeuge: Maximum 1,5-faches Körpergewicht', v: rel('Barbell_Squat', 'Barbell_Full_Squat'), of: 150, u: '%' },
    { id: 'dead', n: 'Schwerkraft', d: 'Kreuzheben: Maximum doppeltes Körpergewicht', v: rel('Barbell_Deadlift', 'Sumo_Deadlift'), of: 200, u: '%' },
    { id: 'pull10', n: 'Zehn am Stück', d: '10 Klimmzüge in einem Satz', v: Math.max(reps.Pullups || 0, reps['Chin-Up'] || 0), of: 10 },
    { id: 'push30', n: 'Dreißig runter', d: '30 Liegestütze in einem Satz', v: reps.Pushups || 0, of: 30 },
    { id: 'early', n: 'Frühschicht', d: '10 Trainings vor 8 Uhr', v: tot.early, of: 10 },
    { id: 'late', n: 'Nachtschicht', d: '10 Trainings nach 21 Uhr', v: tot.late, of: 10 },
    { id: 'comeback', n: 'Comeback', d: 'Nach zwei Wochen Pause wieder da', v: tot.comeback, of: 1 },
    { id: 'silver', n: 'Allrounder', d: 'Alle großen Muskeln mindestens Silber', v: cnt(2), of: big.length },
    { id: 'gold', n: 'Goldstandard', d: 'Alle großen Muskeln mindestens Gold', v: cnt(3), of: big.length },
    { id: 'obsidian', n: 'Obsidian', d: 'Ein Muskel auf Obsidian', v: rk.some((r) => r.t === 5) ? 1 : 0, of: 1 },
    ...(mod('run') ? [
      { id: 'run1', n: 'Laufschuhe an', d: 'Dein erster Lauf', v: tot.runs, of: 1 },
      { id: 'r5', n: 'Unter dreißig', d: '5 km unter 30 Minuten', v: (bestRun[5000] || 1e9) < 1800 ? 1 : 0, of: 1 },
      { id: 'r10', n: 'Unter einer Stunde', d: '10 km unter 60 Minuten', v: (bestRun[10000] || 1e9) < 3600 ? 1 : 0, of: 1 },
      { id: 'hm', n: 'Halbmarathoni', d: '21,1 km an einem Stück', v: tot.long >= 21.05 ? 1 : 0, of: 1 },
      { id: 'hm2', n: 'Sub 2', d: 'Halbmarathon unter 2 Stunden', v: (bestRun[21097.5] || 1e9) < 7200 ? 1 : 0, of: 1 },
      { id: 'race', n: 'Startnummer', d: 'Ein Wettkampf gefinisht', v: state.activities.filter((a) => a.sport === 'run' && typeOf(a) === 'race').length, of: 1 },
      { id: 'duo', n: 'Doppelschicht', d: 'Kraft und Laufen an einem Tag', v: tot.duo, of: 1 },
    ] : []),
  ].map((x) => ({ ...x, tier: null, xp: XP.achievement }));
  const ach = [...fam, ...single].map((x) => ({ ...x, done: x.v >= x.of }));
  const xpAch = ach.filter((x) => x.done).reduce((x, y) => x + y.xp, 0);

  const xpTrain = Object.values(byW).reduce((a, b) => a + b.xp, 0), xpRun = Object.values(byA).reduce((a, b) => a + b.xp, 0);
  const xp = xpTrain + xpRun + xpFood + xpCombo + xpWeeks + xpQuests + xpRanks + xpAch;
  const lvl = levelOf(xp);
  return {
    xp, ...lvl, title: titleFor(lvl.L), parts: { xpTrain, xpRun, xpFood, xpCombo, xpWeeks, xpQuests, xpRanks, xpAch },
    byW, byA, goalW, day, wk, weeks, streak, shields, bestStreak, target, ranks, bestSteps, ms, ach, tot, minBig,
  };
}

let memo = null;
export function game() {
  if (memo) return memo;
  memo = compute();
  setTimeout(() => { memo = null; }, 0);
  return memo;
}
export const fresh = () => { memo = null; return game(); };

// Vorschau: so stünde alles da, wenn dieses Training gespeichert wäre
export function preview(w) {
  const before = fresh();
  state.workouts.push(w);
  let after;
  try { memo = null; after = compute(); } finally { state.workouts.pop(); memo = null; }
  return { before, after };
}

// ---------- Wochen-Quests ----------
export function questProgress(q, wkk) {
  const v = { sets: (wkk.sets || {})[q.m], protein: wkk.protein, kcal: wkk.kcal, log: wkk.logged, weigh: wkk.weigh, ghost: wkk.ghosts, pr: wkk.prs,
    sessions: wkk.sessions, km: Math.floor((wkk.km || 0) * 10) / 10, runs: wkk.runs, long: Math.floor((wkk.long || 0) * 10) / 10, checks: wkk.checks, heavy: wkk.heavy, vol: wkk.all, groups: Object.keys(wkk.groups || {}).length }[q.k] || 0;
  return { v: Math.min(v, q.of), of: q.of, done: v >= q.of };
}
export function questText(q) {
  switch (q.k) {
    case 'sets': return { t: `${MUSCLES[q.m]} aufholen`, s: `${q.of} Arbeitssätze diese Woche` };
    case 'protein': return { t: 'Protein-Ziel treffen', s: `An ${q.of} Tagen diese Woche` };
    case 'kcal': return { t: 'Im Kalorienziel bleiben', s: `An ${q.of} Tagen, 10 % Spielraum` };
    case 'log': return { t: 'Essen tracken', s: `An ${q.of} Tagen eintragen` };
    case 'weigh': return { t: 'Auf die Waage', s: `An ${q.of} Tagen wiegen, am besten morgens` };
    case 'ghost': return { t: 'Schlag deinen Ghost', s: `${q.of} Sätze stärker als letztes Mal` };
    case 'pr': return { t: 'Rekordjagd', s: `${q.of} neue Rekorde aufstellen` };
    case 'sessions': return { t: 'Rhythmus halten', s: `${q.of} Trainings diese Woche` };
    case 'heavy': return { t: 'Schwer heben', s: `${q.of} schwere Sätze mit höchstens 6 Wdh.` };
    case 'vol': return { t: 'Volumen sammeln', s: `${q.of} Arbeitssätze insgesamt` };
    case 'groups': return { t: 'Alles dabei', s: `${q.of} verschiedene Muskelgruppen trainieren` };
    case 'km': return { t: 'Kilometer sammeln', s: `${q.of} km laufen, Tempo egal` };
    case 'runs': return { t: 'Laufrhythmus', s: `${q.of} ${q.of === 1 ? 'Lauf' : 'Läufe'} diese Woche` };
    case 'long': return { t: 'Langer Lauf', s: `Einmal ${q.of} km am Stück, ganz ruhig` };
    case 'checks': return { t: 'Hör auf deinen Körper', s: `An ${q.of} Tagen den Tages-Check machen` };
    default: return { t: 'Quest', s: '' };
  }
}
// Was zu welchem Ziel passt: erst Ernährung, dann Training. Jede Woche ist der nächste Eintrag dran.
const BY_GOAL = {
  recomp: [[['protein', 5], ['kcal', 4], ['weigh', 3]], [['ghost', 8], ['pr', 2], ['sessions']]],
  cut: [[['kcal', 5], ['protein', 5], ['weigh', 3]], [['ghost', 5], ['sessions'], ['groups', 6]]],
  def: [[['protein', 5], ['kcal', 5], ['weigh', 3]], [['ghost', 5], ['sessions'], ['groups', 6]]],
  bulk: [[['kcal', 5], ['protein', 5], ['weigh', 2]], [['vol'], ['ghost', 8], ['pr', 2]]],
  strength: [[['protein', 4], ['kcal', 4]], [['heavy', 12], ['pr', 2], ['ghost', 8]]],
  keep: [[['protein', 4], ['kcal', 4], ['weigh', 2]], [['ghost', 8], ['pr', 2], ['sessions']]],
  fit: [[['protein', 3], ['log', 4]], [['groups', 6], ['sessions'], ['ghost', 5]]],
};
const WEAK_SETS = { bulk: 10, strength: 6, fit: 6 };
// Volumen-Ziel: etwas mehr als dein Schnitt der letzten vier Wochen
function volTarget(ws) {
  const G = game(), last = [1, 2, 3, 4].map((i) => (G.wk[weekStart(ws - i * WEEK + 3 * 36e5)] || {}).all || 0).filter(Boolean);
  return Math.max(weeklyTarget() * 10, last.length ? Math.round((last.reduce((a, b) => a + b, 0) / last.length) * 1.05) : 0);
}
function genQuests(ws) {
  const goal = BY_GOAL[state.profile.goal] ? state.profile.goal : 'keep', [food, train] = BY_GOAL[goal];
  const ms = muscleStrength(), n = Math.floor(ws / WEEK);
  const mk = ([k, of]) => ({ k, of: of ?? (k === 'vol' ? volTarget(ws) : weeklyTarget()) });
  const weak = Object.entries(ms.muscles).filter(([m]) => STRENGTH_MUSCLES.includes(m) && m !== 'traps' && m !== 'lowerback').sort((a, b) => a[1].rel - b[1].rel)[0];
  const q = [{ k: 'sets', m: weak ? weak[0] : ['hamstrings', 'midback', 'shoulders', 'chest'][n % 4], of: WEAK_SETS[goal] || 8 }];
  const t = mk(train[n % train.length]);
  if (mod('food')) {
    // Erst ans Eintragen gewöhnen, dann zählen die Ziele
    const recentFood = Object.keys(state.food.log).some((k) => (state.food.log[k] || []).length && Date.now() - new Date(k).getTime() < 21 * DAY);
    const f = mk(food[n % food.length]);
    q.push(recentFood || f.k === 'weigh' ? f : { k: 'log', of: 3 }, t);
  } else q.push(t, mk(train[(n + 1) % train.length]));
  // Wer läuft, bekommt eine vierte Quest dazu. Mit Laufplan zählt, was dort steht.
  const days = (state.week.run || []).length;
  if (mod('run') && days) {
    const pw = weekOf(todayKey(new Date(ws))), G = game(), last = [1, 2, 3, 4].map((i) => G.wk[weekStart(ws - i * WEEK + 3 * 36e5)] || {}).filter((w) => w.km);
    const avg = (f) => (last.length ? last.reduce((a, w) => a + w[f], 0) / last.length : 0), pl = pw ? pw.s.find((s) => s.type === 'long') : null;
    const km = pw ? pw.s.reduce((a, s) => a + s.km, 0) * 0.9 : Math.max(days * 3, avg('km') * 1.05), long = pl ? pl.km : Math.max(4, avg('long') * 1.05);
    q.push([{ k: 'km', of: Math.round(km) }, { k: 'long', of: Math.floor(long) }, { k: 'runs', of: days }][n % 3]);
  }
  return q;
}
// Neues Ziel, neue Quests: aber nur, wenn diese Woche noch keine geschafft ist
export function refreshQuests() {
  const ws = weekStart(Date.now()), cur = ((state.game || {}).quests || {})[ws];
  memo = null;
  if (!cur) return;
  const wkk = game().wk[ws] || {};
  if (cur.some((q) => questProgress(q, wkk).done)) return;
  delete state.game.quests[ws]; memo = null;
}
// Quests dieser Woche (einmal pro Woche festgelegt, damit sie sich nicht verschieben)
export function weekQuests() {
  const ws = weekStart(Date.now());
  state.game.quests ||= {};
  if (!state.game.quests[ws]) {
    state.game.quests[ws] = genQuests(ws);
    // Nur die letzten 26 Wochen aufheben
    const keys = Object.keys(state.game.quests).map(Number).sort((a, b) => b - a);
    for (const k of keys.slice(26)) delete state.game.quests[k];
    save(); memo = null;
  }
  const G = game();
  const wkk = G.wk[ws] || {};
  return { ws, list: state.game.quests[ws].map((q) => ({ ...q, ...questText(q), ...questProgress(q, wkk) })), left: Math.max(0, Math.ceil((ws + WEEK - Date.now()) / DAY)) };
}

// ---------- Akzentfarbe ----------
// Ohne eigene Wahl bestimmt die Farbwelt den Akzent
export const accentId = () => (state.game || {}).accent || ({ black: 'platin', navy: 'sonne' })[state.settings.tone] || 'klar';
export function applyAccent(id = accentId()) {
  const d = document.documentElement;
  if (id === 'platin') delete d.dataset.accent; else d.dataset.accent = id;
  try { localStorage.setItem('gains-accent', id); } catch { /* egal */ }
}
export function initGame() {
  state.game ||= {};
  applyAccent(state.game.accent);
}

// Was wurde noch nicht gefeiert? (Level-Ups, ganze Rang-Aufstiege, Erfolge)
export function pending() {
  const G = game();
  const g = state.game;
  const out = [];
  if (g.shownLevel == null) return out; // Erststart: wird über das Intro gesetzt
  if (G.L > g.shownLevel) out.push({ type: 'level', from: g.shownLevel, to: G.L });
  for (const [m, s] of Object.entries(G.bestSteps)) {
    const seen = (g.shownSteps || {})[m];
    if (seen != null && Math.floor(s / 3) > Math.floor(seen / 3)) out.push({ type: 'rank', m, step: s, from: seen });
  }
  for (const a of G.ach) if (a.done && !(g.shownAch || []).includes(a.id)) out.push({ type: 'ach', a });
  return out;
}
// Rang-Aufstiege mit Datum merken, für den Monatsrückblick
function noteRanks(g, G) {
  for (const [m, s] of Object.entries(G.bestSteps)) {
    const old = (g.best || {})[m];
    if (old != null && s > old) (g.rankLog ||= []).push({ d: todayKey(), m, from: old, to: s });
  }
  if (g.rankLog) g.rankLog = g.rankLog.slice(-300);
}
export function markShown() {
  const G = fresh();
  const g = state.game;
  noteRanks(g, G);
  g.shownLevel = G.L;
  g.shownSteps = { ...G.bestSteps };
  g.best = { ...G.bestSteps };
  g.shownAch = G.ach.filter((a) => a.done).map((a) => a.id);
  save();
}
// Kleine Schritte still übernehmen: neue Muskeln und Unterstufen. Gefeiert werden nur ganze Ränge.
export function syncSteps() {
  const G = game();
  const g = state.game;
  if (g.shownLevel == null) return;
  let ch = false;
  g.shownSteps ||= {};
  for (const [m, s] of Object.entries(G.bestSteps)) {
    const seen = g.shownSteps[m];
    if (seen == null || (s > seen && Math.floor(s / 3) === Math.floor(seen / 3))) { g.shownSteps[m] = s; ch = true; }
  }
  if (G.L < g.shownLevel) { g.shownLevel = G.L; ch = true; }
  if (JSON.stringify(g.best || {}) !== JSON.stringify(G.bestSteps)) { noteRanks(g, G); g.best = { ...G.bestSteps }; ch = true; }
  if (ch) save();
}
