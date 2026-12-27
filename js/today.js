// Heute: Startseite der App. Was steht an, wie fit bist du, was fehlt noch? Dazu Tages-Check, Gewohnheiten und Pausen.
import { LOC } from './i18n.js';
import { healthRow } from './healthui.js';
import { planCheck } from './plancheck.js';
import { state, save } from './store.js';
import { $, $$, html, toast, sheet, confirmSheet, num, fmt, fmtDate, todayKey, addDays, keyToDate, weekStart, raw } from './util.js';
import { readiness, dayOf, setDay, checkStreak, avgOf, HABIT_IDEAS, addHabit, removeHabit, toggleHabit, habitDone, habitStreak, WHY, pauseOn, addPause, endPause } from './recovery.js';
import { matchPlan, sessionOn, nextSession, gymDays, wdOf, describe } from './runplan.js';
import { weekStrip, sessionSheet, goalSheet, importSheet, dayName } from './runui.js';
import { nextPlan, startWorkout } from './train.js';
import { backupCard, bindBackupCard } from './backup.js';
import { loadNow, weeksKm } from './run.js';
import { formSeries, strengthSeries, weightSeries, slice, change } from './trend.js';
import { mountHero } from './hero.js';
import { pg, rw, IC, spark } from './ui.js';
import { sumVals, goalFor } from './nutrition.js';
import { game, weekQuests } from './game.js';
import { SPORTS, TYPES, typeOf } from './activity.js';
import { mod } from './privacy.js';
import { askBodyweight } from './app.js';

const km1 = (v) => `${fmt(v, 1)} km`;
export function todayPage(el, go) {
  const k = todayKey(), again = () => todayPage(el, go), pause = pauseOn(k), rd = mod('day') ? readiness(k) : null, m = mod('run') ? matchPlan() : {}, G = game();
  const ses = mod('run') ? sessionOn(k) : null, sesDone = ses && m[ses.id].st === 'done', plan = mod('train') ? nextPlan() : null;
  const trained = state.workouts.find((w) => !w.baseline && todayKey(new Date(w.start)) === k), gymToday = mod('train') && gymDays().includes(wdOf(k));
  const tom = mod('run') ? sessionOn(addDays(k, 1)) : null, newRun = mod('run') && !state.run.goal && !state.activities.length;
  // Hinweise, die Kraft, Laufen und Erholung zusammenbringen. Höchstens einer auf einmal.
  const open = (ses && !sesDone) || (gymToday && !trained);
  const tip = pause ? '' : rd && rd.lv !== 'ok' && open ? (dayOf(k).sick ? 'Lass das Training heute aus. Zwei Tage Pause kosten dich keine Form, ein verschleppter Infekt schon.'
    : ses && !sesDone && ses.type !== 'easy' ? `${ses.n} heute lieber verschieben oder nur 30 Minuten locker laufen.` : gymToday && !trained ? 'Heute im Gym: etwa 10 % weniger Gewicht oder bei jeder Übung einen Satz weglassen.' : 'Lauf heute kürzer und wirklich langsam.')
    : gymToday && !trained && tom && tom.type !== 'easy' ? `Morgen steht „${tom.n}“ im Laufplan. Mach die Beine heute leichter, dann läuft es sich besser.` : '';
  // Oben steht genau eine Sache: was heute dran ist. Alles Weitere folgt als Liste.
  const T = [], date = new Date().toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }); let H = null; const top = (t, s, b = '') => { H = { t, s, b }; };
  if (pause) top(`Pause: ${(WHY.find((w) => w[0] === pause.why) || WHY[3])[1]}`, `Bis ${fmtDate(keyToDate(pause.to).getTime(), false)}. Deine Serie wartet.`, html`<button class="btn block" id="td-back">Pause beenden</button>`);
  else {
    const extra = mod('run') ? state.activities.filter((x) => todayKey(new Date(x.start)) === k && !(sesDone && m[ses.id].run.id === x.id)) : [], done = [];
    if (sesDone) done.push(rw({ i: IC.check, on: true, t: ses.n, s: 'Gelaufen', a: `data-ses="${ses.id}"`, v: km1(m[ses.id].run.dist / 1000) }));
    // Was du sonst noch gemacht hast, auch ungeplant
    for (const x of extra) done.push(rw({ i: IC.check, on: true, t: x.name || (x.sport === 'run' ? TYPES[typeOf(x)].n : SPORTS[x.sport].one), s: 'Erledigt', v: x.dist ? km1(x.dist / 1000) : null, a: `data-go="/run/a/${encodeURIComponent(x.id)}"` }));
    if (trained) done.push(rw({ i: IC.check, on: true, t: trained.name, s: 'Trainiert', a: `data-go="/history/${encodeURIComponent(trained.id)}"` }));
    const gym = gymToday && !trained && plan ? { t: plan.name, s: `${plan.items.length} Übungen · etwa ${minutes(plan)} min` } : null;
    if (ses && !sesDone) { const d = describe(ses); top(ses.n, [km1(ses.km), d.min ? `etwa ${d.min} min` : '', d.hr].filter(Boolean).join(' · '), html`<button class="btn primary block" data-ses="${ses.id}">Lauf ansehen</button>`); }
    if (gym) { if (H) T.push(rw({ i: IC.gym, t: gym.t, s: gym.s, a: 'data-go="/train"', btn: { t: 'Start', a: `data-start="${plan.id}"` } })); else top(gym.t, gym.s, html`<button class="btn primary block" data-start="${plan.id}">Training starten</button>`); }
    const nx = nextUp(k, m, plan)[0], then = nx ? `${dayName(nx.d)}: ${nx.t}` : '';
    if (!H && done.length) top('Geschafft', then || 'Für heute bist du fertig');
    else if (!H && !state.plans.length && !state.run.plan) top('Womit fängst du an?', 'Ein Plan sagt dir jeden Tag, was dran ist. Du kannst auch einfach loslegen.', html`<button class="btn primary block" id="td-begin">Loslegen</button>`);
    else if (!H) top('Ruhetag', then || 'Heute ist nichts geplant');
    T.push(...done);
  }
  if (mod('day')) { const n = checkStreak(k); T.push(rd ? rw({ i: IC.pulse, lv: rd.lv, t: rd.t, s: rd.why.length ? rd.why.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Tages-Check erledigt', v: dayOf(k).sick ? null : rd.score, vs: dayOf(k).sick ? null : 'von 100', a: 'id="td-check"' }) : rw({ i: IC.pulse, t: 'Tages-Check', s: n > 1 ? `Schon ${n} Tage am Stück` : 'Wie geht es dir heute?', a: 'id="td-check"', btn: { t: 'Los', a: 'id="td-check2"' } })); }
  if (mod('food')) { const t = sumVals(state.food.log[k] || []), g = goalFor(k), left = g.kcal - t.kcal, p = Math.max(0, g.p - t.p); T.push(rw({ i: IC.food, t: 'Essen', s: p > 0.5 ? `Noch ${fmt(p, 0)} g Protein` : 'Protein-Ziel erreicht', v: `${fmt(Math.abs(left), 0)} kcal`, vs: left >= 0 ? 'übrig' : 'drüber', a: 'data-go="/food"' })); }
  el.innerHTML = html`${pg('Heute')}<div class="lead day"><div class="k">${date}</div><div class="t">${H.t}</div><div class="s">${H.s}</div>${H.b}</div>
    ${backupCard() || (newRun && !pause ? html`<div class="note mt"><div class="grow"><b>Läufst du auch?</b><p>Hol deine Läufe rein und lass dir einen Plan bauen, der zu deinen Krafttagen passt.</p><div class="row gap"><button class="btn small" id="td-run">Importieren</button><button class="btn small" id="td-goal">Laufziel</button><button class="btn ghost small" id="td-norun">Nein</button></div></div></div>` : '')}
    ${tip ? html`<div class="note mt"><div class="grow">${tip}</div></div>` : ''}
    ${T}
    ${mod('day') ? habits(k) : ''}
    <h2>Diese Woche <span class="act">${mod('train') || mod('run') ? `${doneWeek()} von ${G.goalW.all}` : ''}</span></h2>${weekStrip(m)}
    ${overview(G)}`;
  const on = (id, fn) => { const b = $(id, el); if (b) b.onclick = fn; };
  on('#td-check', () => checkSheet(again)); on('#td-run', () => importSheet(() => go('/run'))); on('#td-goal', () => goalSheet(() => go('/run')));
  on('#td-norun', () => { state.settings.mod = { ...(state.settings.mod || {}), run: false }; save(); document.body.classList.add('mod-no-run'); toast('Laufen ist aus. Im Profil unter Darstellung kannst du es wieder einschalten.', 3400); again(); });
  on('#td-begin', () => $('#tab-add').click()); on('#td-back', (e) => { e.stopPropagation(); endPause(pause.id); save(); toast('Willkommen zurück. Steig locker wieder ein.', 3000); again(); });
  on('#hb-edit', () => habitSheet(again)); on('#td-bw', () => askBodyweight(again));
  $$('[data-hab]', el).forEach((r) => r.onclick = () => { toggleHabit(r.dataset.hab); save(); again(); });
  $$('[data-ses]', el).forEach((b) => b.onclick = () => sessionSheet(b.dataset.ses, go, again));
  $$('[data-start]', el).forEach((b) => b.onclick = (e) => { e.stopPropagation(); startWorkout(b.dataset.start); });
  $$('[data-go]', el).forEach((b) => b.onclick = () => go(b.dataset.go));
  bindBackupCard(el, again);
}
const minutes = (p) => Math.max(20, Math.round((p.items.reduce((a, it) => a + it.sets, 0) * 2.3) / 5) * 5);
const doneWeek = () => { const w = game().wk[weekStart(Date.now())] || {}; return (w.sessions || 0) + (w.acts || 0); };
// Was kommt als Nächstes? Der nächste Lauf oder Krafttag ab morgen
function nextUp(k, m, plan) {
  const s = mod('run') ? nextSession(addDays(k, 1), state.run.plan, m) : null, G = mod('train') && plan ? gymDays() : [];
  let g = null; for (let i = 1; i <= 7 && G.length; i++) if (G.includes(wdOf(addDays(k, i)))) { g = addDays(k, i); break; }
  const out = []; if (s) out.push({ d: s.d, t: s.n, ses: s.id }); if (g) out.push({ d: g, t: plan.name });
  return out.sort((a, b) => a.d.localeCompare(b.d));
}
function habits(k) {
  const H = state.habits; if (!H.length) return '';
  return html`<h2>Gewohnheiten <button class="act" id="hb-edit">Bearbeiten</button></h2>${H.map((h) => { const on = habitDone(h.id, k), st = habitStreak(h.id, k); return html`<div class="rw hab ${on ? 'dim-t' : ''}" data-hab="${h.id}" role="checkbox" aria-checked="${on}" style="min-height:50px;padding:7px 0"><span style="width:42px;display:grid;place-items:center"><span class="check ${on ? 'on' : ''}"></span></span><span class="rw-m"><b>${h.n}</b></span>${st > 1 ? html`<span class="rw-v"><small>${st} Tage</small></span>` : ''}</div>`; })}`;
}
// Die wichtigsten Werte als Liste, jeder mit kleinem Verlauf
function overview(G) {
  const O = [], sg = (v, d, u) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), d)}${u}`;
  if (mod('train')) { const S = strengthSeries(), c = change(S, 91); O.push(rw({ i: IC.gym, t: 'Kraft', s: S.length > 1 ? 'in 3 Monaten' : 'Ab dem zweiten Training', sp: spark(slice(S, 91)), v: c == null ? '–' : sg(c, 1, ' %'), a: 'data-go="/progress"' })); }
  if (mod('run') && state.activities.some((a) => a.sport === 'run')) { const W = weeksKm(12), w = W.at(-1); O.push(rw({ i: IC.run, t: 'Laufen', s: 'diese Woche', sp: spark(W.map((x) => ({ x: x.ws, y: x.km }))), v: km1(w.km), a: 'data-go="/run/stats"' })); }
  { const S = weightSeries(), c = change(S, 30); O.push(rw({ i: IC.scale, t: 'Gewicht', s: S.length ? (c != null && S.length > 1 ? `${sg(c, 1, ' kg')} in 30 Tagen` : 'Trag es ab und zu ein') : 'Noch nicht eingetragen', sp: spark(slice(S, 91)), v: S.length ? `${fmt(S.at(-1).y, 1)} kg` : '–', a: 'id="td-bw"' })); }
  if (mod('train') || mod('run')) { const F = formSeries(), L = loadNow(); if (F.length > 1) O.push(rw({ i: IC.bars, lv: L.ready ? L.lv : '', t: 'Form', s: L.ready ? L.t : 'Wächst mit jedem Training', sp: spark(slice(F, 91)), v: fmt(F.at(-1).y, 0), a: 'data-go="/form"' })); }
  if (mod('game')) { const Q = weekQuests().list, n = Q.filter((q) => q.done).length; O.push(rw({ i: String(G.L), on: true, t: G.title, s: `${fmt(G.into, 0)} von ${fmt(G.need, 0)} XP${G.streak > 1 ? ` · ${G.streak} Wochen Serie` : ''}`, v: `${n} von ${Q.length}`, vs: 'Quests', a: 'data-go="/rewards"' })); }
  if (mod('day')) { const h = healthRow(); if (h) O.unshift(h); }
  if (mod('train') || mod('run')) O.push(rw({ i: IC.chat, t: 'Coach', s: planCheck().verdict || 'Schaut auf deine ganze Woche', a: 'data-go="/coach"' }));
  return html`<h2>Überblick</h2>${O}`;
}

// ---------- Tages-Check ----------
const EN = ['Leer', 'Müde', 'Okay', 'Gut', 'Top'], SO = ['Keiner', 'Leicht', 'Spürbar', 'Stark', 'Heftig'];
export function checkSheet(after, k = todayKey()) {
  const d = { ...dayOf(k) }, avg = avgOf('sleep', 14, addDays(k, -1));
  let sleep = d.sleep ?? (avg ? Math.round(avg * 2) / 2 : 7.5), touched = d.sleep != null;
  const five = (id, L, v) => html`<div class="days five" id="${id}">${L.map((l, i) => html`<button data-v="${i + 1}" class="${v === i + 1 ? 'on' : ''}"><b>${i + 1}</b><span>${l}</span></button>`)}</div>`;
  const s = sheet(html`<div class="pad"><h3>Tages-Check</h3>
    <div class="muted small mt mb">Wie lange hast du geschlafen?</div>
    <div class="stepper"><button class="step" id="ck-m" aria-label="Weniger">−</button><b class="d" id="ck-s"></b><button class="step" id="ck-p" aria-label="Mehr">+</button></div>
    <div class="muted small mt mb">Energie</div>${five('ck-e', EN, d.energy)}
    <div class="muted small mt mb">Muskelkater</div>${five('ck-o', SO, d.sore)}
    <div class="group mt" style="background:var(--graphite)"><label class="li"><div class="meta"><div class="name">Ruhepuls</div><div class="sub">Falls deine Uhr ihn anzeigt</div></div><input class="inp num-in" id="ck-r" inputmode="numeric" value="${d.rhr ?? ''}" placeholder="–"></label>
      <label class="li"><div class="meta"><div class="name">Krank oder Schmerzen</div></div><input type="checkbox" class="switch" id="ck-x" ${d.sick ? 'checked' : ''}></label></div>
    <button class="btn primary block" id="ck-ok">Speichern</button></div>`);
  const draw = () => { $('#ck-s', s).textContent = `${fmt(sleep, 1)} h`; $('#ck-s', s).classList.toggle('dim', !touched); };
  $('#ck-m', s).onclick = () => { sleep = Math.max(0, sleep - 0.5); touched = true; draw(); }; $('#ck-p', s).onclick = () => { sleep = Math.min(14, sleep + 0.5); touched = true; draw(); }; draw();
  const pick = (id, f) => $$(`#${id} button`, s).forEach((b) => b.onclick = () => { const v = +b.dataset.v; d[f] = d[f] === v ? null : v; $$(`#${id} button`, s).forEach((x) => x.classList.toggle('on', +x.dataset.v === d[f])); });
  pick('ck-e', 'energy'); pick('ck-o', 'sore');
  $('#ck-ok', s).onclick = () => {
    const r = num($('#ck-r', s).value), sick = $('#ck-x', s).checked; if (r && (r < 28 || r > 130)) { toast('Der Ruhepuls passt nicht'); return; }
    if (!touched && d.energy == null && d.sore == null && !r && !sick) { toast('Tipp mindestens einen Wert an'); return; }
    // Der vorgeschlagene Schlafwert zählt mit, sobald du etwas anderes ausfüllst
    const o = dayOf(k), au = { ...(o.au || {}) }; if (o.sleep !== sleep) delete au.s; if ((o.rhr ?? null) !== (r || null)) delete au.r; // von Hand geändert gilt
    setDay(k, { sleep, energy: d.energy ?? null, sore: d.sore ?? null, rhr: r || null, sick, au: Object.keys(au).length ? au : null });
    save(); s.close(); after && after();
  };
}

// ---------- Gewohnheiten und Pausen ----------
export function habitSheet(after) {
  const s = sheet(html`<div class="pad"><h3>Gewohnheiten</h3><p class="muted small">Nimm dir lieber wenige vor und bleib dran.</p><div id="hs"></div>
    <div class="row gap mt"><input class="inp grow" id="hs-n" placeholder="Eigene Gewohnheit" maxlength="40"><button class="btn primary" id="hs-a">Hinzufügen</button></div></div>`, { onClose: () => after && after() });
  const draw = () => {
    const have = state.habits.map((h) => h.n.toLowerCase());
    $('#hs', s).innerHTML = String(html`${state.habits.length ? html`<div class="group mt" style="background:var(--graphite)">${state.habits.map((h) => html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${h.n}</div></div><button class="btn small" data-del="${h.id}">Entfernen</button></div>`)}</div>` : ''}
      <div class="chips wrap mt">${HABIT_IDEAS.filter((x) => !have.includes(x.toLowerCase())).map((x) => html`<button class="chip" data-idea="${x}">${x}</button>`)}</div>`);
    $$('[data-idea]', s).forEach((b) => b.onclick = () => { addHabit(b.dataset.idea); save(); draw(); });
    $$('[data-del]', s).forEach((b) => b.onclick = async () => { const h = state.habits.find((x) => x.id === b.dataset.del); if (await confirmSheet(`„${h.n}“ entfernen?`, 'Die Tage, an denen du sie abgehakt hast, zählen weiter für deine Erfolge.', 'Entfernen', true)) { removeHabit(h.id); save(); draw(); } });
  };
  const add = () => { const i = $('#hs-n', s); if (!i.value.trim()) return; if (addHabit(i.value)) { i.value = ''; save(); draw(); } else toast('Die gibt es schon'); };
  $('#hs-a', s).onclick = add; $('#hs-n', s).onkeydown = (e) => { if (e.key === 'Enter') add(); }; draw();
}
export function pauseSheet(after) {
  let why = 'ill'; const k = todayKey();
  const s = sheet(html`<div class="pad"><h3>Pause eintragen</h3><p class="muted small">In dieser Zeit erinnert dich nichts ans Training, und deine Serie bleibt stehen. Danach kannst du den Laufplan neu berechnen lassen.</p>
    <div class="chips wrap mt" id="ps-w">${WHY.map(([v, l]) => html`<button class="chip ${v === why ? 'on' : ''}" data-v="${v}">${l}</button>`)}</div>
    <div class="row gap mt"><div class="field grow"><label>Von</label><input class="inp" type="date" id="ps-a" value="${k}"></div><div class="field grow"><label>Bis</label><input class="inp" type="date" id="ps-b" value="${addDays(k, 6)}"></div></div>
    <button class="btn primary block" id="ps-ok">Pause speichern</button>
    ${state.pauses.filter((p) => p.to >= addDays(k, -60)).length ? html`<div class="muted small mt mb">Eingetragen</div><div class="group" style="background:var(--graphite)">${state.pauses.filter((p) => p.to >= addDays(k, -60)).reverse().map((p) => html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${(WHY.find((w) => w[0] === p.why) || WHY[3])[1]}</div><div class="sub">${fmtDate(keyToDate(p.from).getTime(), false)} bis ${fmtDate(keyToDate(p.to).getTime(), false)}</div></div><button class="btn small" data-rm="${p.id}">Löschen</button></div>`)}</div>` : ''}</div>`);
  $$('#ps-w button', s).forEach((b) => b.onclick = () => { why = b.dataset.v; $$('#ps-w button', s).forEach((x) => x.classList.toggle('on', x === b)); });
  $$('[data-rm]', s).forEach((b) => b.onclick = () => { state.pauses = state.pauses.filter((p) => p.id !== b.dataset.rm); save(); s.close(); toast('Pause gelöscht'); after && after(); });
  $('#ps-ok', s).onclick = () => { if (!addPause($('#ps-a', s).value, $('#ps-b', s).value, why)) { toast('Das Ende muss nach dem Anfang liegen'); return; } save(); s.close(); toast('Pause gespeichert'); after && after(); };
}

// ---------- Form und Belastung ----------
// Bewusst ohne Grün und Rot: Mehr ist hier nicht immer besser, vor einem Wettkampf soll der Wert sogar sinken.
export function formPage(el, go) {
  const L = loadNow(), F = formSeries();
  el.innerHTML = html`<div class="top"><button class="iconbtn" data-back="/today" aria-label="Zurück">${raw('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</button><div class="title-s">Form</div><div style="width:44px"></div></div><div id="fo-hero"></div>
    <h2>Deine Belastung</h2><div class="insight"><span class="dot lv-${L.ready ? L.lv : 'ok'}"></span><span><b>${L.ready ? L.t : 'Noch zu wenig Daten'}</b><br><span class="muted small">${L.ready ? L.s : 'Ab drei Wochen mit Einträgen siehst du hier, ob du zu schnell steigerst.'}</span></span></div>
    <h2>Was das heißt</h2>${['Deine Form ist der Schnitt deiner Trainingsbelastung über etwa sechs Wochen. Kraft, Laufen und alles andere zählen zusammen.', 'Sie steigt, wenn du regelmäßig trainierst, und sinkt langsam in Ruhephasen. Das ist normal: Vor einem Wettkampf soll sie sogar leicht sinken.', 'Es gibt kein Richtig oder Falsch. Vergleich dich nur mit dir selbst.'].map((t) => html`<p class="muted" style="line-height:1.5">${t}</p>`)}`;
  mountHero($('#fo-hero', el), { id: 'form', label: 'Deine Form', pts: F, num: (y) => fmt(y, 0), delta: (a, b) => (Math.abs(b - a) < 0.5 ? { t: 'Unverändert', up: null } : { t: `${b > a ? '+' : '−'}${fmt(Math.abs(b - a), 0)}`, up: null }), zero: '0', empty: 'Wächst mit jedem Training. Tipp auf das Plus und leg los, oder hol deine alten Läufe rein.' });
}
