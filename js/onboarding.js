// Einrichtung beim ersten Start: Ziel, Körper, Alltag, Training, Geräte, Lieblingsübungen, Kraft-Check, Ergebnis.
// Dieselben Schritte lassen sich später einzeln im Profil ändern (editSetup).
import { state, save, setBW, currentBW } from './store.js';
import { getEx, e1rm, perHand, lastInfo, shortName, GROUPS, EQUIP } from './data.js';
import { standardFor, strengthColor } from './strength.js';
import { bodySVG, legsSVG } from './body.js';
import { calcNeeds, ACT, setGoals } from './nutrition.js';
import { GOALS, goalOf, EXPS, repsFor } from './goals.js';
import { GEAR, ALL_GEAR, PRESETS, presetOf, canDo, SPLITS, splitFor, buildPlans, applyPlans, untouched, minutesFor, popular } from './planner.js';
import { thumb } from './exlib.js';
import { $, $$, html, raw, num, fmt, uid, sheet, toast } from './util.js';
import { celebrate } from './fx.js';
import { refreshQuests } from './game.js';

// Kraft-Check: gezeigt werden die ersten zwei Varianten, die mit deinen Geräten gehen
const LIFTS = [
  ['chest', 'Brust', [['Barbell_Bench_Press_-_Medium_Grip', 'Bankdrücken'], ['Incline_Dumbbell_Press', 'Schrägbank KH'], ['Dumbbell_Bench_Press', 'Flach KH'], ['Machine_Bench_Press', 'Maschine']], ['chest']],
  ['back', 'Rücken', [['Wide-Grip_Lat_Pulldown', 'Latziehen'], ['Seated_Cable_Rows', 'Rudern Kabel'], ['Bent_Over_Barbell_Row', 'Rudern LH'], ['One-Arm_Dumbbell_Row', 'Rudern KH']], ['lats', 'midback']],
  ['shoulders', 'Schultern', [['Dumbbell_Shoulder_Press', 'Kurzhantel'], ['Machine_Shoulder_Military_Press', 'Maschine'], ['Standing_Military_Press', 'Langhantel']], ['shoulders']],
  ['biceps', 'Bizeps', [['Dumbbell_Bicep_Curl', 'Kurzhantel'], ['EZ-Bar_Curl', 'SZ-Stange'], ['Barbell_Curl', 'Langhantel']], ['biceps']],
  ['triceps', 'Trizeps', [['Triceps_Pushdown_-_Rope_Attachment', 'Seil'], ['Triceps_Pushdown', 'Stange'], ['Standing_Dumbbell_Triceps_Extension', 'KH über Kopf']], ['triceps']],
  ['legs', 'Beine', [['Barbell_Squat', 'Kniebeuge'], ['Leg_Press', 'Beinpresse'], ['Dumbbell_Squat', 'Kniebeuge KH']], ['quads', 'glutes']],
  ['hams', 'Beinbeuger', [['Lying_Leg_Curls', 'Liegend'], ['Seated_Leg_Curl', 'Sitzend'], ['Romanian_Deadlift', 'Rum. Kreuzheben']], ['hamstrings']],
];

export const needsOnboarding = () => !state.settings.onboarded;

// Entwurf aus den gespeicherten Angaben
function draft() {
  const pr = state.profile || {};
  return {
    name: state.settings.name || '', goal: pr.goal || 'recomp', sex: state.settings.sex || 'm',
    w: currentBW(), h: pr.height || null, a: pr.age || null, act: pr.activity || 1.55,
    days: pr.days || 4, exp: pr.exp || 'mid', gear: [...(pr.gear || ALL_GEAR)], fav: [...(pr.fav || [])], split: pr.split || null,
    plans: !state.plans.length || state.plans.some(untouched), lifts: {},
  };
}
const build = (d) => buildPlans({ goal: d.goal, exp: d.exp, days: d.days, gear: d.gear, fav: d.fav, split: d.split });

// Ziel wechseln: Satzpause folgt dem Ziel, eigene Pausen je Übung bleiben
export function changeGoal(goal) {
  if (state.profile.goal === goal) return false;
  state.profile.goal = goal;
  state.settings.restSec = goalOf(goal).rest;
  return true;
}
function saveSetup(d) {
  const changed = changeGoal(d.goal);
  state.profile = { ...state.profile, days: d.days, exp: d.exp, gear: d.gear, fav: d.fav, split: d.split };
  return changed;
}

export function startOnboarding(after) {
  const d = draft();
  // Kraft-Check mit vorhandenen Werten vorbelegen
  for (const [key, , vars] of LIFTS) {
    const pick = (vars.find(([id]) => lastInfo(id)) || vars[0])[0], li = lastInfo(pick);
    d.lifts[key] = { id: pick, w: li ? li.w : null, r: li ? li.r : null };
  }

  const root = document.createElement('div');
  root.className = 'onb';
  root.innerHTML = `<div class="onb-top"><button class="iconbtn" id="ob-back" aria-label="Zurück"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div class="onb-prog"><div id="ob-bar"></div></div><button class="onb-skip" id="ob-skip">Später</button></div>
    <div class="onb-body" id="ob-body"></div>
    <div class="onb-foot"><button class="btn primary block" id="ob-next">Weiter</button></div>`;
  document.body.appendChild(root);
  document.body.classList.add('onb-open');

  const steps = [welcome, name, goal, body, activity, training, gearStep, favStep, strength, result];
  let i = 0;
  const go = (dir) => {
    const body = $('#ob-body', root);
    const M = window.Motion;
    const render = () => {
      body.scrollTop = 0;
      body.innerHTML = '';
      const st = steps[i];
      body.innerHTML = String(st.view(d));
      st.bind && st.bind(d, body, refreshNext);
      $('#ob-bar', root).style.width = `${(i / (steps.length - 1)) * 100}%`;
      $('#ob-back', root).style.visibility = i === 0 ? 'hidden' : 'visible';
      $('#ob-skip', root).style.visibility = i === 0 ? 'visible' : 'hidden';
      const nb = $('#ob-next', root);
      nb.textContent = st.cta || 'Weiter';
      nb.classList.toggle('metal', i === steps.length - 1 || i === 0);
      refreshNext();
      if (M) M.animate([...body.children], { opacity: [0, 1], x: [dir * 36, 0], filter: ['blur(6px)', 'blur(0px)'] }, { duration: 0.45, delay: M.stagger(0.05), ease: [0.16, 1, 0.3, 1] });
    };
    if (M && body.children.length) M.animate([...body.children], { opacity: 0, x: -dir * 30 }, { duration: 0.18 }).then(render);
    else render();
  };
  function refreshNext() {
    const ok = steps[i].valid ? steps[i].valid(d) : true;
    $('#ob-next', root).disabled = !ok;
  }
  $('#ob-next', root).onclick = () => {
    if (i === steps.length - 1) return finish();
    do i++; while (steps[i].skip && steps[i].skip(d));
    go(1);
  };
  $('#ob-back', root).onclick = () => { if (i > 0) { do i--; while (steps[i].skip && steps[i].skip(d)); go(-1); } };
  $('#ob-skip', root).onclick = () => { state.settings.onboarded = true; save(); close(); };
  const close = () => {
    document.body.classList.remove('onb-open');
    if (window.Motion) window.Motion.animate(root, { opacity: 0 }, { duration: 0.35 }).then(() => root.remove());
    else root.remove();
    after && after();
  };

  function finish() {
    const r = calcNeeds(d);
    state.settings.name = d.name.trim();
    state.settings.sex = d.sex;
    state.profile = { ...state.profile, height: d.h, age: d.a, activity: d.act };
    saveSetup(d);
    if (d.w && d.w !== currentBW()) setBW(d.w);
    if (r) setGoals({ kcal: r.kcal, p: r.p, c: r.c, f: r.f, calc: true });
    // Startwerte als eigener Eintrag (zählt für Kraft-Balance und Vorbelegung, nicht als Training)
    const items = Object.values(d.lifts).filter((l) => l.w != null && l.r).map((l) => ({ exId: l.id, sets: [{ r: l.r, w: l.w, done: true, warm: false }] }));
    state.workouts = state.workouts.filter((w) => !w.baseline);
    if (items.length) {
      const now = Date.now() - 60000;
      state.workouts.unshift({ id: uid('w'), baseline: true, planId: null, name: 'Startwerte', start: now, end: now, bw: d.w || currentBW(), items });
      state.workouts.sort((x, y) => x.start - y.start);
    }
    if (d.plans) applyPlans(build(d));
    state.settings.onboarded = true;
    refreshQuests();
    save(true);
    celebrate(true);
    close();
  }
  go(1);
}

// ---------- Schritte ----------
const welcome = {
  cta: "Los geht's",
  view: () => html`<div class="onb-hero"><div class="onb-logo">GAINS</div>
    <h1 class="onb-h">Lass uns GAINS auf dich einstellen.</h1>
    <p class="onb-p">Ziel, Körper, Geräte und ein kurzer Kraft-Check. Dauert etwa drei Minuten, und danach weiß GAINS, wo du stehst.</p></div>`,
};

const name = {
  view: (d) => html`<h1 class="onb-h">Wie sollen wir dich nennen?</h1>
    <p class="onb-p">Nur für die Begrüßung in der App.</p>
    <input class="onb-big" id="ob-name" value="${d.name}" placeholder="Dein Name" autocomplete="given-name" autocapitalize="words">`,
  bind: (d, el) => { const i = $('#ob-name', el); i.oninput = () => { d.name = i.value; }; },
};

const goal = {
  view: (d) => html`<h1 class="onb-h">Was ist dein Ziel?</h1>
    <p class="onb-p">Danach richten sich Wiederholungen, Pausen, Kalorien und Protein.</p>
    <div class="goal-grid onb-goals">${Object.entries(GOALS).map(([k, G]) => html`<button class="goal ${k === d.goal ? 'on' : ''}" data-v="${k}"><b>${G.name}</b><span>${G.note}</span></button>`)}</div>
    <p class="dim small" id="ob-hint" style="margin:14px 4px 0;line-height:1.45">${GOALS[d.goal].hint}</p>`,
  bind: (d, el) => $$('.goal', el).forEach((b) => b.onclick = () => { d.goal = b.dataset.v; $$('.goal', el).forEach((x) => x.classList.toggle('on', x === b)); $('#ob-hint', el).textContent = GOALS[d.goal].hint; }),
};

const body = {
  view: (d) => html`<h1 class="onb-h">Erzähl uns von dir.</h1>
    <p class="onb-p">Für deinen Kalorienbedarf und die Kraft im Verhältnis zum Körpergewicht.</p>
    <div class="seg" id="ob-sex"><button data-v="m" class="${d.sex === 'm' ? 'on' : ''}">Mann</button><button data-v="w" class="${d.sex === 'w' ? 'on' : ''}">Frau</button></div>
    <div class="onb-fields">
      <label><input class="onb-num d" id="ob-w" inputmode="decimal" placeholder="80" value="${d.w ? String(d.w).replace('.', ',') : ''}"><span>kg Gewicht</span></label>
      <label><input class="onb-num d" id="ob-h" inputmode="numeric" placeholder="180" value="${d.h ?? ''}"><span>cm Größe</span></label>
      <label><input class="onb-num d" id="ob-a" inputmode="numeric" placeholder="25" value="${d.a ?? ''}"><span>Jahre</span></label>
    </div>`,
  bind: (d, el, refresh) => {
    $$('#ob-sex button', el).forEach((b) => b.onclick = () => { d.sex = b.dataset.v; $$('#ob-sex button', el).forEach((x) => x.classList.toggle('on', x === b)); });
    const upd = () => { d.w = num($('#ob-w', el).value); d.h = num($('#ob-h', el).value); d.a = num($('#ob-a', el).value); refresh(); };
    $$('.onb-num', el).forEach((i) => { i.oninput = upd; });
  },
  valid: (d) => d.w >= 30 && d.w <= 300 && d.h >= 120 && d.h <= 240 && d.a >= 12 && d.a <= 100,
};

const activity = {
  view: (d) => html`<h1 class="onb-h">Wie sieht dein Alltag aus?</h1>
    <p class="onb-p">Training mitgerechnet.</p>
    <div class="group" id="ob-act">${ACT.map(([f, n, desc]) => html`<div class="li" data-v="${f}"><div class="meta"><div class="name">${n}</div><div class="sub">${desc}</div></div><div class="check ${f === d.act ? 'on' : ''}"></div></div>`)}</div>`,
  bind: (d, el) => $$('#ob-act .li', el).forEach((r) => r.onclick = () => { d.act = +r.dataset.v; $$('#ob-act .check', el).forEach((c) => c.classList.toggle('on', c.parentElement === r)); }),
};

const training = {
  view: (d) => html`<h1 class="onb-h">Wie trainierst du?</h1>
    <p class="onb-p">Tage pro Woche im Gym</p>
    <div class="days" id="ob-days">${[2, 3, 4, 5, 6].map((n) => html`<button class="${n === d.days ? 'on' : ''}" data-v="${n}">${n}</button>`)}</div>
    <p class="onb-p" style="margin-top:26px">Wie lange trainierst du schon?</p>
    <div class="group" id="ob-exp">${EXPS.map(([k, n, s]) => html`
      <div class="li" data-v="${k}"><div class="meta"><div class="name">${n}</div><div class="sub">${s}</div></div><div class="check ${k === d.exp ? 'on' : ''}"></div></div>`)}</div>`,
  bind: (d, el) => {
    $$('#ob-days button', el).forEach((b) => b.onclick = () => { d.days = +b.dataset.v; d.split = null; $$('#ob-days button', el).forEach((x) => x.classList.toggle('on', x === b)); });
    $$('#ob-exp .li', el).forEach((r) => r.onclick = () => { d.exp = r.dataset.v; $$('#ob-exp .check', el).forEach((c) => c.classList.toggle('on', c.parentElement === r)); });
  },
};

const gearStep = {
  view: (d) => html`<h1 class="onb-h">Womit trainierst du?</h1>
    <p class="onb-p">Deine Pläne nutzen nur, was du hast. Übungen mit dem eigenen Körper gehen immer.</p>
    <div class="goal-grid gear-pre">${PRESETS.map(([k, n, s]) => html`<button class="goal ${presetOf(d.gear) === k ? 'on' : ''}" data-pre="${k}"><b>${n}</b><span>${s}</span></button>`)}</div>
    <h2>Genau anpassen</h2>
    <div class="group" id="ob-gear">${GEAR.map(([k, n]) => html`<div class="li" data-v="${k}"><div class="meta"><div class="name">${n}</div></div><div class="check ${d.gear.includes(k) ? 'on' : ''}"></div></div>`)}</div>`,
  bind: (d, el) => {
    const draw = () => {
      $$('[data-pre]', el).forEach((b) => b.classList.toggle('on', presetOf(d.gear) === b.dataset.pre));
      $$('#ob-gear .li', el).forEach((r) => $('.check', r).classList.toggle('on', d.gear.includes(r.dataset.v)));
    };
    $$('[data-pre]', el).forEach((b) => b.onclick = () => { d.gear = [...PRESETS.find((p) => p[0] === b.dataset.pre)[3]]; draw(); });
    $$('#ob-gear .li', el).forEach((r) => r.onclick = () => { const k = r.dataset.v; d.gear = d.gear.includes(k) ? d.gear.filter((x) => x !== k) : [...d.gear, k]; draw(); });
  },
};

let favG = 'chest';
const favStep = {
  view: () => html`<h1 class="onb-h">Was machst du am liebsten?</h1>
    <p class="onb-p">Lieblingsübungen bekommen in deinen Plänen Vorrang. Du kannst das auch auslassen und später bei jeder Übung den Stern antippen.</p>
    <div class="chips" id="ob-fg">${GROUPS.filter((g) => g[0] !== 'forearms').map(([k, l]) => html`<button class="chip ${k === favG ? 'on' : ''}" data-g="${k}">${l}</button>`)}</div>
    <p class="dim small" id="ob-fc" style="margin:12px 4px 10px"></p>
    <div class="group" id="ob-fl"></div>`,
  bind: (d, el) => {
    const count = () => {
      const names = d.fav.map((id) => shortName(id));
      $('#ob-fc', el).textContent = names.length ? `Ausgewählt: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` und ${names.length - 4} mehr` : ''}` : 'Noch nichts ausgewählt';
    };
    const draw = () => {
      const mus = GROUPS.find((g) => g[0] === favG)[2];
      const list = popular(mus, d.gear).filter((e) => mus.includes(e.p[0]));
      $('#ob-fl', el).innerHTML = String(html`${list.map((e) => html`<div class="li has-thumb" data-id="${e.id}">${raw(thumb(e))}<div class="meta"><div class="name">${e.n}</div><div class="sub">${EQUIP[e.eq] || ''}</div></div>${raw(star(d.fav.includes(e.id)))}</div>`)}`) || '<div class="empty small">Mit deinen Geräten gibt es hier nichts.</div>';
      $$('#ob-fl [data-id]', el).forEach((r) => r.onclick = () => {
        const id = r.dataset.id, on = !d.fav.includes(id);
        d.fav = on ? [...d.fav, id] : d.fav.filter((x) => x !== id);
        $('.star', r).classList.toggle('on', on); count();
      });
    };
    $$('#ob-fg .chip', el).forEach((c) => c.onclick = () => { favG = c.dataset.g; $$('#ob-fg .chip', el).forEach((x) => x.classList.toggle('on', x === c)); draw(); });
    draw(); count();
  },
};
const star = (on) => `<span class="star ${on ? 'on' : ''}"><svg viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/></svg></span>`;

// Was das Ziel fürs Training heißt, in einem Satz
function trainLine(d) {
  const r = (m) => repsFor({ m, eq: 'bar', c: 'str', p: ['chest'] }, d.goal, d.exp).join('–');
  const s = goalOf(d.goal).rest;
  return `Grundübungen mit ${r('c')} Wiederholungen, kleinere Übungen mit ${r('i')}, dazwischen ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} Minuten Pause.`;
}
// Vorschau der Pläne, die zu den Angaben passen
function planPreview(d) {
  const b = build(d), auto = splitFor(d.days);
  return html`<div class="seg" id="ob-split">${Object.entries(SPLITS).map(([k, S]) => html`<button data-v="${k}" class="${b.split === k ? 'on' : ''}">${S.short}</button>`)}</div>
    <p class="dim small" style="margin:8px 4px 12px">${b.split === auto ? `Empfohlen für ${d.days} Tage pro Woche.` : `Für ${d.days} Tage pro Woche passt ${SPLITS[auto].short} meist besser.`}</p>
    ${b.plans.map((p) => html`<div class="card plan-pv"><div class="row between"><b>${p.name}</b><span class="muted small">${p.items.length} Übungen, etwa ${minutesFor(p.items)} min</span></div>
      <div class="muted small">${p.items.map((it) => `${d.fav.includes(it.exId) ? '★ ' : ''}${shortName(it.exId)}`).join(', ')}</div></div>`)}
    ${b.missing.length ? html`<div class="tip hold" style="margin:0 0 12px"><span>Für ${b.missing.length > 1 ? b.missing.slice(0, -1).join(', ') + ' und ' + b.missing.at(-1) : b.missing[0]} fehlt dir ein passendes Gerät. ${b.missing.includes('Rücken') ? 'Eine Klimmzugstange oder Kurzhanteln würden das lösen.' : ''}</span></div>` : ''}
    ${b.left.length ? html`<p class="dim small" style="margin:0 4px 12px">Kein Platz mehr für: ${b.left.map((id) => shortName(id)).join(', ')}. Du kannst sie im Plan selbst ergänzen.</p>` : ''}`;
}
function bindPreview(d, box) {
  const draw = () => { box.innerHTML = String(planPreview(d)); $$('#ob-split button', box).forEach((b) => b.onclick = () => { d.split = b.dataset.v === splitFor(d.days) ? null : b.dataset.v; draw(); }); };
  draw();
}
const replaceNote = () => {
  const old = state.plans.filter(untouched), kept = state.plans.length - old.length;
  return [old.length ? `Ersetzt ${old.map((p) => `„${p.name}“`).join(' und ')}.` : '', kept ? `${kept === 1 ? 'Dein eigener oder geänderter Plan bleibt' : `Deine ${kept} eigenen oder geänderten Pläne bleiben`}.` : ''].filter(Boolean).join(' ');
};

// Pläne passend zum Profil erstellen
export function planSheet(after) {
  const d = draft();
  const s = sheet(html`<div class="pad"><h3>Passende Pläne</h3>
    <p class="muted small">${goalOf(d.goal).name}, ${d.days} Tage pro Woche. ${trainLine(d)}</p>
    <div id="pv-box" class="mt"></div>
    <p class="dim small" style="margin:0 4px 12px">${replaceNote()} Deine Gewichte und dein Verlauf bleiben.</p>
    <button class="btn primary block" id="pv-ok">Pläne übernehmen</button>
    <button class="btn ghost block" data-close>Jetzt nicht</button></div>`, { onClose: () => after && after() });
  bindPreview(d, $('#pv-box', s));
  $('#pv-ok', s).onclick = () => {
    state.profile.split = d.split;
    const r = applyPlans(build(d));
    save(); s.close();
    toast(`${r.made.length} Pläne erstellt`);
  };
}

// Einzelne Angaben aus der Einrichtung im Profil ändern
export function editSetup(key, after) {
  const st = { goal, training, gear: gearStep, fav: favStep }[key];
  const d = draft(), before = JSON.stringify([d.goal, d.days, d.exp, [...d.gear].sort(), [...d.fav].sort()]);
  const s = sheet(html`<div class="top"><button class="iconbtn" data-close aria-label="Schließen">${raw('<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>')}</button><div class="grow"></div></div>
    <div id="es-body">${st.view(d)}</div>
    <div class="sheet-foot"><button class="btn primary metal block" id="es-ok">Speichern</button></div>`, { full: true });
  st.bind(d, $('#es-body', s), () => {});
  $('#es-ok', s).onclick = () => {
    const same = before === JSON.stringify([d.goal, d.days, d.exp, [...d.gear].sort(), [...d.fav].sort()]);
    s.close();
    if (same) return;
    const goalNew = saveSetup(d);
    // Berechnete Kalorien ziehen mit, von Hand eingetragene Ziele bleiben
    if (goalNew && state.settings.foodGoals.calc) {
      const r = calcNeeds(d);
      if (r) { setGoals({ kcal: r.kcal, p: r.p, c: r.c, f: r.f, calc: true }); toast(`Neues Tagesziel: ${fmt(r.kcal, 0)} kcal`); }
    }
    if (goalNew) refreshQuests();
    save();
    after && after();
    setTimeout(() => planSheet(after), 280);
  };
}

// Kraft-Index für die Vorschau
function previewColors(d) {
  const idx = {};
  for (const [key, , , muscles] of LIFTS) {
    const l = d.lifts[key];
    if (!l || l.w == null || !l.r || !d.w) continue;
    const std = standardFor(getEx(l.id));
    if (!std) continue;
    idx[key] = { v: (e1rm(l.w, l.r) / (std * d.w)) * 100, muscles };
  }
  const vals = Object.values(idx).map((x) => x.v);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const colors = {}, rel = {};
  for (const [key, o] of Object.entries(idx)) {
    rel[key] = avg ? o.v / avg : 1;
    for (const m of o.muscles) colors[m] = vals.length > 1 ? strengthColor(rel[key]) : 'ok';
  }
  return { colors, rel };
}

const liftsFor = (d) => LIFTS.map(([k, l, vars, m]) => [k, l, vars.filter(([id]) => canDo(getEx(id), d.gear)).slice(0, 2), m]).filter((x) => x[2].length);
const strength = {
  skip: (d) => !liftsFor(d).length,
  view: (d) => html`<h1 class="onb-h">Was schaffst du ungefähr?</h1>
    <p class="onb-p">Ein typischer Arbeitssatz reicht, also Gewicht mal Wiederholungen. Was du nicht kennst, lässt du leer.</p>
    <div class="onb-preview" id="ob-prev"></div>
    <div class="lifts">${liftsFor(d).map(([key, label, vars]) => {
      const l = d.lifts[key];
      if (!vars.some(([id]) => id === l.id)) { l.id = vars[0][0]; const li = lastInfo(l.id); l.w = li ? li.w : null; l.r = li ? li.r : null; }
      return html`<div class="lift" data-k="${key}">
        <div class="lift-h"><b>${label}<small class="ph" ${perHand(getEx(l.id)) ? '' : 'hidden'}>pro Hantel</small></b><div class="lift-vars">${vars.map(([id, short]) => html`<button class="${l.id === id ? 'on' : ''}" data-id="${id}">${short}</button>`)}</div></div>
        <div class="lift-in"><label><input class="d" data-f="w" inputmode="decimal" placeholder="kg" value="${l.w != null ? String(l.w).replace('.', ',') : ''}"><span>kg</span></label>
          <span class="x">×</span>
          <label><input class="d" data-f="r" inputmode="numeric" placeholder="Wdh." value="${l.r ?? ''}"><span>Wdh.</span></label>
          <i class="dot" data-dot="${key}"></i></div>
      </div>`;
    })}</div>`,
  bind: (d, el) => {
    const draw = () => {
      const { colors, rel } = previewColors(d);
      $('#ob-prev', el).innerHTML = bodySVG(colors) + `<div class="onb-legs">${legsSVG(colors)}</div>`;
      $$('[data-dot]', el).forEach((dot) => {
        const r = rel[dot.dataset.dot];
        const c = r == null ? '' : strengthColor(r);
        dot.className = 'dot' + (c ? ' c-' + c : '');
      });
    };
    $$('.lift', el).forEach((row) => {
      const k = row.dataset.k;
      $$('.lift-vars button', row).forEach((b) => b.onclick = () => {
        d.lifts[k].id = b.dataset.id;
        $$('.lift-vars button', row).forEach((x) => x.classList.toggle('on', x === b));
        row.querySelector('.lift-h .ph').hidden = !perHand(getEx(b.dataset.id));
        draw();
      });
      $$('input', row).forEach((inp) => { inp.oninput = () => { d.lifts[k][inp.dataset.f] = num(inp.value); draw(); }; });
    });
    draw();
  },
};

const result = {
  cta: 'GAINS starten',
  view: (d) => {
    const r = calcNeeds(d);
    const G = GOALS[d.goal];
    const { colors } = previewColors(d);
    const hasLifts = Object.keys(colors).length > 0;
    return html`<h1 class="onb-h">${d.name.trim() ? `Passt, ${d.name.trim()}.` : 'Passt.'} Dein Start.</h1>
      ${r ? html`<div class="res-main" style="padding-top:6px"><span>${G.name}: du darfst essen</span><b class="d">${fmt(r.kcal, 0)}</b><em>kcal pro Tag</em></div>
      <div class="macro-row"><div><b class="d">${r.p}</b><span>g Protein</span></div><div><b class="d">${r.c}</b><span>g Kohlenhydrate</span></div><div><b class="d">${r.f}</b><span>g Fett</span></div></div>` : ''}
      ${hasLifts ? html`<div class="onb-preview small">${raw(bodySVG(colors))}</div><p class="onb-p center">So sieht deine Kraft-Balance zum Start aus. Mit jedem Training wird sie genauer.</p>` : ''}
      <h2>Dein Training</h2>
      <p class="muted small" style="margin:0 4px 14px;line-height:1.45">${trainLine(d)}</p>
      <label class="card row gap" style="cursor:pointer"><div class="check ${d.plans ? 'on' : ''}" id="ob-plans"></div>
        <div class="grow"><b>Passende Pläne anlegen</b><div class="muted small">${replaceNote() || 'Du kannst danach alles frei ändern.'}</div></div></label>
      <div id="ob-pv" ${d.plans ? '' : 'hidden'}></div>`;
  },
  bind: (d, el) => {
    const c = $('#ob-plans', el), pv = $('#ob-pv', el);
    c.parentElement.onclick = () => { d.plans = !d.plans; c.classList.toggle('on', d.plans); pv.hidden = !d.plans; };
    bindPreview(d, pv);
  },
};
