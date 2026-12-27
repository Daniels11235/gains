// Plan-Check: bewertet die Woche aus Krafttraining und Laufen nach festen, nachvollziehbaren Regeln.
// Reine Logik ohne KI und ohne Netz. Jeder Hinweis nennt den Grund und, wenn möglich, eine Änderung zum Antippen.
import { LOC } from './i18n.js';
import { state } from './store.js';
import { getEx, MUSCLES } from './data.js';
import { gymDays, sessionOn } from './runplan.js';
import { recommendFor } from './strength.js';
import { canDo } from './planner.js';
import { addDays, todayKey } from './util.js';
import { mod } from './privacy.js';

const G = [['Brust', ['chest'], 8], ['Rücken', ['lats', 'midback'], 10], ['Schultern', ['shoulders'], 8], ['Bizeps', ['biceps'], 6], ['Trizeps', ['triceps'], 6], ['Quadrizeps', ['quads'], 8], ['Beinbeuger', ['hamstrings'], 6], ['Gesäß', ['glutes'], 4], ['Waden', ['calves'], 6], ['Bauch', ['abs'], 4]];
const LEG = ['quads', 'hamstrings', 'glutes', 'calves'], n1 = (v) => (Math.round(v * 2) / 2).toLocaleString(LOC()), nSets = (it) => (Array.isArray(it.sets) ? it.sets.length : it.sets) || 0;
const WD = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

// Geplante Sätze pro Woche je Muskelgruppe. Hauptmuskel zählt ganz, Nebenmuskel halb.
export function plannedSets(plans = state.plans, days = gymDays().length || state.profile.days || 0) {
  const f = plans.length ? days / plans.length : 0, out = Object.fromEntries(G.map(([n]) => [n, { sets: 0, hits: 0 }]));
  for (const p of plans) {
    const hit = new Set();
    for (const it of p.items) { const e = getEx(it.exId), s = nSets(it); if (e.c && e.c !== 'str') continue; for (const [n, m] of G) { if ((e.p || []).some((x) => m.includes(x))) { out[n].sets += s * f; hit.add(n); } else if ((e.s || []).some((x) => m.includes(x))) out[n].sets += s * f * 0.5; } }
    for (const n of hit) out[n].hits += f;
  }
  return G.map(([n, m, min]) => ({ n, m, min, sets: out[n].sets, hits: out[n].hits, lv: out[n].sets < min * 0.5 ? 'bad' : out[n].sets < min ? 'warn' : out[n].sets > 24 ? 'warn' : 'ok' }));
}

// Übungsvorschlag, der mit den eigenen Geräten geht und noch nicht im Plan steht
function suggest(m, plans) { const have = new Set(plans.flatMap((p) => p.items.map((i) => i.exId))); return recommendFor(m, 20).find((e) => !have.has(e.id) && canDo(e)) || null; }

const why = (n, runs) => ({ Waden: runs ? 'Beim Laufen arbeiten deine Waden am meisten, starke Waden schützen Schienbein und Achillessehne. ' : 'Sie tragen dich den ganzen Tag und wachsen nur mit eigenem Training. ', Bauch: runs ? 'Ein stabiler Rumpf hält dich beim Laufen aufrecht, wenn die Beine müde werden. ' : 'Ein stabiler Rumpf schützt den Rücken bei allen schweren Übungen. ', 'Gesäß': runs ? 'Das Gesäß ist der Motor beim Laufen, vor allem bergauf. ' : 'Der stärkste Muskel im Körper entlastet Knie und unteren Rücken. ', Beinbeuger: 'Er ist der Gegenspieler zum Oberschenkel und beugt Zerrungen vor. ', 'Rücken': 'Er hält die Schultern hinten und gleicht viel Sitzen aus. ' }[n] || '');
export function planCheck(plans = state.plans, today = todayKey()) {
  const out = [], add = (lv, t, s, fix = null) => out.push({ lv, t, s, fix }), days = gymDays(), nd = days.length || state.profile.days || 0;
  const V = plans.length && nd ? plannedSets(plans, nd) : [];
  if (mod('train') && V.length) {
    const small = [...plans].sort((a, b) => a.items.reduce((x, i) => x + nSets(i), 0) - b.items.reduce((x, i) => x + nSets(i), 0))[0], runs = mod('run') && (state.week.run || []).length > 0;
    const miss = V.filter((v) => v.sets < v.min * 0.5);
    for (const v of miss) { const e = suggest(v.m[0], plans); add(v.sets ? 'warn' : 'bad', v.sets ? `${v.n}: nur ${n1(v.sets)} ${v.sets < 1.25 ? 'Satz' : 'Sätze'} pro Woche` : `${v.n} fehlt im Plan`, `${why(v.n, runs)}Schon ${Math.round(v.min / 2)} bis ${v.min} Sätze pro Woche machen viel aus.`, e ? { plan: small.id, ex: e.id, sets: 3, t: `${e.n.split(' – ')[0]} zu „${small.name}“` } : null); }
    const low = V.filter((v) => v.sets >= v.min * 0.5 && v.sets < v.min); if (low.length) add('ok', `${low.map((v) => v.n).join(', ').replace(/, ([^,]*)$/, ' und $1')}: genug zum Halten`, `Mit ${low.map((v) => n1(v.sets)).join(' / ')} Sätzen pro Woche hältst du dein Niveau. Willst du dort wachsen, häng je einen Satz an.`);
    const hi = V.filter((v) => v.sets > 24); if (hi.length) add('warn', `${hi.map((v) => v.n).join(', ')}: sehr viel Volumen`, 'Über 20 bis 24 Sätze pro Woche bringen den meisten kaum mehr Muskeln, kosten aber Erholung. Streich zuerst die Übung, die du am wenigsten merkst.');
    const once = V.filter((v) => v.sets >= v.min && v.hits < 1.5 && ['Brust', 'Rücken', 'Schultern', 'Quadrizeps'].includes(v.n)); if (once.length && nd >= 3) add('warn', `${once.map((v) => v.n).join(', ')} nur einmal pro Woche`, 'Verteil die Sätze auf zwei Tage. Du bist dann frischer, und jeder Satz bringt mehr.');
    const s = (k) => V.find((v) => v.n === k).sets, push = s('Brust'), pull = s('Rücken'); if (push > pull * 1.4 && push > 6) add('warn', 'Mehr Drücken als Ziehen', `Brust ${n1(push)} Sätze, Rücken ${n1(pull)}. Für gesunde Schultern sollte Ziehen mindestens gleichauf sein.`);
    const long = plans.filter((p) => p.items.reduce((a, i) => a + nSets(i), 0) > 26); if (long.length) add('warn', `„${long[0].name}“ ist sehr lang`, 'Mehr als 25 Arbeitssätze in einer Einheit: Die letzten macht man meist müde und unsauber. Lieber auf einen weiteren Tag verteilen.');
    if (!miss.length && !hi.length) add('strong', 'Alle großen Muskeln sind dabei', `${nd} Krafttage pro Woche, jede Gruppe bekommt genug Reiz.`);
  }
  if (mod('train') && mod('run') && state.run.plan && V.length) {
    const legs = plans.some((p) => p.items.reduce((a, it) => a + ((getEx(it.exId).p || []).some((m) => LEG.includes(m)) ? nSets(it) : 0), 0) >= 4), hard = [];
    for (let i = 0; i < 7; i++) { const x = sessionOn(addDays(today, i)); if (x && ['long', 'interval', 'tempo', 'test'].includes(x.type)) { const wd = (new Date(addDays(today, i) + 'T12:00').getDay() + 6) % 7; if (days.includes((wd + 6) % 7)) hard.push([WD[(wd + 6) % 7], x]); } }
    if (legs && hard.length) { const [d, x] = hard.find(([, y]) => y.type === 'long') || hard[0]; add('ok', `${d}: Beine leichter nehmen`, `Am Tag danach steht „${x.n}“ an. Lass bei Beinpresse und Beinstrecker einen Satz weg, dann laufen sich die Kilometer besser.`); }
    if ((state.week.run || []).length + nd >= 7) add('warn', 'Kein freier Tag in der Woche', 'Muskeln und Ausdauer wachsen in der Pause. Leg Kraft und Lauf einmal auf denselben Tag, dann bleibt einer frei.');
  }
  const W = { bad: 0, warn: 1, ok: 2, strong: 3 }; out.sort((a, b) => W[a.lv] - W[b.lv]);
  const bad = out.filter((x) => x.lv === 'bad' || x.lv === 'warn').length;
  return { list: out, sets: V, verdict: !out.length ? null : bad === 0 ? 'Dein Plan passt' : bad === 1 ? 'Guter Plan mit einem Tipp' : bad <= 3 ? `Solider Plan, ${bad} Tipps` : `Da geht noch was, ${bad} Tipps` };
}
export const applyFix = (f) => { const p = state.plans.find((x) => x.id === f.plan); if (!p) return false; p.items.push({ id: 'i' + Math.random().toString(36).slice(2, 9), exId: f.ex, sets: f.sets }); return true; };
export const muscleName = (m) => MUSCLES[m] || m;
