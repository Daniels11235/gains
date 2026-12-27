// Coach: Plan-Check nach festen Regeln, dazu auf Wunsch eine KI.
// Auf dem iPhone antwortet Apples KI direkt auf dem Gerät. Sonst baut die App einen Text, den du selbst in deine KI kopierst.
import { LOC, lang, tr } from './i18n.js';
import { state, save } from './store.js';
import { planCheck, plannedSets, applyFix } from './plancheck.js';
import { planText, findExercise } from './plantext.js';
import { textPlanSheet, copyText } from './planimport.js';
import { insights, fitness, predict, weeksKm, zoneTime, hrMax, goalCheck, distName, fmtTime } from './run.js';
import { nextSession, matchPlan, gymDays, sessionOn, describe } from './runplan.js';
import { getEx, lastInfo } from './data.js';
import { readiness, pauseOn } from './recovery.js';
import { healthInsights, bedtime, hhmm, hasHealth } from './health.js';
import { goalOf } from './goals.js';
import { goalFor, sumVals } from './nutrition.js';
import { aiState, askAI } from './native.js';
import { mod } from './privacy.js';
import { rw, IC } from './ui.js';
import { $, $$, html, raw, esc, sheet, toast, todayKey, addDays } from './util.js';

const DAY = 864e5, WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], days = (l) => (l || []).map((d) => WD[d]).join(', ') || 'keine festen Tage';
const dot = (lv) => raw(`<span class="dot lv-${lv}"></span>`), de = (v, d = 1) => v.toLocaleString(LOC(), { maximumFractionDigits: d });

// Geprüfte Ergebnisse der App. Die KI soll sie erklären, nicht neu rechnen.
export function findings() {
  const L = planCheck().list.map((x) => `- ${tr(x.t)}. ${tr(x.s)}`), gc = mod('run') && state.run.goal && !state.run.goal.base ? goalCheck() : null;
  if (gc && gc.verdict) L.unshift(`- Laufziel ${distName(state.run.goal.dist)}${state.run.goal.time ? ` in ${fmtTime(state.run.goal.time)}` : ''}: ${tr(gc.verdict).toUpperCase()}. ${gc.text} Heute möglich wären ${fmtTime(gc.pr.t)}${gc.then ? `, bis zum Rennen voraussichtlich ${fmtTime(gc.then)}` : ''}.`);
  if (mod('run')) L.push(...insights().slice(0, 4).map((x) => `- ${tr(x.t)}. ${tr(x.s)}`));
  const r = mod('day') ? readiness() : null; if (r) L.push(`- Tagesform heute: ${r.score} von 100, ${r.t}. ${r.s}`);
  return tr(L.join('\n'));
}
// ---------- Zusammenfassung für die KI: nur Zahlen, die für die Frage zählen, nie der Name ----------
export function summary({ body = false } = {}) {
  const L = [], now = Date.now(), P = state.profile, W4 = state.workouts.filter((w) => !w.baseline && now - w.start < 28 * DAY);
  if (P.goal) L.push(`Ziel: ${goalOf(P.goal).name}${P.exp ? `, Erfahrung: ${{ new: 'Anfang', mid: 'mittel', pro: 'fortgeschritten' }[P.exp] || P.exp}` : ''}`);
  if (mod('train') && state.plans.length) {
    const g = gymDays(); L.push(`Krafttraining ${g.length || P.days || 0}-mal pro Woche: ${days(g)}. Pläne im Wechsel:`, planText(state.plans.slice(0, 6)));
    L.push('Geplante Sätze pro Woche: ' + plannedSets().map((v) => `${v.n} ${de(v.sets)}`).join(', '), `Tatsächlich in den letzten 4 Wochen: ${W4.length} Krafteinheiten`);
  }
  if (mod('run')) {
    const G = state.run.goal, fit = fitness(), wk = weeksKm(5).slice(0, -1), z = zoneTime(state.activities.filter((a) => a.sport === 'run' && now - a.start < 28 * DAY)), sum = z.reduce((a, b) => a + b, 0);
    L.push(`Laufen ${(state.week.run || []).length}-mal pro Woche: ${days(state.week.run)}${state.week.long != null ? `, langer Lauf ${WD[state.week.long]}` : ''}`);
    if (G && !G.base) { const p = fit ? predict(G.dist, { up: G.up || 0 }) : null; L.push(`Laufziel: ${distName(G.dist)}${G.date ? ` am ${G.date}` : ''}${G.time ? `, Zielzeit ${fmtTime(G.time)}` : ''}${G.up ? `, ${G.up} Höhenmeter` : ''}${p ? `, laut App heute möglich: ${fmtTime(p.t)}` : ''}`); }
    if (wk.some((w) => w.km)) L.push(`Kilometer der letzten 4 Wochen: ${wk.map((w) => de(w.km)).join(', ')}${sum > 3600 ? `, davon ${Math.round(((z[0] + z[1]) / sum) * 100)} % locker` : ''}${(hrMax() || {}).v ? `, Maximalpuls ${hrMax().v}` : ''}`);
    const n = state.run.plan ? nextSession(todayKey(), state.run.plan, matchPlan()) : null; if (n) L.push(`Nächste Laufeinheit: ${n.n}, ${de(n.km)} km am ${n.d}`);
  }
  const pause = pauseOn(); if (pause) L.push(`Gerade Trainingspause: ${pause.why || 'ohne Grund'}`);
  if (body) {
    const w = state.bodyweight.at(-1); if (w) L.push(`Körper: ${de(w.kg)} kg${P.height ? `, ${P.height} cm` : ''}`);
    const D = Array.from({ length: 7 }, (_, i) => addDays(todayKey(), -i - 1)), sl = D.map((k) => (state.day[k] || {}).sleep).filter(Boolean), fd = D.map((k) => sumVals(state.food.log[k] || [])).filter((v) => v.kcal > 500), g = goalFor(todayKey());
    const hi = healthInsights(); if (hi.length) L.push('Aus der Uhr: ' + hi.map((x) => x.t).join('; '));
    if (sl.length) L.push(`Schlaf im Schnitt: ${de(sl.reduce((a, b) => a + b, 0) / sl.length)} Stunden`); if (fd.length > 2) L.push(`Essen im Schnitt: ${Math.round(fd.reduce((a, v) => a + v.kcal, 0) / fd.length)} kcal, ${Math.round(fd.reduce((a, v) => a + v.p, 0) / fd.length)} g Protein (Ziel ${Math.round(g.kcal)} kcal, ${Math.round(g.p)} g)`);
  }
  return tr(L.join('\n'));
}
const ROLE = 'Du bist der Trainer in einer Fitness-App. Die Fakten unten sind geprüft und stimmen. Beantworte genau die gestellte Frage: zuerst dein Urteil in einem Satz, danach höchstens drei Stichpunkte mit konkreten Schritten und kurzem Grund. Regeln: Widersprich keinem Fakt. Ist ein Ziel zu ehrgeizig, sag das klar und freundlich. Nenne nur Zahlen, die unten stehen, und rechne nichts selbst. Zähl nicht alles auf, wähl das Wichtigste aus. Beantworten die Fakten die Frage nicht, schreib nur: „Das kann ich aus deinen Daten nicht sagen.“ Duze, einfache kurze Sätze, höchstens 80 Wörter.';
// Bei Schmerzen und Krankheit antwortet die App selbst, nie die KI
const HURT = /\bpain|hurts?\b|\bache|injur|\bsick\b|fever|dizz|swollen|schmerz|tut .*weh|weh ?tut|verletz|entzünd|gerissen|gebroch|krank|fieber|schwindel|herzstolper|atemnot|operation/i;
const HURT_T = 'Damit gehst du bitte zu einer Ärztin, einem Arzt oder in die Physiotherapie. Eine App kann das nicht beurteilen.\n\n- Lass die Übung oder das Laufen weg, solange es wehtut.\n- Trag unter dem Plus eine **Pause** ein. Deine Serie bleibt dann erhalten, und der Laufplan passt sich an.\n- Bei Druck in der Brust, Atemnot oder Ohnmacht: sofort **112**.';
// Nur Fakten, die zur Frage gehören. Ein kleines Modell antwortet mit wenig Kontext deutlich besser.
export function facts(q) {
  const t = q.toLowerCase(), F = [], C = planCheck().list, gc = mod('run') && state.run.goal && !state.run.goal.base ? goalCheck() : null, line = (x) => `- ${tr(x.t)}. ${tr(x.s)}`;
  const both = /zusammen|woche|beides|kombin|passen|together|both|week/.test(t), run = both || /\brun|pace|race|goal|heart|lauf|läuf|renn|marathon|tempo|puls|interval|4 ?x ?4|kilomet|\bkm\b|ziel|ausdauer/.test(t), food = /\beat|food|calor|weight|diet|lose|ess|iss|kcal|kalor|protein|eiwei|gewicht|abnehm|zunehm|ernähr/.test(t), day = /today|tomorrow|sleep|tired|recover|ready|heute|morgen|schlaf|müde|erhol|form\b|bereit/.test(t), first = /first|change|improve|\btip|zuerst|ändern|verbesser|tipp|wichtig/.test(t);
  const ex = findExercise(q.replace(/[?!.,]/g, ' ').replace(/\b(how|many|much|can|do|is|my|the|a|for|what|are|i|wie|viele?|schaffe|ich|kann|was|ist|mein|meine|meinen|beim?|soll|gut|für|den|die|das|plan|laufen|kraft|bewerte|passen|und|zusammen|zuerst|ändern|heute|mache)\b/gi, ' ')), gym = first || both || /strength|exercise|\bsets?\b|muscle|lift|plan|kraft|übung|s[äa]tz|muskel|gym|train/.test(t) || (!run && !food && !day && !ex);
  if (ex && ex.sure && !first) { const L = lastInfo(ex.id), S = L && L.sets ? L.sets.filter((x) => !x.warm && x.r) : []; F.push(S.length ? `- ${getEx(ex.id).n}, zuletzt am ${todayKey(new Date(L.start || L.date || Date.now()))}: ${S.map((x) => `${x.w ? de(x.w, 2) + ' kg × ' : ''}${x.r}`).join(', ')}` : `- ${getEx(ex.id).n}: noch nie eingetragen, also gibt es dazu keine Werte.`); }
  if (run && gc && gc.verdict) F.push(`- Laufziel ${distName(state.run.goal.dist)}${state.run.goal.time ? ` in ${fmtTime(state.run.goal.time)}` : ''}: ${gc.verdict}. ${gc.text} Heute möglich: ${fmtTime(gc.pr.t)}${gc.then ? `. Bis zum Rennen voraussichtlich: ${fmtTime(gc.then)}` : ''}.`);
  if (gym) F.push(...C.filter((x) => both || !/leichter nehmen|freier Tag/.test(x.t)).slice(0, first ? 2 : 4).map(line), ...(first ? [] : [`- Kraft ${gymDays().length}-mal pro Woche: ${days(gymDays())}. Pläne: ${state.plans.slice(0, 6).map((p) => p.name).join(', ') || 'keine'}`]));
  if (run) F.push(`- Laufen ${(state.week.run || []).length}-mal pro Woche: ${days(state.week.run)}`, ...insights().slice(0, first || both ? 2 : 3).map(line));
  if (day) { const k = todayKey(), x = sessionOn(k), rd = mod('day') ? readiness() : null, g = gymDays().includes((new Date().getDay() + 6) % 7), done = state.workouts.some((w) => !w.baseline && todayKey(new Date(w.start)) === k), ran = state.activities.find((a) => todayKey(new Date(a.start)) === k); if (rd) F.push(`- Tagesform: ${rd.score} von 100, ${rd.t}. ${rd.s}`); F.push(`- Heute geplant: ${[x ? `${x.n}, ${de(x.km)} km` : '', g ? 'Krafttraining' : ''].filter(Boolean).join(' und ') || 'nichts, heute ist Ruhetag'}`); if (done || ran) F.push(`- Heute schon erledigt: ${[done ? 'Krafttraining' : '', ran ? ran.name || 'ein Lauf' : ''].filter(Boolean).join(' und ')}`); }
  if (/sleep|heart|steps|health|tired|recover|schlaf|puls|hrv|schritt|erhol|gesund|müde|vo2/.test(t) && mod('day')) F.push(...healthInsights().slice(0, 4).map(line));
  if (food && mod('food')) { const g = goalFor(todayKey()), v = sumVals(state.food.log[todayKey()] || []), w = state.bodyweight.at(-1); F.push(`- Ziel pro Tag: ${Math.round(g.kcal)} kcal und ${Math.round(g.p)} g Protein. Heute bisher: ${Math.round(v.kcal)} kcal und ${Math.round(v.p)} g Protein`); if (w) F.push(`- Gewicht: ${de(w.kg)} kg`); if (state.profile.goal) F.push(`- Körperziel: ${goalOf(state.profile.goal).name}`); }
  return tr(F.join('\n'));
}
// ---------- Die häufigsten Fragen beantwortet die App selbst: sofort, nachvollziehbar, auf jedem Gerät ----------
const ASK = [['today', 'Was steht heute an?'], ['first', 'Was zuerst ändern?'], ['goal', 'Schaffe ich mein Ziel?'], ['both', 'Kraft und Laufen zusammen?'], ['sleep', 'Wie erhole ich mich?']], RATE = 'Bewerte meinen Trainingsplan';
const RANK = { bad: 0, warn: 1, ok: 2, strong: 3 }, bySev = (l) => [...l].sort((a, b) => RANK[a.lv] - RANK[b.lv]);
export const askable = () => ASK.filter(([k]) => (k === 'sleep' ? mod('day') && hasHealth() : k === 'both' ? mod('train') && mod('run') && gymDays().length && (state.week.run || []).length : k === 'goal' ? mod('run') && state.run.goal && !state.run.goal.base : true));
export function answer(k) {
  const P = planCheck().list, R = mod('run') ? insights() : [];
  if (k === 'first') { const L = bySev([...P, ...R]).filter((x) => RANK[x.lv] < 2).slice(0, 2); return L.length ? { t: `Fang hiermit an: ${L[0].t}`, l: [{ ...L[0], t: 'Warum' }, ...(L[1] ? [{ ...L[1], t: `Danach: ${L[1].t}` }] : [])] } : { t: 'Gerade nichts. Mach genau so weiter.', l: [{ lv: 'strong', t: 'Dranbleiben schlägt Umbauen', s: 'Bleib mindestens acht Wochen bei einem Plan, bevor du etwas änderst. So siehst du, was wirkt.' }] }; }
  if (k === 'sleep') { const H = healthInsights(), b = bedtime(), w = H.filter((x) => RANK[x.lv] < 2); return { t: !H.length ? 'Noch zu wenig Nächte' : !w.length ? 'Du erholst dich gut' : w.length === 1 ? 'Gut, mit einer Baustelle' : 'Deine Erholung hinkt hinterher', l: [...H.slice(0, 3), ...(b ? [{ lv: 'ok', t: `Heute um ${hhmm(b.at)} Uhr ins Bett`, s: b.step ? `Das ist eine Stunde früher als sonst. Auf Dauer wäre ${hhmm(b.ideal)} Uhr ideal.` : `Dann schaffst du bis ${hhmm(b.wake)} dein Schlafziel${b.extra > 0.1 ? ' und holst etwas auf' : ''}.` }] : [])] }; }
  if (k === 'both') {
    const g = gymDays(), w = state.week.run || [], same = g.filter((x) => w.includes(x)), free = 7 - new Set([...g, ...w]).size, L = P.filter((x) => /leichter nehmen/.test(x.t));
    L.unshift(same.length ? { lv: 'ok', t: `Am ${days(same)} liegt beides`, s: 'Mach zuerst, was dir wichtiger ist, und lass wenn möglich sechs Stunden dazwischen. Nach harten Intervallen besser keine schweren Beine.' } : { lv: 'strong', t: 'Kraft und Laufen liegen auf getrennten Tagen', s: 'So ist jede Einheit frisch. Besser geht es kaum.' });
    L.push(free ? { lv: 'strong', t: `${free === 1 ? 'Ein freier Tag' : `${free} freie Tage`} pro Woche`, s: 'Genug Zeit, damit Muskeln und Sehnen aufholen.' } : { lv: 'warn', t: 'Kein freier Tag', s: 'Leg Kraft und Lauf einmal auf denselben Tag, dann bleibt einer zum Erholen.' });
    return { t: free ? 'Ja, das passt zusammen' : 'Fast, dir fehlt ein freier Tag', l: L };
  }
  if (k === 'goal') {
    const c = goalCheck(), g = state.run.goal; if (!c || !c.pr) return { t: 'Das zeigt sich nach deinen ersten Läufen', l: [{ lv: 'ok', t: 'Noch zu wenig Daten', s: 'Trag zwei oder drei Läufe ein oder importier sie, dann rechnet die App deine Zielzeit aus.' }] };
    const L = [{ lv: c.lv || 'ok', t: `Heute möglich: ${fmtTime(c.pr.t)}`, s: c.then ? `Bis zum Rennen kommst du mit dem Plan voraussichtlich auf ${fmtTime(c.then)}. Dein Ziel ist ${fmtTime(g.time)}.` : 'Geschätzt aus deinen letzten Läufen.' }], h = R.find((x) => RANK[x.lv] < 2); if (h) L.push({ ...h, t: `Größter Hebel: ${h.t}` }); return { t: c.verdict || distName(g.dist), s: c.text, l: L };
  }
  const k0 = todayKey(), rd = mod('day') ? readiness() : null, x = mod('run') ? sessionOn(k0) : null, g = mod('train') && gymDays().includes((new Date().getDay() + 6) % 7), dG = state.workouts.some((w) => !w.baseline && todayKey(new Date(w.start)) === k0), ran = state.activities.find((a) => todayKey(new Date(a.start)) === k0), L = [], ps = pauseOn();
  if (ps) return { t: 'Heute ist Pause', l: [{ lv: 'ok', t: ps.why || 'Trainingspause', s: 'Deine Serie bleibt erhalten. Steig danach mit einer lockeren Einheit wieder ein.' }] };
  if (x) { const d = describe(x); L.push(ran ? { lv: 'strong', t: `${x.n} ist geschafft`, s: 'Stark. Trink genug und iss etwas mit Protein.' } : { lv: 'ok', t: `${x.n}, ${de(x.km)} km`, s: d.steps.join('. ').replace(/\.\./g, '.') + '.' }); } else if (ran) L.push({ lv: 'strong', t: `${ran.name || 'Dein Lauf'} ist geschafft`, s: 'Zählt voll, auch ungeplant.' });
  if (g || dG) L.push(dG ? { lv: 'strong', t: 'Krafttraining ist geschafft', s: 'Jetzt zählt Essen und Schlaf.' } : { lv: 'ok', t: 'Krafttraining', s: `Dein nächster Plan wartet auf der Seite Kraft.` });
  if (rd) L.push({ lv: rd.lv, t: `Tagesform ${rd.score} von 100`, s: rd.s }); else if (mod('day')) L.push({ lv: 'ok', t: 'Tages-Check fehlt noch', s: 'Drei Tipps auf „Heute“, dann weißt du, wie viel heute drin ist.' });
  const open = (x && !ran) || (g && !dG); return { t: open ? (rd && rd.lv === 'bad' ? 'Heute lieber ruhig machen' : 'Heute steht etwas an') : L.some((y) => /geschafft/.test(y.t)) ? 'Für heute bist du fertig' : 'Heute ist Ruhetag', l: L };
}
export const mdLite = (t) => esc(t).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#+\s*/, '')).map((l) => (/^([-•*]|\d+[.)])\s+/.test(l) ? `<li>${l.replace(/^([-•*]|\d+[.)])\s+/, '')}</li>` : `<p>${l}</p>`)).join('').replace(/(<li>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`);

// ---------- Text für eine andere KI ----------
export function exportSheet(go, q = tr(RATE)) {
  let body = false;
  const text = () => `${q.trim() || tr(RATE)}\n\n${tr(`Meine Trainingsdaten:\n${summary({ body })}\n\nDas sagt meine App dazu:\n${findings()}\n\nSei ehrlich und begründe kurz. Wenn du einen neuen Kraftplan vorschlägst, schreib ihn genau so, dann kann ich ihn in meine App übernehmen:\nName des Plans:\n- 3x8-12 Übung\n- 3x10-15 Übung`)}`;
  const s = sheet(html`<div class="pad"><h3>Mit deiner KI besprechen</h3><p class="muted" style="line-height:1.5">Kopier diesen Text und füg ihn in ChatGPT, Claude oder Gemini ein. Verschickt wird nur, was du selbst einfügst.</p>
    <div class="field mt"><label>Deine Frage</label><input class="inp" id="ce-q" value="${tr(q)}" maxlength="160"></div>
    <label class="li"><div class="meta"><div class="name">Gewicht, Schlaf und Essen dazu</div><div class="sub">Macht die Antwort genauer</div></div><input type="checkbox" class="switch" id="ce-b"></label>
    <pre class="ce-t" id="ce-t" tabindex="0"></pre><button class="btn primary block" id="ce-c">Text kopieren</button><button class="btn block" id="ce-p" style="margin-top:10px">Antwort mit neuem Plan einfügen</button></div>`);
  const draw = () => { $('#ce-t', s).textContent = text(); }; draw();
  $('#ce-q', s).oninput = (e) => { q = e.target.value; draw(); }; $('#ce-b', s).onchange = (e) => { body = e.target.checked; draw(); };
  $('#ce-c', s).onclick = () => copyText(text(), 'Kopiert. Jetzt in deiner KI einfügen.'); $('#ce-p', s).onclick = () => { s.close(); textPlanSheet(go); };
}

export function render(el, go) {
  const C = planCheck(), R = mod('run') ? insights().slice(0, 3) : [], max = Math.max(12, ...C.sets.map((v) => v.sets)), gc = mod('run') && state.run.goal && !state.run.goal.base ? goalCheck() : null;
  el.innerHTML = String(html`<div class="top"><button class="iconbtn" id="co-back" aria-label="Zurück">${raw('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</button><div class="title-s">Coach</div><div style="width:44px"></div></div>
    <h1 class="mt">${C.verdict || 'Leg los, dann schaue ich drauf'}</h1>
    <p class="muted" style="margin:4px 0 14px;line-height:1.45">${C.list.length ? 'Geprüft wird deine ganze Woche: Kraft, Laufen und Erholung.' : 'Sobald du einen Trainingsplan hast, prüft die App deine ganze Woche.'}</p>
    ${C.list.map((x, i) => html`<div class="insight">${dot(x.lv)}<span><b>${x.t}</b><br><span class="muted small">${x.s}</span>${x.fix ? html`<br><button class="chip co-fix" data-fix="${i}">+ ${x.fix.t}</button>` : ''}</span></div>`)}
    ${!C.sets.length && mod('train') ? html`<button class="btn primary block mt" id="co-plan">Plan aus Text einfügen</button>` : ''}
    <div id="co-ai"></div>
    ${C.sets.length ? html`<h2>Geplante Sätze pro Woche</h2><div class="co-bars">${C.sets.map((v) => html`<div class="co-b" role="img" aria-label="${v.n}: ${de(v.sets)} Sätze, sinnvoll ab ${v.min}"><span>${v.n}</span><div><i class="${v.lv}" style="width:${Math.min(100, (v.sets / max) * 100).toFixed(1)}%"></i><u style="left:${((v.min / max) * 100).toFixed(1)}%"></u></div><b>${de(v.sets)}</b></div>`)}</div><p class="dim small" style="margin:10px 2px 0">Der Strich zeigt, ab wann ein Muskel gut wächst. Mitarbeitende Muskeln zählen halb.</p>` : ''}
    ${R.length ? html`<h2>Beim Laufen</h2>${gc && gc.verdict ? html`<div class="insight">${dot(gc.lv)}<span><b>Laufziel: ${gc.verdict}</b><br><span class="muted small">${gc.text}</span></span></div>` : ''}${R.map((x) => html`<div class="insight">${dot(x.lv)}<span><b>${x.t}</b><br><span class="muted small">${x.s}</span></span></div>`)}${rw({ i: IC.chart, t: 'Ganze Auswertung', a: 'data-go="/run/stats"' })}` : ''}`);
  $('#co-back').onclick = () => (history.length > 1 ? history.back() : go('/today'));
  $$('[data-fix]', el).forEach((b) => b.onclick = () => { if (applyFix(C.list[+b.dataset.fix].fix)) { save(); toast('Ist jetzt in deinem Plan'); render(el, go); } });
  const p = $('#co-plan'); if (p) p.onclick = () => textPlanSheet(go);
  $$('[data-go]', el).forEach((b) => b.onclick = () => go(b.dataset.go)); ai($('#co-ai'), go);
}

const card = (q, body) => String(html`<div class="co-card"><b>${q}</b><div class="co-t">${raw(body)}</div></div>`);
const points = (l) => l.map((x) => String(html`<div class="insight">${dot(x.lv)}<span><b>${x.t}</b><br><span class="muted small">${x.s}</span></span></div>`)).join('');
async function ai(box, go) {
  box.innerHTML = String(html`<h2>Frag den Coach</h2><div class="chips wrap">${askable().map(([k, q]) => html`<button class="chip" data-k="${k}">${q}</button>`)}</div>
    <form class="co-ask" id="co-f" hidden><input class="inp" id="co-q" placeholder="Eigene Frage" maxlength="200" enterkeyhint="send" autocomplete="off"><button class="btn primary small">Fragen</button></form>
    <p class="dim small" id="co-st" style="margin:10px 2px 0;line-height:1.45" hidden></p><div id="co-a" aria-live="polite"></div>
    ${rw({ i: IC.chat, t: 'ChatGPT, Claude oder Gemini fragen', s: 'Mit deinen Daten als fertigem Text', a: 'id="co-x"' })}`);
  const A = $('#co-a', box), st = $('#co-st', box);
  $$('[data-k]', box).forEach((b) => b.onclick = () => { $$('[data-k]', box).forEach((x) => x.classList.toggle('on', x === b)); const r = answer(b.dataset.k); A.innerHTML = card(r.t, (r.s ? String(html`<p class="muted small">${r.s}</p>`) : '') + points(r.l)); });
  $('#co-x', box).onclick = () => exportSheet(go, $('#co-q', box).value || tr(RATE));
  const s = await aiState(); if (!box.isConnected || s === 'no') return;
  st.hidden = false; st.textContent = s === 'ready' ? 'Eigene Fragen beantwortet die KI deines iPhones. Nichts wird verschickt.' : s === 'off' ? 'Für eigene Fragen kannst du in den Einstellungen Apple Intelligence einschalten. Es läuft direkt auf deinem iPhone.' : 'Eigene Fragen gehen bald: Dein iPhone lädt die KI gerade noch.';
  if (s !== 'ready') return; $('#co-f', box).hidden = false; let busy = false;
  const ask = async (q) => {
    if (busy || !q.trim()) return; busy = true; $$('[data-k]', box).forEach((x) => x.classList.remove('on')); A.innerHTML = card(q, '<span class="co-wait">Schaut sich deine Daten an …</span>'); const T = $('.co-t', A);
    const F = facts(q), base = F ? String(html`<details class="co-why"><summary>Worauf sich das stützt</summary>${raw(mdLite(F))}</details>`) : '';
    try {
      if (HURT.test(q)) { T.innerHTML = mdLite(tr(HURT_T)); return; }
      const full = await askAI(`${tr(ROLE)}\n\n${lang() === 'en' ? 'FACTS' : 'FAKTEN'}:\n${F}`, q, (t) => { T.innerHTML = mdLite(t); });
      T.innerHTML = `${mdLite(full)}<p class="dim small">Von der KI formuliert, sie kann sich irren.</p>${base}`;
    } catch (e) { T.innerHTML = F ? `<p class="muted">Dazu weiß die App:</p>${mdLite(F)}` : String(html`<p class="muted">${e.message || 'Das hat nicht geklappt. Versuch es noch einmal.'}</p>`); } finally { busy = false; }
  };
  $('#co-f', box).onsubmit = (e) => { e.preventDefault(); const i = $('#co-q', box), q = i.value; i.value = ''; i.blur(); ask(q); };
}
