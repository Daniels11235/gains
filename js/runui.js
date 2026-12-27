// Laufen: Startseite, Import, Eintragen, Einzelansicht, Laufplan, Ziel, Auswertung und Renneinteilung
import { LOC, SEP, lang } from './i18n.js';
import { forget } from './health.js';
import { guideRow, guideSession } from './guide.js';
import { state, save, putTrack, getTrack, delTrack } from './store.js';
import { $, $$, html, raw, toast, sheet, confirmSheet, num, fmt, fmtDate, fmtDayKey, todayKey, addDays, keyToDate, weekStart, uid } from './util.js';
import { readFiles, parseRoute } from './formats.js';
import { normalize, planImport, commitImport, runs, typeOf, autoType, kcalOf, SPORTS, TYPES, DISTS } from './activity.js';
import { fitness, predict, paces, zones, zoneTime, hrMax, hrRest, hrFor, records, goalCheck, insights, weeksKm, loadSeries, loadNow, refPace, refHr, paceOf, fmtPace, fmtTime, distName, courseOf, raceSplits, courseFromClimbs } from './run.js';
import { makePlan, adjustPlan, matchPlan, weekOf, nextSession, moveSession, planHint, describe, planICS, gymDays, PHASES, wdOf, monOf, guideSteps } from './runplan.js';
import { applyHealth } from './recovery.js';
import { shareNative } from './native.js';
import { fresh, refreshQuests } from './game.js';
import { shareCanvas, shareBg, shareInk } from './rewards.js';
import { mod } from './privacy.js';
import { pg, rw, IC } from './ui.js';
import { mountHero } from './hero.js';
import { runSeries } from './trend.js';

export const CHEV = '<svg class="chev" viewBox="0 0 8 13"><path d="M1.5 1.5l5 5-5 5"/></svg>';
const I = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  imp: '<svg viewBox="0 0 24 24"><path d="M12 3.5V15M7.5 10.5L12 15l4.5-4.5"/><path d="M5 14.5v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>', plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const km = (m, d = 1) => fmt((m || 0) / 1000, d);
const top = (title, back) => html`<div class="top"><button class="iconbtn" data-back="${back}" aria-label="Zurück">${raw(I.back)}</button><div class="title-s">${title}</div><div style="width:44px"></div></div>`;
const dot = (lv) => raw(`<span class="dot lv-${lv}"></span>`);
export const dayName = (k) => { const t = todayKey(); return k === t ? 'Heute' : k === addDays(t, 1) ? 'Morgen' : keyToDate(k).toLocaleDateString(LOC(), { weekday: 'long' }); };
const durLabel = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')} min` : `${Math.round(s / 60)} min`);

// ================= Startseite Laufen =================
export function runHome(el, go) {
  const R = runs(), plan = state.run.plan, g = state.run.goal, m = matchPlan(), next = nextSession(todayKey(), plan, m), hint = planHint(), again = () => runHome(el, go), any = state.activities.length > 0;
  const d = next ? describe(next) : null, dist = (g && !g.base && g.dist) || 10000, c = g ? goalCheck() : null, W = weeksKm(1)[0], ins = insights()[0], wk = plan ? plan.weeks.findIndex((w) => w.ws >= monOf(todayKey())) : -1;
  const wp = weekOf(), wk2 = wp ? wp.s.reduce((a, x) => a + x.km, 0) : 0;
  el.innerHTML = html`${pg('Laufen')}
    ${hint ? html`<div class="note mt" id="rn-hint"><div class="grow"><b>${hint.t}</b><p>${hint.s}</p><div class="row gap"><button class="btn primary small" id="rn-adj">Plan anpassen</button><button class="btn small" id="rn-keep">So lassen</button></div></div></div>` : ''}
    ${next ? html`<div class="lead day"><div class="k">${dayName(next.d)}</div><div class="t">${next.n}</div><div class="s">${[`${fmt(next.km, 1)} km`, d.min ? `etwa ${d.min} min` : '', d.hr].filter(Boolean).join(' · ')}</div><button class="btn primary block" data-ses="${next.id}">Ansehen</button></div>`
      : !any ? html`<div class="lead day"><div class="t">Hol deine Läufe rein</div><div class="s">Aus Uhr oder App, alle auf einmal. Danach siehst du, wie fit du bist und was du schaffst.</div><button class="btn primary block" id="rn-imp">Importieren</button></div>`
      : !g ? html`<div class="lead day"><div class="t">Setz dir ein Laufziel</div><div class="s">5 km, Halbmarathon oder einfach regelmäßig: Du bekommst einen Plan, der zu dir passt.</div><button class="btn primary block" data-goal>Ziel festlegen</button></div>` : ''}
    ${wk2 ? html`<div class="wkm" role="img" aria-label="${fmt(W.km, 1)} von ${fmt(wk2, 0)} km diese Woche"><div><span>Diese Woche</span><b>${fmt(W.km, 1)}<small> von ${fmt(wk2, 0)} km</small></b></div><i><u style="width:${Math.min(100, (W.km / wk2) * 100).toFixed(1)}%"></u></i></div>` : ''}
    ${g ? rw({ i: IC.flag, lv: c && c.lv ? (c.lv === 'strong' ? 'ok' : c.lv) : '', t: g.name || distName(g.dist), s: [c && c.days > 0 ? `In ${c.days} Tagen` : c && c.days === 0 ? 'Heute' : 'Ohne Termin', c && c.pr ? `heute ${fmtTime(c.pr.t)}` : c && c.verdict].filter(Boolean).join(' · '), v: g.time ? fmtTime(g.time) : null, vs: g.time ? 'Ziel' : null, a: 'data-go="/run/goal"' }) : rw({ i: IC.flag, t: 'Laufziel und Plan', s: 'Zum Beispiel ein Halbmarathon', a: 'data-goal' })}
    ${plan ? rw({ i: IC.cal, t: 'Laufplan', s: plan.weeks[0].ws > monOf(todayKey()) ? `Startet am ${fmtDate(keyToDate(plan.weeks[0].ws).getTime(), false)}` : wk >= 0 ? `Woche ${wk + 1} von ${plan.weeks.length} · ${PHASES[plan.weeks[wk].phase][0]}` : 'Abgeschlossen', a: 'data-go="/run/plan"' }) : ''}
    ${R.length ? rw({ i: IC.chart, lv: ins ? (ins.lv === 'strong' ? 'ok' : ins.lv) : '', t: 'Auswertung', s: ins ? ins.t : 'Prognosen, Pulszonen, Bestzeiten', sp: '', a: 'data-go="/run/stats"' }) : ''}
    ${rw(guideRow())}
    ${any ? rw({ i: IC.imp, t: 'Importieren', s: 'FIT, GPX, TCX, CSV, ZIP', a: 'id="rn-imp"' }) : rw({ i: IC.pen, t: 'Von Hand eintragen', s: 'Strecke und Zeit reichen', a: 'id="rn-add"' })}
    ${any ? '' : rw({ i: IC.info, t: 'Wo finde ich meine Dateien?', s: 'Zepp, Garmin, Strava, Apple Health', a: 'id="rn-how"' })}
    ${any ? html`<h2>Verlauf ${state.activities.length > 5 ? html`<button class="act" data-go="/run/list">Alle</button>` : ''}</h2>${[...state.activities].slice(-5).reverse().map(row)}` : ''}`;
  bind(el, go, again);
  const a = $('#rn-adj'); if (a) { a.onclick = () => { adjustPlan(); save(); toast('Plan angepasst'); again(); }; $('#rn-keep').onclick = () => { plan.adj = todayKey(); save(); $('#rn-hint').remove(); }; }
  const h = $('#rn-how', el); if (h) h.onclick = howSheet;
}
const howSheet = () => sheet(html`<div class="pad how"><h3>So kommst du an deine Dateien</h3><div class="mt muted"><p><b>Zepp und Amazfit:</b> Training öffnen, Teilen-Symbol, als FIT oder GPX exportieren.</p><p><b>Garmin:</b> connect.garmin.com, Aktivität, Zahnrad, Original exportieren. Oder die ganze Liste als CSV.</p><p><b>Strava:</b> Einstellungen, Mein Konto, Daten herunterladen. Die ZIP kannst du direkt auswählen.</p><p><b>Apple Health:</b> Profilbild, Alle Gesundheitsdaten exportieren. Auch die ZIP geht direkt.</p><p><b>Polar, Suunto, Coros, komoot, adidas:</b> Export als FIT, GPX oder TCX.</p></div><p class="dim small mt">Alles wird nur auf deinem Gerät gelesen. Nichts wird hochgeladen.</p><button class="btn block mt" data-close>Alles klar</button></div>`);
// Gemeinsame Knöpfe
function bind(el, go, again) {
  $$('[data-go]', el).forEach((b) => b.onclick = () => go(b.dataset.go));
  $$('[data-act]', el).forEach((b) => b.onclick = () => go('/run/a/' + b.dataset.act));
  $$('[data-goal]', el).forEach((b) => b.onclick = () => goalSheet(again));
  $$('[data-ses]', el).forEach((b) => b.onclick = () => sessionSheet(b.dataset.ses, go, again));
  const i = $('#rn-imp', el), a = $('#rn-add', el);
  if (i) i.onclick = () => importSheet(again); if (a) a.onclick = () => manualSheet(null, again);
}
const row = (a) => {
  const run = a.sport === 'run', p = paceOf(a);
  return rw({ i: run ? IC.run : IC.pulse, t: a.name || (run ? TYPES[typeOf(a)].n : SPORTS[a.sport].one), s: [fmtDate(a.start), run && a.name ? TYPES[typeOf(a)].s : '', a.indoor ? 'Laufband' : ''].filter(Boolean).join(' · '), v: a.dist ? `${km(a.dist)} km` : durLabel(a.dur || 0), vs: run && p ? `${fmtPace(p)} /km` : a.dist && a.dur ? durLabel(a.dur) : null, a: `data-act="${a.id}"` });
};

// Woche mit Kraft und Laufen in einer Zeile. Gefüllt = erledigt, Ring = geplant
export function weekStrip(m = matchPlan()) {
  const mon = monOf(todayKey()), w = weekOf(), gym = mod('train') ? gymDays() : [], rd = mod('run') ? state.week.run || [] : [];
  return html`<div class="week2">${WD.map((d, i) => {
    const k = addDays(mon, i), s = w && w.s.find((x) => x.d === k), past = k < todayKey();
    const gd = state.workouts.some((x) => !x.baseline && todayKey(new Date(x.start)) === k), A = mod('run') ? state.activities.filter((x) => todayKey(new Date(x.start)) === k) : [];
    const runDone = A.length > 0, runPlan = s ? m[s.id].st !== 'done' || runDone : !w && rd.includes(i);
    const mark = (cls, on, plan, l) => (on ? raw(`<i class="${cls} on" title="${l} erledigt">${l[0]}</i>`) : plan ? raw(`<i class="${cls} ${past ? 'miss' : ''}" title="${l} geplant">${l[0]}</i>`) : '');
    return html`<div class="${k === todayKey() ? 'today' : ''}"><span>${d}</span>${mod('train') ? mark('g', gd, gym.includes(i), 'Kraft') : ''}${mod('run') ? mark('r', runDone, runPlan, 'Lauf') : ''}</div>`;
  })}</div>`;
}

// ================= Ziel =================
export function goalPage(el, go) {
  const g = state.run.goal, c = goalCheck(); if (!g || !c) { go('/run'); return; }
  el.innerHTML = html`${top('Laufziel', '/run')}<h1>${g.name || distName(g.dist)}</h1><p class="page-sub">${g.base ? 'Ohne Wettkampf' : [distName(g.dist), g.date ? fmtDate(keyToDate(g.date).getTime()) : ''].filter(Boolean).join(', ')}</p>
    ${c.pr ? html`<div class="hc"><div class="hc-l">Heute möglich</div><div class="hc-n">${fmtTime(c.pr.t)}</div><div class="hc-d">Wahrscheinlich ${fmtTime(c.pr.lo)} bis ${fmtTime(c.pr.hi)}</div></div>` : html`<p class="hc-e">Mit dem ersten Lauf über 1,5 km bekommst du hier eine Prognose.</p>`}
    <div class="stats mt"><div><b>${c.days == null ? '–' : Math.max(0, c.days)}</b><span>${c.days === 1 ? 'Tag' : 'Tage'} noch</span></div><div><b>${g.time ? fmtTime(g.time) : '–'}</b><span>Zielzeit</span></div><div><b>${g.time ? fmtPace(g.time / (g.dist / 1000)) : '–'}</b><span>min pro km</span></div></div>
    ${c.verdict ? html`<h2>${c.verdict}</h2><p class="muted" style="line-height:1.5">${c.text}</p><p class="muted" style="line-height:1.5">Rechnerisch wären bis dahin etwa ${fmtTime(c.then)} möglich.${c.pr.miss.length ? ` Noch bremst: ${c.pr.miss.join(' und ')}.` : ''}</p>` : ''}
    <div style="height:14px"></div>
    ${g.time ? rw({ i: IC.target, t: 'Renneinteilung', s: 'Tempo für jeden Kilometer, mit Anstiegen', a: 'data-go="/run/race"' }) : ''}${rw({ i: IC.cal, t: 'Laufplan', s: 'Alle Wochen bis zum Ziel', a: 'data-go="/run/plan"' })}${rw({ i: IC.pen, t: 'Ziel und Tage ändern', s: 'Strecke, Datum, Zielzeit, Lauftage', a: 'data-goal' })}`;
  bind(el, go, () => goalPage(el, go));
}
const dayPick = (id, on, one = false) => html`<div class="days wd" id="${id}">${WD.map((d, i) => html`<button data-v="${i}" class="${(one ? on === i : on.includes(i)) ? 'on' : ''}">${d}</button>`)}</div>`;
const timeIn = (id, sec) => { const h = sec ? Math.floor(sec / 3600) : '', mi = sec ? Math.floor((sec % 3600) / 60) : '', s = sec ? Math.round(sec % 60) : ''; return html`<div class="time-in" id="${id}">${[['h', h, 'Std'], ['m', mi, 'Min'], ['s', s, 'Sek']].map(([k, v, l]) => html`<label><input class="inp d" inputmode="numeric" data-t="${k}" value="${v}" placeholder="0" maxlength="3"><span>${l}</span></label>`)}</div>`; };
const readTime = (id, root) => { const f = (k) => num($(`#${id} [data-t="${k}"]`, root).value) || 0; return f('h') * 3600 + f('m') * 60 + f('s') || null; };

const FAST = { mix: 'Jede Woche ein anderer Reiz: Intervalle, Tempoläufe und Hügel, passend zum Abstand bis zum Ziel.', i4x4: 'Jede Woche das norwegische 4 × 4: vier Minuten hart bei 90 bis 95 % deines Maximalpulses, drei Minuten locker, viermal. Kurz vor dem Rennen kommt Zieltempo dazu.', easy: 'Alle Läufe bleiben locker. Gut zum Einstieg oder nach einer Verletzung.' };
export function goalSheet(after) {
  const g = state.run.goal || {}, w = state.week;
  const d = { dist: g.dist || 21097.5, own: !!g.dist && ![5000, 10000, 21097.5, 42195].includes(g.dist), date: g.date || '', time: g.time || null, name: g.name || '', course: g.course || null, up: g.up ?? null, climbs: g.climbs || [], fast: g.fast || 'mix',
    run: [...(w.run || [1, 3, 5])], long: w.long ?? 5, gym: [...gymDays()], base: g.base || false };
  const OPT = [['base', 'Einfach laufen'], [5000, '5 km'], [10000, '10 km'], [21097.5, 'Halbmarathon'], [42195, 'Marathon'], ['own', 'Eigene']];
  const s = sheet(html`<div class="top"><button class="iconbtn" data-close aria-label="Schließen">${raw(I.x)}</button><div class="grow"></div></div><div id="gs"></div>
    <div class="sheet-foot"><button class="btn primary block" id="gs-ok">Plan erstellen</button></div>`, { full: true });
  const box = $('#gs', s);
  const read = () => {
    if ($('#gs-date', box)) d.date = $('#gs-date', box).value; if ($('#gs-time', box)) d.time = readTime('gs-time', box);
    if ($('#gs-name', box)) d.name = $('#gs-name', box).value.trim(); if ($('#gs-own', box)) { const v = num($('#gs-own', box).value); if (v) d.dist = v * 1000; }
    if ($('#gs-up', box)) d.up = num($('#gs-up', box).value);
    if ($('#gs-climbs', box)) d.climbs = $$('.climb:not(.head)', box).map((r) => { const f = (k) => num($(`[data-c="${k}"]`, r).value); return { a: f('a'), b: f('b'), up: f('up') }; });
  };
  const draw = () => {
    const race = !d.base;
    box.innerHTML = String(html`<h1 class="onb-h">Worauf läufst du hin?</h1>
      <div class="chips wrap">${OPT.map(([k, l]) => html`<button class="chip ${(k === 'base' ? d.base : k === 'own' ? !d.base && d.own : !d.base && !d.own && d.dist === k) ? 'on' : ''}" data-k="${k}">${l}</button>`)}</div>
      ${d.own && race ? html`<div class="field mt"><label>Strecke in km</label><input class="inp" id="gs-own" inputmode="decimal" value="${String(d.dist / 1000).replace('.', SEP())}"></div>` : ''}
      ${race ? html`<div class="field mt"><label>Wettkampftag, leer lassen, wenn es keinen gibt</label><input class="inp" type="date" id="gs-date" min="${todayKey()}" value="${d.date}"></div>
        <div class="field"><label>Zielzeit, wenn du eine hast</label>${timeIn('gs-time', d.time)}</div>
        <div class="field"><label>Name des Laufs</label><input class="inp" id="gs-name" value="${d.name}" placeholder="Zum Beispiel Stadtlauf" maxlength="40"></div>` : html`<p class="muted small mt">Ein lockerer Aufbauplan ohne Wettkampf: erst Regelmäßigkeit, dann etwas mehr Umfang und Abwechslung.</p>`}
      <h2>An welchen Tagen läufst du?</h2>${dayPick('gs-run', d.run)}
      <p class="muted small" style="margin:14px 4px 8px">Langer Lauf am</p>${dayPick('gs-long', d.long, true)}
      <h2>Deine schnelle Einheit</h2><div class="seg" id="gs-fast">${[['mix', 'Abwechslung'], ['i4x4', '4 × 4'], ['easy', 'Keine']].map(([k, l]) => html`<button data-v="${k}" class="${d.fast === k ? 'on' : ''}">${l}</button>`)}</div><p class="dim small" style="margin:10px 4px 0" id="gs-fast-t">${FAST[d.fast]}</p>
      ${mod('train') ? html`<h2>Und wann ist Krafttraining?</h2>${dayPick('gs-gym', d.gym)}<p class="dim small" style="margin:8px 4px 0" id="gs-note"></p>` : ''}
      ${race ? html`<h2>Strecke</h2><p class="muted small" style="margin:0 4px 12px">Hat dein Lauf Hügel? Dann plant die App Hügelläufe ein und rechnet die Anstiege in deine Renneinteilung.</p>
        <div class="group"><label class="li"><div class="meta"><div class="name">${d.course ? d.course.name || 'Strecke geladen' : 'GPX-Datei der Strecke laden'}</div><div class="sub">${d.course ? `${km(d.course.dist)} km${d.course.up != null ? `, ${d.course.up} Höhenmeter` : ', ohne Höhendaten'}` : 'Gibt es oft auf der Seite des Veranstalters'}</div></div>${raw(CHEV)}<input type="file" id="gs-gpx" hidden></label></div>
        ${d.course && d.course.up != null ? '' : html`<div class="field"><label>Höhenmeter gesamt</label><input class="inp" id="gs-up" inputmode="numeric" value="${d.up ?? ''}" placeholder="Zum Beispiel 120"></div>
          <div id="gs-climbs">${d.climbs.length ? html`<div class="climb head"><span>Von km</span><span>Bis km</span><span>Höhenmeter</span></div>` : ''}${d.climbs.map((c, i) => html`<div class="climb"><input class="inp" data-c="a" inputmode="decimal" value="${c.a ?? ''}" placeholder="von km"><input class="inp" data-c="b" inputmode="decimal" value="${c.b ?? ''}" placeholder="bis km"><input class="inp" data-c="up" inputmode="numeric" value="${c.up ?? ''}" placeholder="Hm"><button class="iconbtn plain" data-rm="${i}" aria-label="Anstieg entfernen">${raw(I.x)}</button></div>`)}</div>
          <button class="btn small" id="gs-climb">${raw(I.plus)} Anstieg eintragen</button>`}` : ''}`);
    const note = () => { const n = $('#gs-note', box); if (!n) return; const both = d.gym.filter((x) => d.run.includes(x)), day = both.length > 1 ? both.slice(0, -1).map((x) => WD[x]).join(', ') + ' und ' + WD[both.at(-1)] : WD[both[0]]; n.textContent = both.length ? `Am ${day} liegt beides. Geht gut, wenn du zuerst das machst, was dir wichtiger ist.` : 'Kraft und Laufen liegen auf getrennten Tagen. Gut für die Erholung.'; };
    $$('[data-k]', box).forEach((b) => b.onclick = () => { read(); const k = b.dataset.k; d.base = k === 'base'; d.own = k === 'own'; if (k !== 'base' && k !== 'own') d.dist = +k; draw(); });
    const multi = (id, key) => $$(`#${id} button`, box).forEach((b) => b.onclick = () => { const v = +b.dataset.v; if (key === 'long') { d.long = v; if (!d.run.includes(v)) d.run = [...d.run, v].sort(); } else d[key] = d[key].includes(v) ? d[key].filter((x) => x !== v) : [...d[key], v].sort(); if (key === 'run' && d.run.length && !d.run.includes(d.long)) d.long = d.run.at(-1);
      $$('#gs-run button', box).forEach((x) => x.classList.toggle('on', d.run.includes(+x.dataset.v))); $$('#gs-long button', box).forEach((x) => x.classList.toggle('on', d.long === +x.dataset.v)); $$('#gs-gym button', box).forEach((x) => x.classList.toggle('on', d.gym.includes(+x.dataset.v))); note(); });
    $$('#gs-fast button', box).forEach((b) => b.onclick = () => { d.fast = b.dataset.v; $$('#gs-fast button', box).forEach((x) => x.classList.toggle('on', x === b)); $('#gs-fast-t', box).textContent = FAST[d.fast]; });
    multi('gs-run', 'run'); multi('gs-long', 'long'); multi('gs-gym', 'gym'); note();
    const f = $('#gs-gpx', box); if (f) f.onchange = async () => { const x = f.files[0]; if (!x) return; read(); try { d.course = courseOf(parseRoute(await x.text())); toast('Strecke geladen'); } catch (e) { toast(e.message, 3500); } draw(); };
    const c = $('#gs-climb', box); if (c) c.onclick = () => { read(); d.climbs.push({}); draw(); };
    $$('[data-rm]', box).forEach((b) => b.onclick = () => { read(); d.climbs.splice(+b.dataset.rm, 1); draw(); });
  };
  draw();
  $('#gs-ok', s).onclick = () => {
    read();
    if (!d.run.length) { toast('Wähl mindestens einen Lauftag'); return; }
    if (!d.base && !(d.dist >= 1000 && d.dist <= 100000)) { toast('Die Strecke muss zwischen 1 und 100 km liegen'); return; }
    if (!d.base && d.date && d.date < todayKey()) { toast('Der Wettkampftag liegt in der Vergangenheit'); return; }
    if (!d.base && d.time) { const p = d.time / (d.dist / 1000); if (p < 150 || p > 900) { toast(`Die Zielzeit wären ${fmtPace(p)} min/km. Passt das wirklich?`, 3500); return; } }
    const climbs = d.climbs.filter((c) => c.a != null && c.b > c.a && c.up > 0), up = d.course && d.course.up != null ? d.course.up : d.up ?? (climbs.length ? climbs.reduce((a, c) => a + c.up, 0) : null);
    state.run.goal = d.base ? { base: true, dist: 10000, date: null, time: null, name: 'Regelmäßig laufen', fast: d.fast } : { dist: d.dist, date: d.date || null, time: d.time, name: d.name || null, course: d.course, up, climbs, fast: d.fast };
    state.week = { gym: d.gym, run: d.run, long: d.long };
    if (mod('train') && d.gym.length) state.profile.days = Math.max(2, Math.min(6, d.gym.length)); // Wochenziel folgt den Krafttagen
    if (state.run.plan) adjustPlan(); else makePlan();
    refreshQuests(); save(); s.close(); toast('Dein Laufplan steht'); after && after();
  };
}

// ================= Laufplan =================
const stLabel = { done: 'Gelaufen', today: 'Heute', open: '', missed: 'Ausgefallen', pause: 'Pause' };
export function planPage(el, go) {
  const p = state.run.plan; if (!p) { go('/run'); return; }
  const m = matchPlan(p), mon = monOf(todayKey()), idx = Math.max(0, p.weeks.findIndex((w) => w.ws >= mon));
  const kmOf = (w) => w.s.reduce((a, s) => a + s.km, 0), mx = Math.max(...p.weeks.map(kmOf));
  el.innerHTML = html`${top('Laufplan', '/run')}
    <h1>${state.run.goal.name || distName(state.run.goal.dist)}</h1>
    <p class="page-sub">${p.goal.date ? `${fmtDate(keyToDate(p.goal.date).getTime())}, Woche ${Math.min(idx + 1, p.weeks.length)} von ${p.weeks.length}` : `Woche ${Math.min(idx + 1, p.weeks.length)} von ${p.weeks.length}`}</p>
    <div class="card"><div class="muted small mb">Kilometer pro Woche</div><div class="pl-bars">${p.weeks.map((w, i) => raw(`<i class="${i === idx ? 'on' : ''} ${i < idx ? 'past' : ''}" style="height:${Math.max(6, (kmOf(w) / mx) * 100).toFixed(0)}%" title="${fmtDate(keyToDate(w.ws).getTime(), false)}: ${fmt(kmOf(w), 0)} km"></i>`))}</div>
      <p class="dim small" style="margin:10px 0 0">Bis ${fmt(mx, 0)} km in der stärksten Woche. Kürzere Wochen sind Absicht: Da wird dein Körper stärker.</p></div>
    ${p.weeks.map((w, i) => ({ w, i })).filter(({ i }) => i >= idx).map(({ w, i }) => html`<h2>${i === idx && w.ws === mon ? 'Diese Woche' : `Ab ${fmtDate(keyToDate(w.ws).getTime(), false)}`}<span class="act">${w.rest ? 'Entlastung' : PHASES[w.phase][0]}, ${fmt(kmOf(w), 0)} km</span></h2>
      <div class="group">${w.s.map((s) => sesRow(s, m[s.id]))}</div>`)}
    ${idx > 0 ? html`<h2>Vergangene Wochen</h2><div class="group">${p.weeks.slice(0, idx).reverse().map((w) => { const dn = w.s.filter((s) => m[s.id].st === 'done').length; return html`<div class="li" style="cursor:default"><div class="meta"><div class="name">Ab ${fmtDate(keyToDate(w.ws).getTime(), false)}</div><div class="sub">${PHASES[w.phase][0]}</div></div><div class="end">${dn} von ${w.s.length}</div></div>`; })}</div>` : ''}
    <h2>Plan verwalten</h2>
    <div class="group"><div class="li" id="pp-adj"><div class="meta"><div class="name">Neu berechnen</div><div class="sub">Ab heute, passend zu dem, was du wirklich läufst</div></div>${raw(CHEV)}</div>
      <div class="li" data-goal><div class="meta"><div class="name">Ziel und Tage ändern</div><div class="sub">Lauftage, langer Lauf, Krafttage, Wettkampf</div></div>${raw(CHEV)}</div>
      <div class="li" id="pp-ics"><div class="meta"><div class="name">In den Kalender</div><div class="sub">Alle kommenden Läufe als Kalenderdatei</div></div>${raw(CHEV)}</div>
      <div class="li" id="pp-del"><div class="meta"><div class="name" style="color:var(--red)">Laufziel und Plan löschen</div><div class="sub">Deine Läufe bleiben erhalten</div></div></div></div>`;
  bind(el, go, () => planPage(el, go));
  $('#pp-adj').onclick = () => { adjustPlan(); save(); toast('Plan neu berechnet'); planPage(el, go); };
  $('#pp-ics').onclick = async () => { const f = new File([planICS()], 'laufplan.ics', { type: 'text/calendar' }); await shareFile(f); };
  $('#pp-del').onclick = async () => { if (!(await confirmSheet('Laufziel löschen?', 'Der Plan verschwindet, deine Läufe bleiben.', 'Löschen', true))) return; state.run.goal = null; state.run.plan = null; save(); go('/run'); };
}
export const sesRow = (s, x) => html`<div class="li ses ${x.st}" data-ses="${s.id}"><div class="wd-tag"><b>${WD[wdOf(s.d)]}</b><span>${keyToDate(s.d).getDate()}${lang() === 'en' ? '' : '.'}</span></div>
  <div class="meta"><div class="name">${s.n}</div><div class="sub">${x.run ? `${km(x.run.dist)} km in ${fmtPace(paceOf(x.run))} /km` : `${fmt(s.km, 1)} km${stLabel[x.st] ? ', ' + stLabel[x.st].toLowerCase() : ''}`}</div></div>${x.st === 'done' ? raw(`<span class="ses-ok">${I.check}</span>`) : raw(CHEV)}</div>`;
async function shareFile(f) {
  if (await shareNative(f)) return;
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function sessionSheet(id, go, after) {
  const p = state.run.plan, w = p && p.weeks.find((x) => x.s.some((s) => s.id === id)), ses = w && w.s.find((s) => s.id === id); if (!ses) return;
  const x = matchPlan(p)[id], d = describe(ses), nextDay = addDays(ses.d, 1);
  const s = sheet(html`<div class="pad"><div class="muted small">${dayName(ses.d)}, ${fmtDate(keyToDate(ses.d).getTime(), false)}</div><h3 style="font-size:24px">${ses.n}</h3>
    <div class="stats" style="background:var(--graphite)"><div><b>${fmt(ses.km, 1)}</b><span>Kilometer</span></div><div><b>${d.min || '–'}</b><span>Minuten etwa</span></div><div><b style="font-size:15px;line-height:29px;white-space:nowrap">${d.pace && /\d/.test(d.pace) ? d.pace.replace(' min/km', '').replace(' bis ', '–') : 'Gefühl'}</b><span>${d.pace && /\d/.test(d.pace) ? 'min pro km' : 'statt Tempo'}</span></div></div>
    <ol class="wsteps card" style="background:var(--graphite);margin-top:12px">${d.steps.map((t) => html`<li>${t}</li>`)}</ol>
    ${d.hr ? html`<p class="small"><b>${d.hr}.</b> <span class="muted">Der Puls zählt mehr als das Tempo, besonders bei Hitze und Hügeln.</span></p>` : ''}
    ${d.why ? html`<p class="muted small">${d.why}</p>` : ''}${d.fuel ? html`<div class="tip hold" style="margin:12px 0 0"><span>${d.fuel}</span></div>` : ''}
    ${!x.run && guideSteps(ses.q) ? html`<button class="btn primary block mt" id="ss-go">Geführt starten</button>` : ''}${x.run ? html`<button class="btn primary block mt" id="ss-run">Lauf ansehen</button>` : ses.d <= todayKey() ? html`<button class="btn ${guideSteps(ses.q) ? '' : 'primary'} block mt" id="ss-add">Als gelaufen eintragen</button>` : ''}
    ${!x.run && ses.type !== 'race' && ses.d >= todayKey() ? html`<div class="muted small mt mb">Auf einen anderen Tag schieben</div><div class="days wd" id="ss-mv">${WD.map((l, i) => { const k = addDays(w.ws, i); return html`<button data-k="${k}" class="${k === ses.d ? 'on' : ''}" ${k < todayKey() ? 'disabled' : ''}>${l}</button>`; })}</div>` : ''}</div>`);
  const gs = $('#ss-go', s); if (gs) gs.onclick = () => { s.close(); guideSession(ses, go); };
  const r = $('#ss-run', s); if (r) r.onclick = () => { s.close(); go('/run/a/' + x.run.id); };
  const a = $('#ss-add', s); if (a) a.onclick = () => { s.close(); setTimeout(() => manualSheet({ d: ses.d, km: ses.km, type: ses.type }, after), 260); };
  $$('#ss-mv button', s).forEach((b) => b.onclick = () => { if (b.dataset.k === ses.d) return; moveSession(id, b.dataset.k); save(); s.close(); toast('Verschoben'); after && after(); });
}

// ================= Import =================
// Die Dateifelder für Läufe und Strecken haben absichtlich kein accept: iOS kennt FIT und GPX nicht und würde
// genau diese Dateien ausgrauen (im Simulator mit iOS 27 geprüft).
export function importSheet(after, files = null) {
  const s = sheet(html`<div class="pad"><h3>Läufe importieren</h3>
    <div id="im-body"><p class="muted small">FIT, GPX, TCX und CSV aus jeder Uhr und App, auch gepackt als GZ. Die ZIP-Exporte von Strava, Garmin und Apple Health gehen direkt. Du kannst mehrere Dateien auf einmal wählen.</p><label class="btn primary block">Dateien wählen<input type="file" id="im-f" multiple hidden></label>
    <p class="dim tiny mt">Alles wird auf deinem Gerät gelesen, nichts wird hochgeladen. Doppelte Läufe erkennt die App von selbst.</p></div></div>`);
  $('#im-f', s).onchange = (e) => { const f = [...e.target.files]; if (f.length) work(s, f, after); };
  if (files && files.length) work(s, files, after); // aus einer anderen App geöffnet
}
async function work(s, files, after) {
  const body = $('#im-body', s), rows = [];
  body.innerHTML = '<div class="im-load"><div class="spin"></div><b id="im-n">0 Einheiten gefunden</b><span class="muted small" id="im-s"></span></div>';
  let last = 0;
  const tick = async (t) => { $('#im-n', body).textContent = `${rows.length} ${rows.length === 1 ? 'Einheit' : 'Einheiten'} gefunden`; if (t) $('#im-s', body).textContent = t; if (Date.now() - last > 60) { last = Date.now(); await new Promise((r) => setTimeout(r)); } };
  let res;
  try { res = await readFiles(files.map((f) => ({ name: f.name, blob: f })), async (raw_) => { const x = normalize(raw_); if (x.a.start && (x.a.dist || x.a.dur) && (x.a.dur == null || x.a.dur >= 60)) rows.push(x); await tick(); }, (t) => { const n = $('#im-s', body); if (n) n.textContent = t; }); }
  catch (e) { res = { found: 0, gym: 0, health: null, errors: [{ name: '', msg: e.message }] }; }
  if (!s.isConnected) return;
  const plan = planImport(rows), by = {}; for (const { a } of plan.add) by[a.sport] = (by[a.sport] || 0) + 1;
  const H = res.health || {}, hn = { weight: Object.keys(H.weight || {}).length, rest: Object.keys(H.rest || {}).length, sleep: Object.keys(H.sleep || {}).length }, hAny = hn.weight + hn.rest + hn.sleep;
  const starts = plan.add.map((r) => r.a.start), err = res.errors.length;
  const some = plan.add.length + plan.better.length + hAny > 0;
  body.innerHTML = String(html`
    <div class="group" style="background:var(--graphite)">
      ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => html`<label class="li"><div class="meta"><div class="name">${n} ${n === 1 ? SPORTS[k].one : SPORTS[k].many}</div><div class="sub">${k === 'run' ? `${km(plan.add.filter((r) => r.a.sport === 'run').reduce((a, r) => a + (r.a.dist || 0), 0), 0)} km, zählt für Plan und Auswertung` : 'Zählt für deine Belastung'}</div></div><input type="checkbox" class="switch" data-sp="${k}" checked></label>`)}
      ${plan.better.length ? html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${plan.better.length} bekannte ergänzen</div><div class="sub">Die neue Datei enthält mehr Details</div></div></div>` : ''}
      ${hAny ? html`<label class="li"><div class="meta"><div class="name">Werte aus Apple Health</div><div class="sub">${[hn.weight ? `Gewicht (${hn.weight})` : '', hn.rest ? `Ruhepuls (${hn.rest})` : '', hn.sleep ? `Schlaf (${hn.sleep})` : ''].filter(Boolean).join(', ')}. Füllt nur leere Tage.</div></div><input type="checkbox" class="switch" id="im-h" checked></label>` : ''}
    </div>
    ${starts.length ? html`<p class="muted small" style="margin:0 4px 6px">${fmtDate(Math.min(...starts), false) === fmtDate(Math.max(...starts), false) ? `Am ${fmtDate(starts[0], false)}.` : `Vom ${fmtDate(Math.min(...starts), false)} bis ${fmtDate(Math.max(...starts), false)}.`}</p>` : ''}
    ${plan.same ? html`<p class="muted small" style="margin:0 4px 6px">${plan.same} ${plan.same === 1 ? 'ist' : 'sind'} schon da und ${plan.same === 1 ? 'wird' : 'werden'} übersprungen.</p>` : ''}
    ${res.gym ? html`<p class="muted small" style="margin:0 4px 6px">${res.gym} Krafttraining${res.gym === 1 ? '' : 's'} übersprungen. Kraft trägst du in der App mit Gewichten ein, das ist genauer.</p>` : ''}
    ${err ? html`<div class="tip down" style="margin:8px 0 0"><span><b>${err === 1 ? 'Eine Datei' : `${err} Dateien`} nicht gelesen.</b> ${res.errors.slice(0, 3).map((e) => `${e.name}: ${e.msg}`).join(' · ')}${err > 3 ? ' …' : ''}</span></div>` : ''}
    ${!some && !err ? html`<div class="empty small">Nichts Neues in ${files.length === 1 ? 'dieser Datei' : 'diesen Dateien'}.</div>` : ''}
    ${some ? html`<button class="btn primary block mt" id="im-ok">Übernehmen</button>` : html`<label class="btn block mt">Andere Datei wählen<input type="file" id="im-f" multiple hidden></label>`}`);
  const f = $('#im-f', body); if (f) f.onchange = (e) => { const x = [...e.target.files]; if (x.length) work(s, x, after); };
  const ok = $('#im-ok', body); if (!ok) return;
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = 'Übernehme …';
    const off = new Set($$('[data-sp]', body).filter((c) => !c.checked).map((c) => c.dataset.sp)), before = fresh().xp;
    plan.add = plan.add.filter((r) => !off.has(r.a.sport));
    await commitImport(plan, putTrack);
    const h = hAny && $('#im-h', body).checked ? applyHealth(H) : null;
    // Der Plan entstand ohne Läufe und kannte deinen Stand noch nicht: jetzt passend neu rechnen
    const redo = state.run.plan && state.run.plan.blind && fitness(); if (redo) adjustPlan();
    save(); const xp = fresh().xp - before, n = plan.add.length;
    s.close(); after && after();
    toast(n ? `${n} ${n === 1 ? 'Einheit' : 'Einheiten'} übernommen${mod('game') && xp > 0 ? `, +${Math.round(xp).toLocaleString(LOC())} XP` : ''}${redo ? '. Dein Laufplan passt sich an' : ''}` : h ? 'Gesundheitswerte übernommen' : plan.better.length ? 'Läufe ergänzt' : 'Nichts übernommen', 3200);
  };
}

// ================= Von Hand eintragen und bearbeiten =================
export function manualSheet(pre, after, act = null) {
  const loc = (ts) => { const d = new Date(ts); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const at = act ? act.start : pre && pre.d && pre.d !== todayKey() ? keyToDate(pre.d).getTime() + 18 * 36e5 : Date.now() - 45 * 60000;
  const d = { sport: act ? act.sport : 'run', type: act ? typeOf(act) : (pre && pre.type) || 'easy', rpe: act ? act.rpe : null, indoor: act ? !!act.indoor : false };
  const s = sheet(html`<div class="pad"><h3>${act ? 'Bearbeiten' : 'Lauf eintragen'}</h3>
    <div class="chips" id="mn-sp">${['run', 'ride', 'walk', 'hike', 'swim', 'other'].map((k) => html`<button class="chip ${k === d.sport ? 'on' : ''}" data-v="${k}">${SPORTS[k].n}</button>`)}</div>
    <div class="field mt"><label>Wann?</label><input class="inp" type="datetime-local" id="mn-at" value="${loc(at)}" max="${loc(Date.now())}"></div>
    <div class="field"><label>Strecke in km</label><input class="inp" id="mn-km" inputmode="decimal" value="${act ? (act.dist ? String(Math.round(act.dist / 10) / 100).replace('.', SEP()) : '') : pre && pre.km ? String(pre.km).replace('.', SEP()) : ''}" placeholder="8,2"></div>
    <div class="field"><label>Zeit</label>${timeIn('mn-t', act ? act.dur : null)}</div>
    <div class="row gap"><div class="field grow"><label>Puls im Schnitt</label><input class="inp" id="mn-hr" inputmode="numeric" value="${act ? act.hr ?? '' : ''}" placeholder="–"></div><div class="field grow"><label>Höhenmeter</label><input class="inp" id="mn-up" inputmode="numeric" value="${act ? act.up ?? '' : ''}" placeholder="–"></div></div>
    <div id="mn-run"><div class="field"><label>Art</label><div class="chips wrap" id="mn-ty">${Object.entries(TYPES).map(([k, t]) => html`<button class="chip ${k === d.type ? 'on' : ''}" data-v="${k}">${t.s}</button>`)}</div></div>
      <label class="li" style="padding:6px 0 14px"><div class="meta"><div class="name">Laufband</div></div><input type="checkbox" class="switch" id="mn-in" ${d.indoor ? 'checked' : ''}></label></div>
    <div class="field"><label>Wie anstrengend war es? 1 ist Spazieren, 10 ist alles gegeben</label><div class="days rpe" id="mn-rpe">${Array.from({ length: 10 }, (_, i) => html`<button data-v="${i + 1}" class="${d.rpe === i + 1 ? 'on' : ''}">${i + 1}</button>`)}</div></div>
    <button class="btn primary block" id="mn-ok">Speichern</button></div>`);
  const seg = (id, key, cb) => $$(`#${id} button`, s).forEach((b) => b.onclick = () => { const v = key === 'rpe' ? +b.dataset.v : b.dataset.v; d[key] = key === 'rpe' && d.rpe === v ? null : v; $$(`#${id} button`, s).forEach((x) => x.classList.toggle('on', String(d[key]) === x.dataset.v)); cb && cb(); });
  const vis = () => { $('#mn-run', s).hidden = d.sport !== 'run'; };
  seg('mn-sp', 'sport', vis); seg('mn-ty', 'type'); seg('mn-rpe', 'rpe'); vis();
  $('#mn-ok', s).onclick = () => {
    const dist = num($('#mn-km', s).value), dur = readTime('mn-t', s), start = new Date($('#mn-at', s).value).getTime(), hr = num($('#mn-hr', s).value), up = num($('#mn-up', s).value);
    if (!Number.isFinite(start) || start > Date.now() + 36e5) { toast('Bitte ein Datum in der Vergangenheit wählen'); return; }
    if (!dur || (d.sport === 'run' && !dist)) { toast(d.sport === 'run' ? 'Strecke und Zeit fehlen noch' : 'Die Zeit fehlt noch'); return; }
    if (d.sport === 'run') { const p = dur / dist; if (p < 140 || p > 1500) { toast(`Das wären ${fmtPace(p)} min/km. Prüf Strecke und Zeit.`, 3500); return; } }
    if (hr && (hr < 40 || hr > 230)) { toast('Der Puls passt nicht'); return; }
    const o = act || { id: uid('a'), src: 'Von Hand' };
    Object.assign(o, { sport: d.sport, start, dist: dist ? Math.round(dist * 1000) : null, dur, hr: hr || null, up: up ?? null, rpe: d.rpe, indoor: $('#mn-in', s).checked, type: d.sport === 'run' ? d.type : null });
    if (!act || !o.el) o.el = dur;
    if (!act) state.activities.push(o);
    state.activities.sort((x, y) => x.start - y.start); if (!o.auto) o.auto = autoType(o, state.activities);
    save(); s.close(); toast(act ? 'Gespeichert' : `${SPORTS[d.sport].one} eingetragen`); after && after();
  };
}

// ================= Alle Einheiten =================
export function listPage(el, go) {
  const by = {}; for (const a of [...state.activities].reverse()) (by[new Date(a.start).toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })] ||= []).push(a);
  el.innerHTML = html`${top('Alle Einheiten', '/run')}${Object.entries(by).map(([t, L]) => { const R = L.filter((a) => a.sport === 'run'); return html`<h2>${t}<span class="act">${km(R.reduce((a, x) => a + (x.dist || 0), 0), 0)} km gelaufen</span></h2>${L.map(row)}`; })}`;
  bind(el, go, () => listPage(el, go));
}

// ================= Einzelansicht =================
export async function detailPage(el, id, go) {
  const a = state.activities.find((x) => x.id === id); if (!a) { go('/run'); return; }
  const run = a.sport === 'run', p = paceOf(a), prs = ((fresh().byA[id] || {}).prs || []), t = typeOf(a), z = a.hz ? zoneTime([a]) : null, zs = z ? z.reduce((x, y) => x + y, 0) : 0, Z = zones();
  const sp = a.splits || [], fast = Math.min(...sp.map((x) => x[0])), slow = Math.max(...sp.map((x) => x[0]));
  el.innerHTML = html`<div class="top"><button class="iconbtn" data-back="/run" aria-label="Zurück">${raw(I.back)}</button><div class="grow"></div><button class="iconbtn" id="ac-menu" aria-label="Mehr">${raw(I.dots)}</button></div>
    <h1>${a.name || (run ? TYPES[t].n : SPORTS[a.sport].one)}</h1>
    <p class="page-sub">${new Date(a.start).toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${new Date(a.start).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })} Uhr</p>
    <div class="mo-hero run-hero"><b>${a.dist ? km(a.dist, 2) : durLabel(a.dur)}</b><span>${a.dist ? 'Kilometer' : ''}</span></div>
    <div class="stats"><div><b>${fmtTime(a.dur)}</b><span>Zeit${a.el - a.dur > 60 ? `, mit Pausen ${fmtTime(a.el)}` : ''}</span></div><div><b>${run || a.sport === 'walk' || a.sport === 'hike' ? fmtPace(p) : a.dist ? fmt(a.dist / a.dur * 3.6, 1) : '–'}</b><span>${run || a.sport === 'walk' || a.sport === 'hike' ? 'min pro km' : 'km/h'}</span></div><div><b>${a.hr || '–'}</b><span>Puls im Schnitt</span></div></div>
    <div class="stats mt"><div><b>${a.up ?? '–'}</b><span>Höhenmeter</span></div><div><b>${fmt(kcalOf(a), 0)}</b><span>kcal${a.kcal ? '' : ' geschätzt'}</span></div><div><b>${a.cad || '–'}</b><span>Schritte pro min</span></div></div>
    ${prs.length ? html`<h2>Neue Bestzeiten</h2>${prs.sort((x, y) => y.d - x.d).map((r) => html`<div class="pr"><div class="medal">${raw(IC.flag)}</div><div class="grow"><b>${distName(r.d)} in ${fmtTime(r.sec)}</b><div class="muted small">${fmtTime(r.prev - r.sec)} schneller als vorher</div></div></div>`)}` : ''}
    <div id="ac-track"></div>
    ${run ? html`<h2>Art und Gefühl</h2><div class="chips wrap" id="ac-ty">${Object.entries(TYPES).map(([k, x]) => html`<button class="chip ${k === t ? 'on' : ''}" data-v="${k}">${x.s}</button>`)}</div>
      <div class="days rpe mt" id="ac-rpe" aria-label="Anstrengung von 1 bis 10">${Array.from({ length: 10 }, (_, i) => html`<button data-v="${i + 1}" class="${a.rpe === i + 1 ? 'on' : ''}">${i + 1}</button>`)}</div><p class="dim small" style="margin:8px 4px 0">Anstrengung: 1 ist Spazieren, 10 ist alles gegeben.</p>` : ''}
    ${z ? html`<h2>Pulszonen</h2><div class="card zones">${Z.map((x, i) => html`<div class="zn"><span>${x.n}</span><div class="bar-h"><div class="z${i + 1}" style="width:${((z[i] / zs) * 100).toFixed(1)}%"></div></div><b>${Math.round((z[i] / zs) * 100)} %</b><em>${x.from}–${x.to}</em></div>`)}</div>` : ''}
    ${a.dec != null && a.dur >= 2400 && t !== 'interval' && t !== 'tempo' ? html`<div class="insight">${dot(a.dec <= 5 ? 'ok' : 'warn')}<span><b>Puls ${a.dec <= 0 ? 'bleibt stabil' : `steigt um ${fmt(a.dec, 1)} %`}</b><br><span class="muted small">${a.dec <= 5 ? 'Bei gleichem Tempo bleibt dein Puls in der zweiten Hälfte ruhig. Diese Dauer hast du im Griff.' : 'In der zweiten Hälfte musste dein Herz mehr arbeiten. Normal bei Hitze oder wenn du zu schnell gestartet bist.'}</span></span></div>` : ''}
    ${sp.length > 1 ? html`<h2>Kilometer</h2><div class="card splits">${sp.map(([s, h, u], i) => html`<div class="sp"><span>${i + 1}</span><div class="bar-h"><div class="${s === fast ? 'best' : ''}" style="width:${slow === fast ? 80 : (40 + 60 * ((slow - s) / (slow - fast))).toFixed(0)}%"></div></div><b>${fmtPace(s)}</b><em>${h ? h : ''}</em><em>${u ? `+${u} m` : ''}</em></div>`)}<div class="sp head"><span>km</span><div></div><b>min/km</b><em>Puls</em><em>Anstieg</em></div></div>` : ''}
    <h2>Notiz</h2><textarea class="inp" id="ac-note" rows="3" placeholder="Wetter, Schuhe, Gefühl …">${a.note || ''}</textarea>
    <p class="dim small" style="margin:12px 4px 0">Quelle: ${a.src}</p>`;
  $('#ac-note').onchange = (e) => { a.note = e.target.value.trim() || null; save(); };
  $$('#ac-ty button').forEach((b) => b.onclick = () => { a.type = b.dataset.v; save(); detailPage(el, id, go); });
  $$('#ac-rpe button').forEach((b) => b.onclick = () => { a.rpe = a.rpe === +b.dataset.v ? null : +b.dataset.v; save(); $$('#ac-rpe button').forEach((x) => x.classList.toggle('on', +x.dataset.v === a.rpe)); });
  $('#ac-menu').onclick = () => {
    const s = sheet(html`<div class="pad"><div class="menu"><button class="btn" id="m-n">Umbenennen</button><button class="btn" id="m-e">Bearbeiten</button>${a.dist ? html`<button class="btn" id="m-s">Als Bild teilen</button>` : ''}<button class="btn" id="m-d" style="color:var(--red)">Löschen</button></div></div>`);
    $('#m-n', s).onclick = () => { s.close(); setTimeout(() => { const n = sheet(html`<div class="pad"><h3>Name</h3><div class="field mt"><input class="inp" id="nm" value="${a.name || ''}" maxlength="60" placeholder="Zum Beispiel Runde am Fluss"></div><button class="btn primary block" id="nm-ok">Speichern</button></div>`); $('#nm-ok', n).onclick = () => { a.name = $('#nm', n).value.trim() || null; a.edited = true; save(); n.close(); detailPage(el, id, go); }; }, 260); };
    $('#m-e', s).onclick = () => { s.close(); setTimeout(() => manualSheet(null, () => detailPage(el, id, go), a), 260); };
    const sh = $('#m-s', s); if (sh) sh.onclick = () => { s.close(); shareRun(a); };
    $('#m-d', s).onclick = async () => { s.close(); if (!(await confirmSheet('Einheit löschen?', 'Das lässt sich nicht rückgängig machen.', 'Löschen', true))) return; state.activities = state.activities.filter((x) => x !== a); forget(a.start); delTrack(id); save(); toast('Gelöscht'); go('/run'); };
  };
  const tr = a.trk ? await getTrack(id) : null, box = $('#ac-track', el); if (!tr || !box) return;
  box.innerHTML = String(html`${tr.p && tr.p.length > 5 ? html`<h2>Strecke</h2><div class="card">${raw(routeSVG(tr.p))}</div>` : ''}<h2>Verlauf</h2><div class="card" id="ac-ch"></div>`);
  plots($('#ac-ch', el), tr, a);
}
// Streckenverlauf als Linie, bewusst ohne Karte: Dafür müssten deine Orte an einen Kartendienst gehen
export function routeSVG(P, mark = true) {
  const c = Math.cos((P[0][0] * Math.PI) / 180), X = P.map((p) => p[1] * c), Y = P.map((p) => -p[0]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0 || 1e-6, h = Math.max(...Y) - y0 || 1e-6, k = Math.min(300 / w, 190 / h), ox = (320 - w * k) / 2, oy = (210 - h * k) / 2;
  const q = P.map((_, i) => [ox + (X[i] - x0) * k, oy + (Y[i] - y0) * k]);
  return `<svg class="route" viewBox="0 0 320 210" role="img" aria-label="Verlauf der Strecke"><path d="${q.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('')}"/>${mark ? `<circle class="a" cx="${q[0][0]}" cy="${q[0][1]}" r="4.5"/><circle class="b" cx="${q.at(-1)[0]}" cy="${q.at(-1)[1]}" r="4.5"/>` : ''}</svg>`;
}
// Tempo, Puls und Höhe untereinander, mit gemeinsamer Ableselinie
function plots(box, tr, a) {
  const D = tr.d, n = D.length, w = Math.max(3, Math.round(n / 60)), v = D.map((_, i) => { const i0 = Math.max(0, i - w), i1 = Math.min(n - 1, i + w), dt = tr.t[i1] - tr.t[i0]; return dt > 0 ? (D[i1] - D[i0]) / dt : null; });
  const run = a.sport !== 'ride' && a.sport !== 'swim', S = [];
  S.push(run ? { n: 'Tempo', y: v.map((x) => (x > 0.7 ? 1000 / x : null)), f: (x) => `${fmtPace(x)} /km`, inv: true } : { n: 'Tempo', y: v.map((x) => (x == null ? null : x * 3.6)), f: (x) => `${fmt(x, 1)} km/h` });
  if (tr.h) S.push({ n: 'Puls', y: tr.h, f: (x) => `${Math.round(x)}` });
  if (tr.e) S.push({ n: 'Höhe', y: tr.e, f: (x) => `${Math.round(x)} m`, area: true });
  const W = 320, H = 74, X = (i) => (D[i] / D[n - 1]) * W;
  const draw = (s) => {
    const ok = s.y.filter((x) => x != null).sort((p, q) => p - q); if (ok.length < 5) return '';
    let lo = ok[Math.floor(ok.length * 0.03)], hi = ok[Math.floor(ok.length * 0.97)]; const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    const Y = (x) => { const f = Math.max(0, Math.min(1, (x - lo) / (hi - lo))); return 4 + (s.inv ? f : 1 - f) * (H - 8); };
    let d = '', on = false; s.y.forEach((x, i) => { if (x == null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x).toFixed(1)}`; on = true; });
    return `<div class="pl" data-s="${S.indexOf(s)}"><div class="pl-h"><span>${s.n}</span><b></b></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line class="grid" x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}"/>${s.area ? `<path class="ar" d="${d}L${W},${H}L0,${H}Z"/>` : ''}<path class="ln" d="${d}"/><line class="cur" y1="0" y2="${H}" x1="-9" x2="-9"/></svg></div>`;
  };
  box.innerHTML = S.map(draw).join('') + `<div class="pl-x"><span>0 km</span><span id="pl-at"></span><span>${km(a.dist)} km</span></div>`;
  const mean = (s) => { const k = s.y.filter((x) => x != null); return k.reduce((x, y) => x + y, 0) / k.length; };
  const set = (i) => { $$('.pl', box).forEach((p) => { const s = S[+p.dataset.s]; $('b', p).textContent = i == null ? (s.n === 'Tempo' && run ? `Ø ${s.f(paceOf(a))}` : s.n === 'Höhe' ? '' : `Ø ${s.f(s.n === 'Puls' ? a.hr : mean(s))}`) : s.y[i] == null ? '–' : s.f(s.y[i]); const c = $('.cur', p), x = i == null ? -9 : X(i); c.setAttribute('x1', x); c.setAttribute('x2', x); c.style.visibility = i == null ? 'hidden' : 'visible'; }); $('#pl-at', box).textContent = i == null ? 'Zum Ablesen wischen' : `bei km ${fmt((D[i] / D[n - 1]) * a.dist / 1000, 1)}`; };
  const mv = (e) => { const r = $('svg', box).getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * D[n - 1]; let i = D.findIndex((x) => x >= f); if (i < 0) i = n - 1; set(i); };
  box.onpointerdown = mv; box.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.pressure > 0 || e.buttons) mv(e); }; box.onpointerleave = () => set(null);
  set(null);
}
async function shareRun(a) {
  try { await document.fonts.load('800 40px Archivo'); } catch { /* egal */ }
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), acc = shareInk();
  try { x.fontStretch = 'expanded'; } catch { /* älteres Safari */ }
  const sans = '-apple-system, system-ui, sans-serif', T = (t, px, py, w, s, f, c) => { x.font = `${w} ${s}px ${f}`; x.fillStyle = c; x.fillText(t, px, py); };
  x.fillStyle = shareBg(); x.fillRect(0, 0, W, H); const g = x.createRadialGradient(W * 0.8, 100, 0, W * 0.8, 100, 1000); g.addColorStop(0, acc + '44'); g.addColorStop(1, '#00000000'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.textAlign = 'center'; T('Zenit', W / 2, 170, 800, 72, 'Archivo, sans-serif', '#ededef'); T(fmtDate(a.start), W / 2, 240, 600, 40, sans, acc);
  T(km(a.dist, 2), W / 2, 620, 800, 250, 'Archivo, sans-serif', '#fff'); T('Kilometer', W / 2, 700, 600, 46, sans, '#8b8b91');
  [[fmtTime(a.dur), 'Zeit'], [a.sport === 'run' ? fmtPace(paceOf(a)) : fmt(a.dist / a.dur * 3.6, 1), a.sport === 'run' ? 'min pro km' : 'km/h'], [a.up != null ? String(a.up) : String(Math.round(kcalOf(a))), a.up != null ? 'Höhenmeter' : 'kcal']].forEach(([v, l], i) => { const px = 200 + i * 340; T(v, px, 930, 800, v.length > 6 ? 62 : 78, 'Archivo, sans-serif', '#ededef'); T(l, px, 985, 500, 34, sans, '#8b8b91'); });
  await shareCanvas(cv, `lauf-${todayKey(new Date(a.start))}.png`, 'Mein Lauf');
}

// ================= Auswertung =================
const insightList = (max = 99) => html`${insights().slice(0, max).map((x) => html`<div class="insight">${dot(x.lv)}<span><b>${x.t}</b><br><span class="muted small">${x.s}</span></span></div>`)}`;
let wkSel = null;
export function statsPage(el, go) {
  const g = state.run.goal, aim = g && !g.base && g.dist, dist = aim || 10000, up = aim ? (g.course || {}).up ?? g.up ?? 0 : 0;
  const R = runs(); if (!R.length) { go('/run'); return; }
  const f = fitness(), P = paces(f), W = weeksKm(12), mx = Math.max(1, ...W.map((w) => w.km)), rec = records(), Z = zones(), M = R.filter((a) => Date.now() - a.start <= 28 * 864e5), z = zoneTime(M), zs = z.reduce((a, b) => a + b, 0), L = loadNow(), ser = loadSeries(84).filter((s) => s.n >= 14), ref = refHr(), H = hrMax(), Q = hrRest();
  const rp = R.filter((a) => Date.now() - a.start <= 180 * 864e5).map((a) => ({ x: a.start, y: refPace(a, ref) })).filter((p) => p.y && p.y < 900);
  const far = Math.max(...R.filter((a) => Date.now() - a.start <= 84 * 864e5).map((a) => a.dist), 0); // Prognosen nur für Strecken, die in Reichweite sind
  if (wkSel == null || wkSel > 11) wkSel = 11;
  el.innerHTML = html`${top('Auswertung', '/run')}
    <div id="rn-hero"></div><h2>Wie läuft's?</h2>
    ${insightList()}
    ${f ? html`<h2>Das ist heute drin ${up ? html`<span class="act">Flache Strecke</span>` : ''}</h2><div class="group">${[5000, 10000, 21097.5, 42195].filter((d) => d <= 10000 || far >= d * 0.35 || (state.run.goal || {}).dist === d).map((d) => { const p = predict(d, { fit: f }); return html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${distName(d)}</div><div class="sub">${fmtTime(p.lo)} bis ${fmtTime(p.hi)}</div></div><div class="end"><b class="d big-t">${fmtTime(p.t)}</b><br><span class="small">${fmtPace(p.t / (d / 1000))} /km</span></div></div>`; })}</div>
      <p class="dim small" style="margin:0 4px">${f.best ? `Grundlage: ${distName(f.best.dist)} in ${fmtTime(f.best.sec)} am ${fmtDate(f.best.a.start, false)}` : 'Grundlage: Verhältnis von Puls und Tempo'}${f.byHr && f.best && f.byHr > f.best.v ? ', dazu Puls und Tempo deiner ruhigen Läufe' : ''}. Ein Testlauf über 5 km macht das genauer.</p>` : ''}
    ${P ? html`<h2>Dein Trainingstempo</h2><div class="group">${[['easy', 'Locker und lang', 'Unterhalten geht problemlos'], ['tempo', 'Schwelle', 'Zügig, nur noch kurze Sätze'], ['interval', 'Intervalle', 'Hart, 3 bis 5 Minuten durchhalten']].map(([k, n, s]) => { const h = hrFor(k); return html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${n}</div><div class="sub">${s}, Puls ${h[0]} bis ${h[1]}</div></div><div class="end"><b class="d">${fmtPace(P[k][0])}–${fmtPace(P[k][1])}</b></div></div>`; })}</div>` : ''}
    <h2>Kilometer pro Woche</h2><div class="card"><div class="wk-read" id="st-read"></div><div class="wk12">${W.map((w, i) => html`<button data-i="${i}" class="${i === wkSel ? 'on' : ''}" aria-label="Woche ab ${fmtDate(w.ws, false)}: ${fmt(w.km, 1)} km"><i style="height:${Math.max(w.km ? 3 : 0, (w.km / mx) * 100).toFixed(1)}%"></i></button>`)}</div><div class="pl-x"><span>${fmtDate(W[0].ws, false)}</span><span>Diese Woche</span></div></div>
    <h2>Belastung</h2><div class="card"><div class="muted small">Kraft und Laufen zusammen</div><b>${L.ready ? L.t : 'Noch zu wenig Daten'}</b><p class="muted small">${L.ready ? L.s : 'Ab drei Wochen mit Einträgen siehst du hier, ob du zu schnell steigerst.'}</p>${ser.length > 13 ? raw(loadSVG(ser)) : ''}
      ${ser.length > 13 ? html`<div class="key"><span><u></u>Gewöhnung, 6 Wochen</span><span><u class="dash"></u>Belastung, 7 Tage</span></div>` : ''}</div>
    ${zs > 1800 ? html`<h2>Pulszonen <span class="act">4 Wochen</span></h2><div class="card zones">${Z.map((x, i) => html`<div class="zn"><span>${x.n}</span><div class="bar-h"><div class="z${i + 1}" style="width:${((z[i] / zs) * 100).toFixed(1)}%"></div></div><b>${Math.round((z[i] / zs) * 100)} %</b><em>${x.from}–${x.to}</em></div>`)}</div>` : ''}
    ${rp.length > 2 ? html`<h2>Tempo bei Puls ${ref}</h2><div class="card">${raw(paceSVG(rp))}<p class="muted small">Der ehrlichste Blick auf deine Ausdauer: Steigt die Linie, läufst du bei gleicher Anstrengung schneller. Einzelne Ausreißer sind normal.</p></div>` : ''}
    ${Object.keys(rec).length ? html`<h2>Bestzeiten</h2><div class="group">${DISTS.filter(([d]) => rec[d]).map(([d, n]) => html`<div class="li" data-act="${rec[d].id}"><div class="meta"><div class="name">${n}</div><div class="sub">${fmtDate(rec[d].start)}</div></div><div class="end"><b class="d big-t">${fmtTime(rec[d].sec)}</b><br><span class="small">${fmtPace(rec[d].sec / (d / 1000))} /km</span></div></div>`)}</div>` : ''}
    <h2>Deine Pulswerte</h2><div class="group">
      <label class="li"><div class="meta"><div class="name">Maximalpuls</div><div class="sub">${H.src}</div></div><input class="inp num-in" id="hr-mx" inputmode="numeric" value="${state.run.hrMax ?? ''}" placeholder="${H.v}"></label>
      <label class="li"><div class="meta"><div class="name">Ruhepuls</div><div class="sub">${Q.src}</div></div><input class="inp num-in" id="hr-rs" inputmode="numeric" value="${state.run.hrRest ?? ''}" placeholder="${Q.v}"></label></div>
    <p class="dim small" style="margin:0 4px">Daraus werden Zonen, Tempo und Belastung berechnet. Leer lassen heißt: Die App schätzt selbst. Alle Werte sind Orientierung und kein ärztlicher Rat.</p>`;
  mountHero($('#rn-hero', el), { id: 'lauf', label: `${distName(dist)}, heute möglich`, pts: runSeries(dist, Date.now(), up), low: true, num: (y) => fmtTime(y), delta: (a, b) => (Math.abs(b - a) < 1 ? { t: 'Unverändert' } : { t: `${fmtTime(Math.abs(b - a))} ${b < a ? 'schneller' : 'langsamer'}`, up: b < a }),
    info: ['So schnell könntest du diese Strecke nach heutigem Stand laufen. Berechnet aus deinen besten Abschnitten, dem Verhältnis von Puls und Tempo und deinem Umfang.', 'Es ist eine Schätzung. Ein Testlauf über 5 km macht sie deutlich genauer.', ...(up ? [`Die ${fmt(up, 0)} Höhenmeter deiner Zielstrecke sind eingerechnet.`] : [])],
    empty: R.length ? 'Nach dem zweiten Lauf siehst du hier deinen Verlauf.' : 'Mit deinem ersten Lauf bekommst du hier eine Prognose.' });
  bind(el, go, () => statsPage(el, go));
  const read = () => { const w = W[wkSel]; $('#st-read', el).innerHTML = String(html`<b>${fmt(w.km, 1)} km</b><span>${w.now ? 'Diese Woche' : `Ab ${fmtDate(w.ws, false)}`}, ${w.n} ${w.n === 1 ? 'Lauf' : 'Läufe'}${w.n > 1 ? `, bis ${fmt(w.long, 1)} km` : ''}</span>`); };
  $$('.wk12 button', el).forEach((b) => b.onclick = () => { wkSel = +b.dataset.i; $$('.wk12 button', el).forEach((x) => x.classList.toggle('on', x === b)); read(); }); read();
  const hr = (id, key, lo, hi) => { $(id).onchange = (e) => { const v = num(e.target.value); if (v && (v < lo || v > hi)) { toast(`Bitte zwischen ${lo} und ${hi}`); e.target.value = state.run[key] ?? ''; return; } state.run[key] = v; save(); statsPage(el, go); }; };
  hr('#hr-mx', 'hrMax', 140, 225); hr('#hr-rs', 'hrRest', 30, 100);
}
function loadSVG(S) {
  const W = 320, H = 110, mx = Math.max(10, ...S.map((s) => Math.max(s.fit, s.fat))) * 1.08, X = (i) => (i / (S.length - 1)) * W, Y = (v) => H - 4 - (v / mx) * (H - 10), p = (k) => S.map((s, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(s[k]).toFixed(1)}`).join('');
  return `<svg class="load" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Verlauf von Gewöhnung und Belastung"><line class="grid" x1="0" x2="${W}" y1="${H - 4}" y2="${H - 4}"/><path class="fat" d="${p('fat')}"/><path class="fit" d="${p('fit')}"/></svg><div class="pl-x"><span>${fmtDayKey(S[0].k)}</span><span>Heute</span></div>`;
}
function paceSVG(P) {
  const W = 320, H = 120, ys = P.map((p) => p.y), lo = Math.min(...ys) - 8, hi = Math.max(...ys) + 8, x0 = P[0].x, x1 = P.at(-1).x || x0 + 1, X = (x) => 6 + ((x - x0) / (x1 - x0 || 1)) * (W - 12), Y = (y) => 6 + ((y - lo) / (hi - lo)) * (H - 12);
  const sm = P.map((p, i) => ({ x: p.x, y: P.slice(Math.max(0, i - 2), i + 3).reduce((a, q) => a + q.y, 0) / P.slice(Math.max(0, i - 2), i + 3).length }));
  return `<div class="row between small muted"><span>${fmtPace(lo + 8)} /km</span><span>schneller</span></div><svg class="load" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tempo bei gleichem Puls im Verlauf">${P.map((p) => `<circle class="pt" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3"/>`).join('')}<path class="fit" d="${sm.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')}"/></svg><div class="row between small muted"><span>${fmtPace(hi - 8)} /km</span><span>langsamer</span></div><div class="pl-x"><span>${fmtDate(x0, false)}</span><span>${fmtDate(P.at(-1).x, false)}</span></div>`;
}

// ================= Renneinteilung =================
export function racePage(el, go) {
  const g = state.run.goal; if (!g || !g.time) { go('/run'); return; }
  const c = g.course && g.course.up != null ? g.course : courseFromClimbs(g.dist, g.climbs || []), S = raceSplits(c, g.time), flat = !c.up, avg = g.time / (g.dist / 1000), mark = (k) => S.find((s) => s.km === k), fuel = Math.max(0, Math.floor((g.time - 1500) / 1800));
  el.innerHTML = html`${top('Renneinteilung', '/run')}
    <h1>${g.name || distName(g.dist)}</h1><p class="page-sub">${fmtTime(g.time)}, im Schnitt ${fmtPace(avg)} min/km</p>
    ${c.prof && c.up ? html`<div class="card"><div class="row between mb"><b>Höhenprofil</b><span class="muted small">${g.course && g.course.up != null || !(g.up > c.up) ? `${c.up} Höhenmeter` : `${c.up} von ${g.up} Höhenmetern`}</span></div>${raw(profSVG(c))}</div>` : ''}
    <div class="tip up" style="margin:0 0 12px"><span>${flat ? 'Ohne Höhendaten rechnet die App mit einer flachen Strecke. Trag unter „Ziel ändern“ die Anstiege ein, dann passt die Einteilung.' : 'Gleiche Anstrengung statt gleiches Tempo: bergauf bewusst langsamer, das holst du bergab und im Flachen wieder rein.'}</span></div>
    <div class="card race-t"><div class="rt head"><span>km</span><b>min/km</b><em>Anstieg</em><u>Durchgang</u></div>${S.map((s) => html`<div class="rt ${s.pace > avg + 15 ? 'hard' : ''}"><span>${s.len < 950 ? fmt(s.km - 1 + s.len / 1000, 1) : s.km}</span><b>${fmtPace(s.pace)}</b><em>${s.up > 4 ? `+${s.up} m` : s.down > 8 ? `−${s.down} m` : ''}</em><u>${fmtTime(s.cum)}</u></div>`)}</div>
    <h2>Dein Renntag</h2><div class="group">
      ${[['Start', `Die ersten 2 km höchstens im geplanten Tempo${mark(2) ? `, bei km 2 zeigt die Uhr etwa ${fmtTime(mark(2).cum)}` : ''}. Zu schnell starten kostet hinten doppelt.`],
        ...(g.time > 4500 ? [['Verpflegung', `${fuel} ${fuel === 1 ? 'Gel' : 'Gels'}: das erste nach etwa 35 Minuten, dann alle 30 Minuten, immer mit Wasser. Nimm nur, was du im Training probiert hast.`]] : []),
        ['Frühstück', '3 Stunden vorher, viel Kohlenhydrate, wenig Fett und Ballaststoffe. Nichts Neues ausprobieren.'], ['Schuhe und Kleidung', 'Eingelaufen und getestet. Zieh dich an, als wären es 8 Grad mehr.'], ['Schluss', `Ab km ${Math.round((g.dist / 1000) * 0.8)} zählt nur noch der Kopf: Teil dir den Rest in einzelne Kilometer.`]].map(([t, s]) => html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${t}</div><div class="sub">${s}</div></div></div>`)}</div>`;
}
function profSVG(c) {
  const W = 320, H = 90, P = c.prof, lo = Math.min(...P.map((p) => p[1])), hi = Math.max(lo + 30, ...P.map((p) => p[1])), d = P.map((p, i) => `${i ? 'L' : 'M'}${((p[0] / c.dist) * W).toFixed(1)},${(H - 6 - ((p[1] - lo) / (hi - lo)) * (H - 14)).toFixed(1)}`).join('');
  return `<svg class="load" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Höhenprofil"><path class="ar" d="${d}L${W},${H}L0,${H}Z"/><path class="fit" d="${d}"/></svg><div class="pl-x"><span>${lo} bis ${Math.max(...P.map((p) => p[1]))} m</span><span>${km(c.dist)} km</span></div>`;
}
