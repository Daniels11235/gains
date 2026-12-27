// Gesundheitswerte aus Apple Health: abgleichen, einordnen, Schlafenszeit vorschlagen. Reine Logik, keine Oberfläche.
// Verglichen wird immer mit deinen eigenen Werten der letzten Wochen, nie mit anderen Menschen.
import { LOC } from './i18n.js';
import { state, save, putTrack } from './store.js';
import { todayKey, addDays, keyToDate } from './util.js';
import { normalize, planImport, commitImport, runs } from './activity.js';
import { applyHealth, dayOf, setDay } from './recovery.js';
import { refPace } from './run.js';
import { call, isNative } from './native.js';

const DAY = 864e5, noon = (k) => keyToDate(k).getTime() + DAY / 2;
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
export const link = () => (state.health ||= { on: false, at: null, gone: [] });
export const sleepGoal = () => state.settings.sleepGoal || 8;

// ---------- Abgleich ----------
// Zeile aus HealthKit → Format des Datei-Imports. Punkte: [t, Puls, Meter, Breite, Länge, Höhe]
export function fromWorkout(w) {
  const gps = (w.points || []).some((p) => p[3] != null); let d = 0;
  const points = (w.points || []).map(([t, hr, m, lat, lon, ele]) => { if (m != null) d = m; return { t, hr, lat, lon, ele, d: gps ? null : d }; });
  const useful = gps || (points.length > 10 && d > 0);
  return normalize({ sport: w.sport, start: w.start, name: null, indoor: w.indoor, src: 'Apple Health', points: useful ? points : [], sum: { dur: w.dur, el: w.el, dist: w.dist, kcal: w.kcal, hr: w.hr, hrMax: w.hrMax } });
}
// Tageswerte übernehmen. Von Hand eingetragener Schlaf und Ruhepuls bleiben, automatische werden aktualisiert.
export function applyDays(days) {
  let n = 0;
  for (const [k, v] of Object.entries(days || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const d = dayOf(k), au = { ...(d.au || {}) }, p = {}, ok = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
    if (ok(v.steps, 1, 150000)) p.steps = v.steps; if (ok(v.act, 1, 12000)) p.act = v.act; if (ok(v.hrv, 3, 300)) p.hrv = v.hrv; if (ok(v.vo2, 10, 95)) p.vo2 = v.vo2; if (ok(v.ox, 60, 100)) p.ox = v.ox; if (ok(v.br, 5, 40)) p.br = v.br;
    if (v.sl && ok(v.sl.h, 1, 18)) { p.sl = v.sl; if (d.sleep == null || au.s) { p.sleep = Math.round(v.sl.h * 10) / 10; au.s = 1; } }
    if (ok(v.rhr, 28, 130) && (d.rhr == null || au.r)) { p.rhr = v.rhr; au.r = 1; }
    if (!Object.keys(p).length) continue; if (Object.keys(au).length) p.au = au;
    // Passende Gewohnheiten haken sich selbst ab
    for (const h of state.habits) { const a = h.n.match(/([\d.]+)\s*Schritte/i), b = h.n.match(/vor (\d{1,2})(?::(\d\d))? uhr ins bett/i); if (a && p.steps >= +a[1].replace(/\./g, '')) p.hab = { ...(p.hab || d.hab || {}), [h.id]: true }; if (b && p.sl) { const t = clock(p.sl.from), lim = +b[1] + (+b[2] || 0) / 60; if (t >= 18 && t < lim) p.hab = { ...(p.hab || d.hab || {}), [h.id]: true }; } }
    setDay(k, p); n++;
  }
  return n;
}
export async function takeIn(raw) {
  const H = link(), res = { days: applyDays(raw.days), weight: applyHealth({ weight: raw.weight }).weight, acts: 0 };
  const rows = (raw.workouts || []).filter((w) => !H.gone.some((t) => Math.abs(t - w.start) < 60000)).map((w) => { try { return fromWorkout(w); } catch { return null; } }).filter((r) => r && r.a && r.a.dur >= 120);
  if (rows.length) { const p = planImport(rows); res.acts = p.add.length; await commitImport(p, putTrack); }
  H.at = Date.now(); save(true); return res;
}
let busy = null;
// Beim ersten Mal ein ganzes Jahr, danach nur die letzten Tage. Uhren liefern manches erst später nach.
export function syncHealth({ force = false, now = Date.now() } = {}) {
  const H = link(); if (!isNative() || !H.on || (!force && H.at && now - H.at < 10 * 60000)) return Promise.resolve(null); if (busy) return busy;
  const days = H.at ? Math.min(400, Math.ceil((now - H.at) / DAY) + 4) : 400;
  busy = call('health', { days, since: now - days * DAY }).then((j) => (j ? takeIn(JSON.parse(j)) : null)).catch(() => null).finally(() => { busy = null; }); return busy;
}
export async function connectHealth() { if (!(await call('healthAsk'))) return null; const H = link(); H.on = true; H.at = null; save(true); return syncHealth({ force: true }); }
export const forget = (start) => { const H = link(); H.gone = [...H.gone, start].slice(-300); }; // gelöschte Läufe kommen nicht wieder

// ---------- Reihen ----------
export const METRICS = {
  sleep: { n: 'Schlaf', get: (d) => (d.sl ? d.sl.h : d.sleep), num: hm, up: 1 }, steps: { n: 'Schritte', get: (d) => d.steps, num: (v) => Math.round(v).toLocaleString(LOC()), up: 1 },
  rhr: { n: 'Ruhepuls', get: (d) => d.rhr, num: (v) => `${Math.round(v)}`, u: 'Schläge pro Minute', up: -1 }, hrv: { n: 'Herzvariabilität', get: (d) => d.hrv, num: (v) => `${Math.round(v)} ms`, up: 1 },
  vo2: { n: 'VO₂max', get: (d) => d.vo2, num: (v) => v.toLocaleString(LOC(), { maximumFractionDigits: 1 }), up: 1 }, act: { n: 'Aktive Energie', get: (d) => d.act, num: (v) => `${Math.round(v).toLocaleString(LOC())} kcal`, up: 1 },
  br: { n: 'Atemfrequenz', get: (d) => d.br, num: (v) => v.toLocaleString(LOC(), { maximumFractionDigits: 1 }), u: 'Atemzüge pro Minute' }, ox: { n: 'Sauerstoff', get: (d) => d.ox, num: (v) => `${Math.round(v)} %` },
};
export function hm(h) { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; }
export const series = (id) => { const g = METRICS[id].get; return Object.keys(state.day).sort().map((k) => ({ x: noon(k), y: g(state.day[k]), k })).filter((p) => p.y != null); };
const span = (id, from, to, today) => { const g = METRICS[id].get, o = []; for (let i = from; i < to; i++) { const v = g(dayOf(addDays(today, -i))); if (v != null) o.push(v); } return o; };
export const hasHealth = () => Object.values(state.day).some((d) => d.steps || d.sl || d.hrv);
export const clock = (ts) => { const d = new Date(ts); return d.getHours() + d.getMinutes() / 60; };
export const hhmm = (h) => { const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

// ---------- Schlafenszeit ----------
// Aufstehzeit aus deinen letzten vier Wochen, getrennt nach Arbeitstag und Wochenende. Fehlender Schlaf wird langsam aufgeholt.
export function bedtime(today = todayKey()) {
  const morgen = addDays(today, 1), we = (k) => [0, 6].includes(keyToDate(k).getDay()), N = Array.from({ length: 28 }, (_, i) => addDays(today, -i)).filter((k) => dayOf(k).sl), same = N.filter((k) => we(k) === we(morgen));
  const L = same.length >= 3 ? same : N; if (L.length < 3) return null;
  const wake = median(L.map((k) => clock(dayOf(k).sl.to))), last = span('sleep', 0, 7, today), debt = last.length >= 3 ? Math.max(0, sleepGoal() - mean(last)) : 0, extra = Math.min(0.75, debt * 0.5);
  // Höchstens eine Stunde früher als sonst: Mehr hält niemand durch
  const r5 = (h) => Math.round(h * 12) / 12, ideal = r5(wake - sleepGoal() - extra - 0.25), usual = mean(N.slice(0, 14).map((k) => { const c = clock(dayOf(k).sl.from); return c > 12 ? c - 24 : c; }));
  const step = usual - ideal > 1.1; return { at: step ? r5(usual - 1) : ideal, ideal, wake, extra, debt, step };
}

// ---------- Einordnung ----------
const de = (v, d = 1) => v.toLocaleString(LOC(), { maximumFractionDigits: d });
export function healthInsights(today = todayKey()) {
  const out = [], add = (lv, t, s) => out.push({ lv, t, s }), s7 = span('sleep', 0, 7, today), goal = sleepGoal();
  if (s7.length >= 4) { const m = mean(s7), short = s7.filter((v) => v < goal - 1).length; if (m >= goal - 0.25) add('strong', `Im Schnitt ${hm(m)} Schlaf`, 'Genau hier wachsen Muskeln und Ausdauer. Halt das.'); else if (m >= goal - 0.75) add('ok', `Im Schnitt ${hm(m)} Schlaf`, `Fast perfekt. Mit ${Math.round((goal - m) * 60)} Minuten mehr pro Nacht bist du genau bei deinem Schlafziel.`); else add(m < 6.5 ? 'bad' : 'warn', `Im Schnitt nur ${hm(m)} Schlaf`, `Dir fehlen pro Nacht ${hm(goal - m).replace('0 h ', '')}${/^0 h/.test(hm(goal - m)) ? ' Minuten' : ''}, ${short} von ${s7.length} Nächten waren deutlich zu kurz. 20 Minuten früher ins Bett sind der leichteste Anfang.`); }
  const beds = Array.from({ length: 14 }, (_, i) => dayOf(addDays(today, -i)).sl).filter(Boolean).map((x) => { const c = clock(x.from); return c < 12 ? c + 24 : c; });
  if (beds.length >= 7) { const v = sd(beds) * 60; if (v > 60) add('warn', `Deine Schlafenszeit schwankt um ${Math.round(v)} Minuten`, 'Eine feste Zeit hilft oft mehr als eine Stunde länger im Bett, weil dein Körper dann weiß, wann Nacht ist.'); else if (v <= 35) add('strong', 'Sehr regelmäßige Schlafenszeit', `Du gehst meist gegen ${hhmm(mean(beds))} Uhr ins Bett. Das zahlt sich aus.`); }
  const r7 = span('rhr', 0, 7, today), r30 = span('rhr', 7, 45, today);
  if (r7.length >= 3 && r30.length >= 10) { const d = mean(r7) - mean(r30); if (d >= 4) add('warn', `Ruhepuls ${de(d, 0)} Schläge über deinem Normalwert`, 'Das kommt oft von wenig Schlaf, Stress, viel Training oder einem Infekt. Nimm es zwei, drei Tage ruhiger. Bleibt es so oder fühlst du dich krank, lass es ärztlich abklären.'); else if (d <= -2) add('strong', `Ruhepuls ${de(-d, 0)} Schläge niedriger als zuvor`, 'Meist ein gutes Zeichen: Dein Herz schafft mit jedem Schlag mehr.'); }
  const h7 = span('hrv', 0, 7, today), h60 = span('hrv', 7, 67, today);
  if (h7.length >= 3 && h60.length >= 14) { const b = mean(h60), z = (mean(h7) - b) / (sd(h60) || 1); if (z < -0.75) add('warn', `HRV unter deinem Normalbereich (${de(mean(h7), 0)} statt ${de(b, 0)} ms)`, 'Dein Körper ist gerade stärker gefordert. Halt lockere Einheiten wirklich locker und schieb harte um einen Tag.'); else if (z > 0.75) add('strong', `HRV über deinem Normalbereich (${de(mean(h7), 0)} ms)`, 'Du erholst dich gut. Ein guter Moment für eine harte Einheit.'); else add('ok', `HRV im Normalbereich (${de(mean(h7), 0)} ms)`, 'Training und Erholung halten sich die Waage.'); }
  const st = span('steps', 1, 8, today); if (st.length >= 4) { const m = mean(st); add(m >= 8000 ? 'strong' : m >= 5000 ? 'ok' : 'warn', `${Math.round(m / 100) * 100 >= 1000 ? (Math.round(m / 100) * 100).toLocaleString(LOC()) : Math.round(m)} Schritte am Tag`, m >= 8000 ? 'Viel Bewegung im Alltag. Das hilft Herz, Erholung und Gewicht.' : m >= 5000 ? 'Solide. Ein Spaziergang von 20 Minuten bringt etwa 2.000 Schritte mehr.' : 'Viel Sitzen bremst die Erholung. Ein Spaziergang nach dem Essen ist der einfachste Anfang.'); }
  // Schlaf und Laufen: Tempo bei gleichem Puls nach guten und kurzen Nächten
  const R = runs().slice(-60).map((a) => ({ p: refPace(a), s: METRICS.sleep.get(dayOf(todayKey(new Date(a.start)))) })).filter((x) => x.p && x.s), g = R.filter((x) => x.s >= 7).map((x) => x.p), b = R.filter((x) => x.s < 6.5).map((x) => x.p);
  if (g.length >= 4 && b.length >= 4) { const d = mean(b) - mean(g); if (d >= 5) add('ok', `Nach guten Nächten läufst du ${Math.round(d)} s/km schneller`, `Verglichen bei gleichem Puls: ${g.length} Läufe nach mindestens 7 Stunden Schlaf, ${b.length} nach weniger als 6,5.`); }
  const V = series('vo2').filter((p) => p.x > noon(today) - 120 * DAY); if (V.length >= 3) { const d = V.at(-1).y - V[0].y; if (Math.abs(d) >= 1) add(d > 0 ? 'strong' : 'ok', `VO₂max ${d > 0 ? 'gestiegen' : 'gesunken'} auf ${de(V.at(-1).y)}`, d > 0 ? 'Dein Motor wird größer. Intervalle wie 4 × 4 und ruhige Kilometer wirken.' : 'Uhren schätzen diesen Wert nur. Nach einer Pause ist das normal und kommt schnell zurück.'); }
  const W = { bad: 0, warn: 1, strong: 2, ok: 3 }; return out.sort((a, c) => W[a.lv] - W[c.lv]);
}
export const nightOf = (k = todayKey()) => { for (let i = 0; i < 3; i++) { const d = dayOf(addDays(k, -i)); if (d.sl) return { ...d.sl, ago: i }; } return null; };
