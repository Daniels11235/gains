// Ausdauer-Einheiten: aus einem Rohsatz (js/formats.js) werden Kennzahlen, Kilometerzeiten, Bestzeiten und eine
// schlanke Kurve. Dazu Doppelte erkennen und zusammenführen. Reine Logik, keine Oberfläche.
import { state, currentBW } from './store.js';
import { uid } from './util.js';

export const SPORTS = {
  run: { n: 'Laufen', one: 'Lauf', many: 'Läufe' }, ride: { n: 'Radfahren', one: 'Radfahrt', many: 'Radfahrten' },
  walk: { n: 'Gehen', one: 'Spaziergang', many: 'Spaziergänge' }, hike: { n: 'Wandern', one: 'Wanderung', many: 'Wanderungen' },
  swim: { n: 'Schwimmen', one: 'Schwimmen', many: 'Schwimmeinheiten' }, other: { n: 'Anderes', one: 'Aktivität', many: 'Aktivitäten' },
};
export const TYPES = {
  easy: { n: 'Lockerer Lauf', s: 'Locker', rpe: 3.5 }, long: { n: 'Langer Lauf', s: 'Lang', rpe: 4.5 }, tempo: { n: 'Tempolauf', s: 'Tempo', rpe: 7 },
  interval: { n: 'Intervalle', s: 'Intervalle', rpe: 7.5 }, test: { n: 'Testlauf', s: 'Test', rpe: 8.5 }, race: { n: 'Wettkampf', s: 'Wettkampf', rpe: 9 },
};
// Strecken für Bestzeiten
export const DISTS = [[1000, '1 km'], [3000, '3 km'], [5000, '5 km'], [10000, '10 km'], [15000, '15 km'], [21097.5, 'Halbmarathon'], [42195, 'Marathon']];
const EFFORTS = [400, ...DISTS.map((d) => d[0])];

const R = 6371000, rad = Math.PI / 180;
export function haversine(a, b) {
  const x = Math.sin(((b.lat - a.lat) * rad) / 2), y = Math.sin(((b.lon - a.lon) * rad) / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * y * y)));
}
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10), r0 = (v) => (v == null ? null : Math.round(v));
const lerp = (X, Y, x, i) => (X[i] === X[i - 1] ? Y[i] : Y[i - 1] + ((x - X[i - 1]) / (X[i] - X[i - 1])) * (Y[i] - Y[i - 1]));

// Höhenmeter: glätten und erst ab 3 m Unterschied zählen, sonst sammelt GPS-Rauschen falsche Meter
export function climb(E) {
  const e = E.map((_, i) => { const s = E.slice(Math.max(0, i - 3), i + 4).filter((v) => v != null); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; }).filter((v) => v != null);
  if (e.length < 2) return null;
  let up = 0, low = e[0], high = e[0];
  for (const v of e) {
    if (v > high) high = v;
    else if (high - v >= 3) { if (high - low >= 3) up += high - low; low = v; high = v; }
    else if (v < low) { low = v; high = v; }
  }
  return Math.round(up + (high - low >= 3 ? high - low : 0));
}

// Schnellstes Teilstück je Strecke, mit Stehzeiten, so wie bei einem Wettkampf
export function bestEfforts(T, D) {
  const best = {};
  for (const x of EFFORTS) {
    if (D.at(-1) < x) break;
    let j = 0, b = Infinity;
    for (let i = 1; i < D.length; i++) {
      if (D[i] < x) continue;
      const from = D[i] - x;
      while (j + 1 < i && D[j + 1] <= from) j++;
      const t0 = lerp(D, T, from, j + 1);
      if (T[i] - t0 < b) b = T[i] - t0;
    }
    // Schneller als Weltrekord heißt: GPS-Sprung
    if (Number.isFinite(b) && b > x / 7.6) best[x] = Math.round(b);
  }
  return best;
}

// Schnelle Abschnitte zählen (Intervalle erkennen): Tempo über 20 s gemittelt, mindestens 45 s am Stück klar schneller
export function countReps(T, D) {
  const v = [];
  let j = 0;
  for (let i = 0; i < T.length; i++) { while (T[i] - T[j] > 20) j++; if (T[i] - T[j] >= 8) v.push([T[i], (D[i] - D[j]) / (T[i] - T[j])]); }
  if (v.length < 60) return 0;
  const mean = v.reduce((a, x) => a + x[1], 0) / v.length;
  let reps = 0, on = null;
  for (const [t, s] of v) {
    if (s > mean * 1.12) on ??= t;
    else if (s < mean * 1.0) { if (on != null && t - on >= 45) reps++; on = null; }
  }
  return reps + (on != null && v.at(-1)[0] - on >= 45 ? 1 : 0);
}

const DROP = { run: 12.5, walk: 5, hike: 5, ride: 30, swim: 3 };
export function normalize(raw) {
  let P = (raw.points || []).filter((p) => p.t != null).sort((a, b) => a.t - b.t).filter((p, i, a) => !i || p.t > a[i - 1].t);
  const s = raw.sum || {}, start = P.length ? Math.min(P[0].t, raw.start ?? P[0].t) : raw.start;
  const a = { sport: raw.sport, start, dur: null, el: null, dist: null, up: null, hr: null, hrMax: null, cad: null, kcal: r0(s.kcal), name: raw.name || null, indoor: !!raw.indoor, src: raw.src };
  let detail = null;
  // Strecke: vom Gerät, sonst aus GPS. Sprünge zählen nicht mit.
  if (P.length > 1) {
    const own = P.filter((p) => p.d != null).length > P.length * 0.5;
    let d = 0, prev = null, lastD = 0;
    for (const p of P) {
      if (own) { if (p.d != null) lastD = Math.max(lastD, p.d); p.D = lastD; continue; }
      if (p.lat != null) {
        if (prev) { const step = haversine(prev, p), dt = (p.t - prev.t) / 1000; if (step / dt < (DROP[raw.sport] || 30)) d += step; }
        prev = p;
      }
      p.D = d;
    }
  }
  if (P.length > 1 && P.at(-1).D > 0) {
    const T = P.map((p) => (p.t - P[0].t) / 1000), D = P.map((p) => p.D);
    // Zeit in Bewegung: Stillstand und Aufnahmepausen fallen raus
    // Gemessen über mindestens 5 s, weil manche Uhren die Strecke nur in Sprüngen melden
    const M = [0];
    for (let i = 1, j = 0; i < T.length; i++) { while (j + 1 < i && T[i] - T[j + 1] >= 5) j++; M.push(M[i - 1] + ((D[i] - D[j]) / (T[i] - T[j]) > 0.5 ? T[i] - T[i - 1] : 0)); }
    a.dist = r0(s.dist || D.at(-1)); a.el = r0(s.el || T.at(-1)); a.dur = r0(s.dur || M.at(-1) || T.at(-1));
    a.sport ||= guessSport(a);
    const H = P.map((p) => (p.hr >= 30 && p.hr <= 240 ? p.hr : null)), hz = {};
    let hs = 0, ht = 0;
    for (let i = 1; i < T.length; i++) { const dt = Math.min(10, T[i] - T[i - 1]); if (H[i] == null) continue; hs += H[i] * dt; ht += dt; const k = Math.floor(H[i] / 5) * 5; hz[k] = (hz[k] || 0) + dt; }
    if (ht > a.dur * 0.3) { a.hr = r0(hs / ht); a.hrMax = r0(s.hrMax || [...H].filter(Boolean).sort((x, y) => y - x)[2]); a.hz = Object.fromEntries(Object.entries(hz).map(([k, v]) => [k, Math.round(v)])); }
    const E = P.map((p) => p.ele);
    a.up = s.up != null ? r0(s.up) : climb(E);
    const C = P.map((p) => p.cad).filter((c) => c > 20);
    const cad = C.length > P.length * 0.3 ? C.reduce((x, y) => x + y, 0) / C.length : s.cad;
    a.cad = cad ? r0(a.sport === 'run' && cad < 120 ? cad * 2 : cad) : null; // Uhren zählen oft nur ein Bein
    if (a.sport === 'run' || a.sport === 'walk' || a.sport === 'hike') {
      const f = a.dist / D.at(-1) || 1; // Kilometer auf die Gesamtstrecke des Geräts eichen
      a.splits = [];
      let i0 = 0, m0 = 0;
      for (let km = 1; km * 1000 <= a.dist; km++) {
        const x = (km * 1000) / f, i = D.findIndex((v) => v >= x); if (i < 1) break;
        const m1 = lerp(D, M, x, i), h = H.slice(i0, i + 1).filter(Boolean);
        a.splits.push([Math.round(m1 - m0), h.length ? r0(h.reduce((p, q) => p + q, 0) / h.length) : null, climb(E.slice(i0, i + 1))]);
        i0 = i; m0 = m1;
      }
    }
    if (a.sport === 'run') {
      const f = a.dist / D.at(-1) || 1;
      a.best = bestEfforts(T, D.map((x) => x * f));
      a.reps = countReps(T, D);
      if (a.hr && a.dur >= 1800) a.dec = decoupling(M, D, H);
    }
    // Kurve für die Anzeige, höchstens 300 Punkte
    const st = Math.max(1, Math.ceil(P.length / 300)), pick = P.map((_, i) => i).filter((i) => i % st === 0 || i === P.length - 1);
    detail = { t: pick.map((i) => r0(M[i])), d: pick.map((i) => r0(D[i])), h: a.hr ? pick.map((i) => H[i]) : null, e: E.some((v) => v != null) ? pick.map((i) => r1(E[i])) : null,
      p: P.some((p) => p.lat != null) ? pick.filter((i) => P[i].lat != null).map((i) => [Math.round(P[i].lat * 1e5) / 1e5, Math.round(P[i].lon * 1e5) / 1e5]) : null };
  } else {
    // Nur eine Zusammenfassung (CSV, Laufband ohne Messpunkte)
    a.dist = r0(s.dist); a.dur = r0(s.dur ?? (P.length > 1 ? (P.at(-1).t - P[0].t) / 1000 : null)); a.el = r0(s.el) ?? a.dur; a.up = r0(s.up); a.hr = r0(s.hr); a.hrMax = r0(s.hrMax);
    a.sport ||= guessSport(a);
    a.cad = s.cad ? r0(a.sport === 'run' && s.cad < 120 ? s.cad * 2 : s.cad) : null;
    const h = P.map((p) => p.hr).filter(Boolean); if (!a.hr && h.length) { a.hr = r0(h.reduce((x, y) => x + y, 0) / h.length); a.hrMax = Math.max(...h); }
  }
  return { a, detail };
}
const guessSport = (a) => { const v = a.dist && a.dur ? a.dist / a.dur : 2.5; return v < 1.55 ? 'walk' : v > 5.6 ? 'ride' : 'run'; };

// Wie stark der Puls bei gleichem Tempo steigt: zweite gegen erste Hälfte, die ersten 10 Minuten zählen nicht
function decoupling(M, D, H) {
  const from = 600, end = M.at(-1), mid = (from + end) / 2, ef = (a, b) => {
    let h = 0, c = 0, d0 = null, d1 = 0;
    for (let i = 0; i < M.length; i++) if (M[i] >= a && M[i] <= b) { d0 ??= D[i]; d1 = D[i]; if (H[i]) { h += H[i]; c++; } }
    return c ? (d1 - d0) / (b - a) / (h / c) : null;
  };
  const x = ef(from, mid), y = ef(mid, end);
  return x && y ? r1((x / y - 1) * 100) : null;
}

// ---------- Kalorien ----------
const KCAL = { run: 1.0, walk: 0.6, hike: 0.8, ride: 0.3, swim: 3.0 };
export function kcalOf(a) {
  if (a.kcal) return a.kcal;
  const w = currentBW() || 75;
  if (a.dist && KCAL[a.sport]) return Math.round((a.dist / 1000) * w * KCAL[a.sport] + (a.up || 0) * w * 0.004);
  return Math.round(((a.dur || 0) / 3600) * w * 5);
}

// ---------- Art des Laufs ----------
// Vorschlag aus den Daten. Von Hand gewählt (a.type) geht immer vor.
export function autoType(a, before = []) {
  if (a.sport !== 'run') return null;
  if (/wettkampf|race|halbmarathon|marathon|stadtlauf|volkslauf/i.test(a.name || '')) return 'race';
  if ((a.reps || 0) >= 3 || /interval|4\s?x\s?4|\d+\s?x\s?\d+/i.test(a.name || '')) return 'interval';
  if (/tempo|schwelle|threshold/i.test(a.name || '')) return 'tempo';
  const last = before.filter((b) => b.sport === 'run' && b.dist).slice(-8), avg = last.length ? last.reduce((x, b) => x + b.dist, 0) / last.length : 0;
  if (a.dist >= 8000 && last.length >= 3 && a.dist >= avg * 1.35) return 'long';
  return 'easy';
}
export const typeOf = (a) => a.type || a.auto || 'easy';

// ---------- Doppelte ----------
// Dieselbe Einheit kommt oft mehrfach: aus der Uhr, aus Strava und aus Apple Health
export function sameActivity(a, b) {
  const near = (x, y, tol) => !x || !y || Math.abs(x - y) <= tol * Math.max(x, y);
  const dt = Math.abs(a.start - b.start);
  if (dt <= 5 * 60000) return near(a.dist, b.dist, 0.12) && near(a.dur, b.dur, 0.25);
  // CSV-Dateien nennen manchmal eine andere Zeitzone: ganze Stunden versetzt, sonst gleich
  const off = dt % 36e5, whole = Math.min(off, 36e5 - off) <= 60000;
  return whole && dt <= 14 * 36e5 && !!a.dist && !!b.dist && near(a.dist, b.dist, 0.005) && near(a.dur, b.dur, 0.01) && a.dur != null && b.dur != null;
}
const richness = (a) => (a.splits ? 4 : 0) + (a.hz ? 3 : 0) + (a.hr ? 1 : 0) + (a.up != null ? 1 : 0) + (a.dur ? 1 : 0);
// Der ausführlichere Datensatz gewinnt, eigene Angaben (Art, Gefühl, Notiz) bleiben
export function mergeActivity(old, neu) {
  const [a, b] = richness(neu) > richness(old) ? [neu, old] : [old, neu], out = { ...a };
  for (const [k, v] of Object.entries(b)) if (out[k] == null && v != null) out[k] = v;
  for (const k of ['id', 'type', 'rpe', 'note', 'planned']) if (old[k] != null) out[k] = old[k];
  if (old.name && (old.edited || !neu.name)) out.name = old.name;
  return { act: out, upgraded: a === neu };
}

// Neue Einheiten einordnen, ohne zu speichern. rows: [{ a, detail }]
export function planImport(rows) {
  const res = { add: [], better: [], same: 0 };
  for (const r of rows) {
    const twin = res.add.find((x) => x.a.sport === r.a.sport && sameActivity(x.a, r.a));
    if (twin) { const m = mergeActivity(twin.a, r.a); twin.a = m.act; if (m.upgraded || !twin.detail) twin.detail = r.detail || twin.detail; continue; }
    const old = state.activities.find((x) => sameActivity(x, r.a));
    if (!old) { res.add.push({ ...r }); continue; }
    if (richness(r.a) > richness(old) || (r.detail && !old.trk)) res.better.push({ old, ...r }); else res.same++;
  }
  return res;
}
// Übernehmen. putDetail(id, detail) legt die Kurve im eigenen Speicher ab
export async function commitImport(plan, putDetail) {
  for (const { old, a, detail } of plan.better) {
    const i = state.activities.findIndex((x) => x.id === old.id); if (i < 0) continue;
    const m = mergeActivity(state.activities[i], a).act;
    if (detail) { await putDetail(m.id, detail); m.trk = true; }
    state.activities[i] = m;
  }
  for (const { a, detail } of plan.add) {
    const act = { id: uid('a'), ...a };
    if (detail) { await putDetail(act.id, detail); act.trk = true; }
    state.activities.push(act);
  }
  state.activities.sort((x, y) => x.start - y.start);
  state.activities.forEach((x, i) => { if (!x.auto) x.auto = autoType(x, state.activities.slice(Math.max(0, i - 40), i)); });
}
export const runs = () => state.activities.filter((a) => a.sport === 'run' && a.dist && a.dur);
