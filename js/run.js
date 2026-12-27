// Lauf-Auswertung: Pulszonen, Leistungsstand, Prognosen, Trainingstempo, Belastung, Rekorde und Hinweise.
// Reine Logik, keine Oberfläche. Alles sind Schätzungen aus üblichen Formeln (Daniels, Karvonen, Banister, Minetti).
import { LOC } from './i18n.js';
import { state } from './store.js';
import { runs, typeOf, TYPES, DISTS, haversine, climb } from './activity.js';
import { todayKey, addDays, keyToDate, weekStart } from './util.js';

const DAY = 864e5, WEEK = 7 * DAY;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const fmtPace = (s) => { if (!s || !Number.isFinite(s)) return '–'; const x = Math.round(s); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
export const fmtTime = (s) => { if (s == null || !Number.isFinite(s)) return '–'; const x = Math.round(s), h = Math.floor(x / 3600), z = (v) => String(v).padStart(2, '0'); return h ? `${h}:${z(Math.floor((x % 3600) / 60))}:${z(x % 60)}` : `${Math.floor(x / 60)}:${z(x % 60)}`; };
export const distName = (m) => (DISTS.find((d) => Math.abs(d[0] - m) < 60) || [0, `${(m / 1000).toLocaleString(LOC(), { maximumFractionDigits: 1 })} km`])[1];
export const paceOf = (a) => (a.dist && a.dur ? a.dur / (a.dist / 1000) : null);

// ---------- Puls ----------
export function hrMax() {
  if (state.run.hrMax) return { v: state.run.hrMax, src: 'von dir eingetragen' };
  const seen = Math.max(0, ...runs().map((a) => a.hrMax || 0).filter((v) => v <= 215)), age = state.profile.age;
  const est = Math.round(age ? 208 - 0.7 * age : 190);
  return seen >= est ? { v: seen, src: 'höchster gemessener Wert' } : { v: est, src: age ? 'geschätzt aus deinem Alter' : 'Schätzwert, trag dein Alter ein' };
}
export function hrRest() {
  if (state.run.hrRest) return { v: state.run.hrRest, src: 'von dir eingetragen' };
  const v = Object.keys(state.day).sort().slice(-60).map((k) => state.day[k].rhr).filter(Boolean).slice(-14).sort((a, b) => a - b);
  return v.length >= 3 ? { v: v[Math.floor(v.length / 2)], src: 'aus deinen Tages-Checks' } : { v: 60, src: 'Schätzwert' };
}
export const hrr = (hr, mx = hrMax().v, rs = hrRest().v) => (hr ? clamp((hr - rs) / (mx - rs), 0, 1) : null);
export const ZONES = [['Z1', 'Sehr locker', 0.5], ['Z2', 'Locker', 0.6], ['Z3', 'Mittel', 0.7], ['Z4', 'Hart', 0.8], ['Z5', 'Sehr hart', 0.9]];
export function zones() {
  const mx = hrMax().v, rs = hrRest().v, at = (p) => Math.round(rs + (mx - rs) * p);
  return ZONES.map(([k, n, p], i) => ({ k, n, from: at(p), to: i < 4 ? at(ZONES[i + 1][2]) - 1 : mx }));
}
// Sekunden je Zone aus dem Puls-Histogramm (5er-Schritte)
export function zoneTime(list) {
  const mx = hrMax().v, rs = hrRest().v, z = [0, 0, 0, 0, 0];
  for (const a of list) for (const [b, s] of Object.entries(a.hz || {})) { const p = (+b + 2.5 - rs) / (mx - rs); z[p < 0.6 ? 0 : p < 0.7 ? 1 : p < 0.8 ? 2 : p < 0.9 ? 3 : 4] += s; }
  return z;
}

// ---------- Leistungsstand (VDOT nach Daniels und Gilbert) ----------
const vo2 = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v; // v in m/min
const share = (min) => 0.8 + 0.1894393 * Math.exp(-0.012778 * min) + 0.2989558 * Math.exp(-0.1932605 * min);
export const vdotOf = (dist, sec) => vo2(dist / (sec / 60)) / share(sec / 60);
const vFor = (o) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (4.6 + o))) / (2 * 0.000104);
export function timeFor(vdot, dist) {
  let a = dist / 8, b = dist / 0.9; // Sekunden
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (vdotOf(dist, m) > vdot) a = m; else b = m; }
  return (a + b) / 2;
}
export const paceAt = (vdot, pct) => 60000 / vFor(vdot * pct); // Sekunden je km
export const UP_EQ = 3; // 1 Höhenmeter kostet auf einer Runde etwa so viel wie 3 Meter flach
export const flatDist = (a) => a.dist + (a.up || 0) * UP_EQ;

export function fitness(now = Date.now()) {
  const L = runs().filter((a) => a.start <= now && now - a.start <= 84 * DAY && a.dist >= 1500);
  if (!L.length) return null;
  let best = null;
  const take = (v, a, dist, sec) => { if (Number.isFinite(v) && v > 10 && v < 90 && (!best || v > best.v)) best = { v, a, dist, sec }; };
  for (const a of L) {
    if (a.dist >= 3000) take(vdotOf(flatDist(a), a.el && typeOf(a) === 'race' ? a.el : a.dur), a, a.dist, a.dur);
    for (const [d, s] of Object.entries(a.best || {})) if (+d >= 3000) take(vdotOf(+d, s), a, +d, s); else if (+d === 1000) take(vdotOf(1000, s) * 0.93, a, 1000, s); // kurze Strecken überschätzen die Ausdauer
  }
  // Puls und Tempo bei gleichmäßigen Läufen: je höher der Puls, desto mehr zählt der Lauf
  const mx = hrMax().v, rs = hrRest().v;
  let sw = 0, sv = 0, nh = 0;
  for (const a of L) {
    if (now - a.start > 42 * DAY || !a.hr || a.dur < 1200 || typeOf(a) === 'interval') continue;
    const h = (a.hr - rs) / (mx - rs); if (h < 0.55 || h > 0.95) continue;
    const v = 3.5 + (vo2(flatDist(a) / (a.dur / 60)) - 3.5) / h, w = (h - 0.5) ** 2;
    if (v > 12 && v < 85) { sw += w; sv += w * v; nh++; }
  }
  const byHr = nh ? sv / sw : null;
  if (!best && !byHr) return null;
  const vdot = !best ? byHr : byHr && byHr > best.v ? best.v + (byHr - best.v) * 0.6 : best.v;
  const hard = L.some((a) => ['race', 'test'].includes(typeOf(a)) && now - a.start <= 60 * DAY);
  const conf = hard ? 'gut' : L.length >= 6 && nh >= 3 ? 'mittel' : 'grob';
  return { vdot, best, byHr, conf, tol: { gut: 0.02, mittel: 0.045, grob: 0.08 }[conf], n: L.length };
}

// Prognose mit Abzug, wenn für lange Strecken noch die Ausdauer fehlt
export function predict(dist, { up = 0, now = Date.now(), fit = fitness(now) } = {}) {
  if (!fit) return null;
  let f = 1; const miss = [];
  if (dist > 10500) {
    const L = runs().filter((a) => a.start <= now && now - a.start <= 42 * DAY), long = Math.max(0, ...L.map((a) => a.dist)), wk = L.reduce((x, a) => x + a.dist, 0) / 6;
    const a = clamp(1 - long / (dist * 0.72), 0, 1), b = clamp(1 - wk / (dist * 1.5), 0, 1);
    f += a * 0.06 + b * 0.05;
    if (a > 0.15) miss.push(`längster Lauf bisher ${(long / 1000).toLocaleString(LOC(), { maximumFractionDigits: 1 })} km`);
    if (b > 0.2) miss.push(`im Schnitt ${(wk / 1000).toLocaleString(LOC(), { maximumFractionDigits: 0 })} km pro Woche`);
  }
  const t = timeFor(fit.vdot, dist + up * UP_EQ) * f;
  return { t, lo: t * (1 - fit.tol * 0.8), hi: t * (1 + fit.tol), miss, conf: fit.conf };
}
// Trainingstempo in Sekunden je km: [schnell, langsam]
export function paces(fit = fitness()) {
  const v = fit ? fit.vdot : null; if (!v) return null;
  const r = (a, b) => [paceAt(v, a), paceAt(v, b)];
  return { easy: r(0.72, 0.6), long: r(0.7, 0.6), tempo: r(0.89, 0.85), interval: r(1.0, 0.95), short: r(1.06, 1.0) };
}
export const HR_OF = { easy: [0.55, 0.72], long: [0.55, 0.74], tempo: [0.8, 0.88], interval: [0.88, 0.96], short: [0.88, 0.97] };
export const hrFor = (k) => { const z = HR_OF[k]; if (!z) return null; const mx = hrMax().v, rs = hrRest().v; return z.map((p) => Math.round(rs + (mx - rs) * p)); };

// ---------- Belastung: Laufen, Kraft und alles andere in einer Zahl ----------
const RPE = { walk: 2, hike: 4, ride: 4.5, swim: 5, other: 4.5 };
export function loadOf(a) {
  const mx = hrMax().v, rs = hrRest().v, k = state.settings.sex === 'w' ? [0.86, 1.67] : [0.64, 1.92];
  const tr = (min, h) => min * h * k[0] * Math.exp(k[1] * h);
  if (a.hz) return Object.entries(a.hz).reduce((x, [b, s]) => x + tr(s / 60, clamp((+b + 2.5 - rs) / (mx - rs), 0, 1)), 0);
  if (a.hr) return tr(a.dur / 60, hrr(a.hr, mx, rs));
  return ((a.dur || 0) / 60) * (a.rpe || (a.sport === 'run' ? TYPES[typeOf(a)].rpe : RPE[a.sport] || 4)) * 0.36;
}
export const gymLoad = (w) => Math.min(170, w.items.reduce((x, it) => x + it.sets.filter((s) => !s.warm && s.r).length, 0) * 4.5);
export function dayLoads() {
  const d = {}, add = (ts, v, k) => { const o = (d[todayKey(new Date(ts))] ||= { run: 0, gym: 0, other: 0 }); o[k] += v; };
  for (const w of state.workouts) if (!w.baseline) add(w.start, gymLoad(w), 'gym');
  for (const a of state.activities) add(a.start, loadOf(a), a.sport === 'run' ? 'run' : 'other');
  return d;
}
// Fitness = Schnitt über etwa 6 Wochen, Ermüdung = Schnitt über etwa eine Woche
export function loadSeries(days = 84, today = todayKey()) {
  const d = dayLoads(), keys = Object.keys(d).sort();
  if (!keys.length) return [];
  const out = []; let fit = 0, fat = 0;
  const from = addDays(today, -days);
  for (let k = keys[0], i = 0; k <= today && i < 6000; k = addDays(k, 1), i++) {
    const v = d[k] ? d[k].run + d[k].gym + d[k].other : 0;
    fit += (v - fit) / 42; fat += (v - fat) / 7;
    // Am Anfang der Aufzeichnung wächst der lange Schnitt sonst viel zu langsam
    const c1 = 1 - (41 / 42) ** (i + 1), c2 = 1 - (6 / 7) ** (i + 1);
    if (k > from) out.push({ k, load: v, fit: fit / c1, fat: fat / c2, n: i + 1 });
  }
  return out;
}
let memoL = null;
export function loadNow(today = todayKey()) {
  if (memoL && memoL.k === today) return memoL.v;
  const s = loadSeries(1, today).at(-1);
  const v = !s || s.n < 21 || s.fit < 5 ? { ready: false, days: s ? s.n : 0, ...(s || {}) } : { ready: true, ...s, ratio: s.fat / s.fit };
  if (v.ready) [v.lv, v.t, v.s] = v.ratio > 1.5 ? ['bad', 'Sehr hoch', 'Du steigerst gerade viel schneller, als dein Körper gewohnt ist. Plan zwei ruhige Tage ein.']
    : v.ratio > 1.25 ? ['warn', 'Hoch', 'Das ist ein kräftiger Reiz. Achte auf Schlaf und halte lockere Tage wirklich locker.']
      : v.ratio >= 0.8 ? ['ok', 'Im grünen Bereich', 'Belastung und Gewöhnung passen zusammen. So baust du sauber auf.']
        : ['strong', 'Erholt', 'Du bist ausgeruht. Gut vor einem Wettkampf, sonst ist Platz für mehr.'];
  memoL = { k: today, v }; setTimeout(() => { memoL = null; }, 0);
  return v;
}

// ---------- Wochen ----------
export function weeksKm(n = 12, now = Date.now()) {
  const L = runs();
  return Array.from({ length: n }, (_, i) => {
    const ws = weekStart(weekStart(now) - (n - 1 - i) * WEEK + 3 * 36e5), W = L.filter((a) => weekStart(a.start) === ws);
    return { ws, km: W.reduce((x, a) => x + a.dist, 0) / 1000, n: W.length, long: Math.max(0, ...W.map((a) => a.dist)) / 1000, dur: W.reduce((x, a) => x + a.dur, 0), up: W.reduce((x, a) => x + (a.up || 0), 0), now: ws === weekStart(now) };
  });
}
// Tempo bei einem festen Puls: der ehrlichste Blick darauf, ob die Ausdauer wächst
export const refHr = () => Math.round((hrRest().v + (hrMax().v - hrRest().v) * 0.68) / 5) * 5;
export function refPace(a, ref = refHr()) {
  if (!a.hr || a.dur < 1200 || ['interval', 'race', 'test'].includes(typeOf(a))) return null;
  const rs = hrRest().v, h = hrr(a.hr); if (h < 0.45 || h > 0.85) return null;
  return 1000 / ((flatDist(a) / a.dur) * ((ref - rs) / (a.hr - rs)));
}
export function records() {
  const out = {};
  for (const a of runs()) {
    const e = { ...(a.best || {}) };
    for (const [d] of DISTS) if (Math.abs(a.dist - d) <= d * 0.02 && a.dist >= d * 0.99 && !e[d]) e[d] = Math.round(a.dur * (d / a.dist));
    for (const [d] of DISTS) if (e[d] && (!out[d] || e[d] < out[d].sec)) out[d] = { sec: e[d], id: a.id, start: a.start };
  }
  return out;
}

// ---------- Ziel-Check ----------
export function goalCheck(now = Date.now()) {
  const g = state.run.goal; if (!g || !g.dist) return null;
  const days = g.date ? Math.round((keyToDate(g.date) - keyToDate(todayKey(new Date(now)))) / DAY) : null, weeks = days == null ? null : Math.max(0, days / 7);
  const fit = fitness(now), up = (g.course || {}).up ?? g.up ?? 0, pr = predict(g.dist, { up, now, fit });
  const res = { days, weeks, fit, pr, up, target: g.time || null };
  if (!pr || !g.time) return res;
  // Was in der Zeit realistisch dazukommt: am Anfang mehr, später weniger, dazu die Ausdauer durch den Plan
  const rate = fit.vdot < 32 ? 0.3 : fit.vdot < 42 ? 0.22 : fit.vdot < 52 ? 0.15 : 0.08, w = Math.min(18, Math.max(0, weeks - 1.5));
  const then = timeFor(fit.vdot + rate * w, g.dist + up * UP_EQ) * (w >= 8 ? 1.01 : 1 + 0.01 + (pr.t / timeFor(fit.vdot, g.dist + up * UP_EQ) - 1) * (1 - w / 8));
  const r = then / g.time;
  res.then = then;
  [res.lv, res.verdict, res.text] = pr.t <= g.time ? ['strong', 'Schon heute drin', 'Deine aktuelle Form reicht für dein Ziel. Halt sie und bleib gesund.']
    : r <= 1.0 ? ['ok', 'Gut machbar', 'Mit regelmäßigem Training kommst du laut Rechnung bis dahin auf dein Ziel.']
      : r <= 1.05 ? ['warn', 'Ambitioniert', 'Es wird knapp. Wichtig sind jetzt jede Woche ein langer Lauf und eine Tempoeinheit.']
        : ['bad', 'Sehr ehrgeizig', 'Nach heutigem Stand reicht die Zeit eher nicht. Ein Zwischenziel nimmt den Druck raus und du kannst jederzeit nachlegen.'];
  return res;
}

// ---------- Einschätzung in Worten ----------
const pl = (v, d = 1) => v.toLocaleString(LOC(), { maximumFractionDigits: d });
export function insights(now = Date.now()) {
  const L = runs(), out = [], add = (lv, t, s) => out.push({ lv, t, s });
  if (!L.length) return out;
  const last = L.at(-1), ago = Math.floor((now - last.start) / DAY);
  if (ago > 10) add('warn', `Letzter Lauf vor ${ago} Tagen`, 'Steig mit zwei oder drei kurzen, lockeren Läufen wieder ein, bevor du Tempo machst.');
  const W = weeksKm(9, now), full = W.slice(0, -1), a4 = mean(full.slice(-4).map((w) => w.km)), b4 = mean(full.slice(0, 4).map((w) => w.km)), lw = full.at(-1), before = mean(full.slice(-5, -1).map((w) => w.km));
  const jump = [[W.at(-1), a4, 'Diese'], [lw, before, 'Letzte']].find(([w, ref]) => ref >= 5 && w.km > ref * 1.4 && w.km - ref > 5);
  if (jump) add('warn', `${jump[2]} Woche ${pl(jump[0].km)} km statt sonst ${pl(jump[1])} km`, 'So ein Sprung ist der häufigste Grund für Überlastung. Steiger lieber um höchstens 10 bis 15 % pro Woche.');
  else if (a4 >= 5 && b4 >= 3 && a4 > b4 * 1.1) add('strong', `Umfang wächst sauber auf ${pl(a4)} km pro Woche`, `Vorher waren es ${pl(b4)} km. Mehr ruhige Kilometer sind der größte Hebel für deine Ausdauer.`);
  else if (b4 >= 8 && a4 < b4 * 0.7) add('warn', `Umfang gesunken auf ${pl(a4)} km pro Woche`, `Vorher waren es ${pl(b4)} km. Ein zusätzlicher kurzer Lauf bringt mehr als ein einzelner langer.`);
  const con = full.filter((w) => w.n >= 2).length;
  if (L.length >= 6) { if (con >= 7) add('strong', `${con} von 8 Wochen regelmäßig gelaufen`, 'Regelmäßigkeit schlägt jede einzelne harte Einheit.'); else if (con <= 3) add('warn', `Nur ${con} von 8 Wochen mit mindestens zwei Läufen`, 'Zwei kurze Läufe jede Woche bringen mehr als ab und zu ein langer.'); }
  const M = L.filter((a) => now - a.start <= 28 * DAY), z = zoneTime(M), sum = z.reduce((x, y) => x + y, 0);
  if (sum >= 5400) {
    const easy = (z[0] + z[1]) / sum, mid = z[2] / sum;
    if (easy >= 0.72) add('ok', `${Math.round(easy * 100)} % deiner Zeit locker`, 'Das passt. Etwa 80 % locker und 20 % hart hat sich am besten bewährt.');
    else add(easy < 0.5 ? 'bad' : 'warn', `Nur ${Math.round(easy * 100)} % deiner Zeit locker`, mid > 0.3 ? `Du läufst viel im mittleren Bereich: zu hart zum Erholen, zu locker als Tempotraining. Bleib bei ruhigen Läufen unter Puls ${zones()[2].from}.` : `Ruhige Läufe dürfen sich zu langsam anfühlen. Bleib dort unter Puls ${zones()[2].from}.`);
  }
  const ref = refHr(), rp = (from, to) => mean(L.filter((a) => now - a.start > from * DAY && now - a.start <= to * DAY).map((a) => refPace(a, ref)).filter(Boolean)), p1 = rp(-1, 28), p0 = rp(28, 90);
  if (p1 && p0) { const d = p0 - p1; if (d >= 8) add('strong', `${Math.round(d)} s/km schneller bei gleichem Puls`, `Bei Puls ${ref} läufst du jetzt ${fmtPace(p1)} statt ${fmtPace(p0)} min/km. Deine Grundlage wird besser.`); else if (d <= -12) add('warn', `${Math.round(-d)} s/km langsamer bei gleichem Puls`, 'Das kann an Müdigkeit, Hitze, Hügeln oder einer Erkältung liegen. Beobachte es und schlaf genug.'); }
  const lr = M.filter((a) => a.dec != null && a.dur >= 3000 && !['interval', 'tempo'].includes(typeOf(a))).at(-1);
  if (lr) { if (lr.dec <= 5) add('ok', `Puls bleibt auf langen Läufen stabil (${pl(Math.max(0, lr.dec))} %)`, 'Unter 5 % Anstieg heißt: Diese Dauer hast du gut im Griff.'); else if (lr.dec > 8) add('warn', `Puls steigt auf langen Läufen um ${pl(lr.dec)} %`, 'Lauf die ersten Kilometer langsamer und trink bei über einer Stunde etwas. Mit mehr ruhigen Kilometern wird das besser.'); }
  const cad = mean(M.filter((a) => a.cad && paceOf(a) < 420).map((a) => a.cad));
  if (cad && cad < 158) add('warn', `Schrittfrequenz ${Math.round(cad)} pro Minute`, 'Etwas kürzere, schnellere Schritte entlasten Knie und Schienbein. Versuch 5 mehr pro Minute, nicht gleich 180.');
  return out;
}

// ---------- Wettkampfstrecke ----------
// Aufwand je Steigung nach Minetti. Bergab holt man in der Praxis nur etwa die Hälfte zurück.
export function gradeCost(i) {
  const g = clamp(i, -0.3, 0.3), c = (155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g * g + 19.5 * g + 3.6) / 3.6;
  return c >= 1 ? c : 1 - (1 - c) * 0.5;
}
// Anstieg und Aufwand je Kilometer aus gleichmäßig verteilten Höhen
function kmOf(E, dist) {
  const n = E.length - 1, km = [];
  for (let k = 0; k * 1000 < dist - 30; k++) {
    const a = Math.round(((k * 1000) / dist) * n), b = Math.min(n, Math.round((((k + 1) * 1000) / dist) * n)); if (b <= a) break;
    let up = 0, down = 0, cost = 0;
    for (let i = a; i < b; i++) { const d = E[i + 1] - E[i]; if (d > 0) up += d; else down -= d; cost += gradeCost(d / (dist / n)); }
    km.push({ len: Math.round(((b - a) / n) * dist), up: Math.round(up), down: Math.round(down), cost: Math.round((cost / (b - a)) * 1000) / 1000 });
  }
  return km;
}
export function courseOf({ name, pts }) {
  const D = [0]; for (let i = 1; i < pts.length; i++) D.push(D[i - 1] + haversine(pts[i - 1], pts[i]));
  const dist = D.at(-1), hasE = pts.filter((p) => p.ele != null).length > pts.length * 0.8;
  const at = (x) => { let i = D.findIndex((v) => v >= x); if (i < 1) i = 1; const f = (x - D[i - 1]) / (D[i] - D[i - 1] || 1); return (pts[i - 1].ele ?? 0) + ((pts[i].ele ?? 0) - (pts[i - 1].ele ?? 0)) * clamp(f, 0, 1); };
  // Alle 50 m eine Höhe, über 150 m geglättet
  const n = Math.max(2, Math.round(dist / 50)), raw = Array.from({ length: n + 1 }, (_, i) => (hasE ? at((i / n) * dist) : 0)), E = raw.map((_, i) => mean(raw.slice(Math.max(0, i - 1), i + 2)));
  const st = Math.max(1, Math.ceil(pts.length / 200)), step = Math.max(1, Math.ceil((n + 1) / 160));
  return { name: name || null, dist: Math.round(dist), up: hasE ? climb(E) : null, prof: hasE ? E.map((e, i) => [Math.round((i / n) * dist), Math.round(e)]).filter((_, i) => i % step === 0 || i === n) : null, p: pts.filter((_, i) => i % st === 0 || i === pts.length - 1).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5]), km: kmOf(E, dist) };
}
// Renneinteilung: gleicher Aufwand statt gleichem Tempo
export function raceSplits(course, sec) {
  const total = course.km.reduce((a, k) => a + k.len * k.cost, 0), base = sec / total;
  let cum = 0;
  return course.km.map((k, i) => { const t = k.len * k.cost * base; cum += t; return { km: i + 1, len: k.len, up: k.up, down: k.down, pace: (t / k.len) * 1000, cum }; });
}
// Strecke ohne Höhendaten: aus eingetragenen Anstiegen (km von, km bis, Höhenmeter). Dazwischen geht es gleichmäßig wieder runter.
export function courseFromClimbs(dist, climbs = []) {
  const C = climbs.filter((c) => c.b > c.a && c.up > 0).map((c) => ({ a: c.a * 1000, b: Math.min(dist, c.b * 1000), up: c.up })).filter((c) => c.b > c.a), n = Math.max(2, Math.round(dist / 50)), st = dist / n;
  const inC = (x) => C.filter((c) => x >= c.a && x < c.b), up = C.reduce((a, c) => a + c.up, 0);
  let free = 0; for (let i = 0; i < n; i++) if (!inC((i + 0.5) * st).length) free++;
  const E = [0]; for (let i = 0; i < n; i++) { const c = inC((i + 0.5) * st); E.push(E[i] + (c.length ? c.reduce((a, x) => a + (x.up * st) / (x.b - x.a), 0) : free ? -up / free : 0)); }
  const lo = Math.min(...E);
  return { name: null, dist: Math.round(dist), up: up || 0, prof: E.map((e, i) => [Math.round(i * st), Math.round(e - lo)]).filter((_, i) => i % 3 === 0 || i === n), p: null, km: kmOf(E, dist) };
}
