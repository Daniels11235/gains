// Oberfläche des Fortschritts-Systems: Spielerkarte, Quests, Rang-Embleme, Ränge-Ansicht,
// Belohnungen-Seite, Feier-Bildschirme, XP-Pops und Teilen-Karte.
import { LOC } from './i18n.js';
import { state, save } from './store.js';
import { MUSCLES } from './data.js';
import { bodySVG, legsSVG } from './body.js';
import { $, $$, html, raw, esc, toast, fmt, todayKey, weekStart } from './util.js';
import { game, fresh, weekQuests, rankOf, stepLabel, nextTarget, TIERS, ACCENTS, SECRET_LVL, XP, applyAccent, accentId, pending, markShown, syncSteps, titleFor, TITLE_LIST, dayFood, levelOf, questProgress } from './game.js';
import { distName, fmtTime } from './run.js';
import { shareNative } from './native.js';
import { monthStats, firstMonth, ymOf, ymShift, ymLabel } from './month.js';
import { celebrate } from './fx.js';
import { initLsd } from './theme.js';
import { mod } from './privacy.js';
import { GLOW } from './exlib.js';

const n0 = (v) => Math.round(v).toLocaleString(LOC());
const CHEV = '<svg class="chev" viewBox="0 0 8 13"><path d="M1.5 1.5l5 5-5 5"/></svg>';
export const ICO = {
  flame: '<svg viewBox="0 0 24 24"><path d="M12 2.5c.6 3.2 2.6 4.9 4.3 6.8 1.6 1.8 2.7 3.6 2.7 6.1A7 7 0 0 1 12 22a7 7 0 0 1-7-6.6c-.1-2.2.8-4 2.2-5.4.2 1.6.9 2.8 2.1 3.4-.4-3.9 1.1-7.6 2.7-10.9z"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
  ghost: '<svg viewBox="0 0 24 24"><path d="M12 2.5a7.5 7.5 0 0 0-7.5 7.5v11.2l2.5-1.8 2.5 1.8 2.5-1.8 2.5 1.8 2.5-1.8 2.5 1.8V10A7.5 7.5 0 0 0 12 2.5zM9.2 11.6a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm5.6 0a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8z"/></svg>',
  medal: '<svg viewBox="0 0 24 24"><path d="M7 3.5h10v5a5 5 0 0 1-10 0z"/><path d="M7 5.5H4.5v1.5A3 3 0 0 0 7.5 10M17 5.5h2.5v1.5a3 3 0 0 1-3 3M12 13.5v3.5M8.5 20.5h7M9.5 20.5c0-2 1-3.5 2.5-3.5s2.5 1.5 2.5 3.5"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M5 12.5v6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2v-6"/></svg>',
  rank: '<svg viewBox="0 0 24 24"><path d="M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4z"/><path d="M12 8l4 2.3v4.4L12 17l-4-2.3v-4.4z"/></svg>',
};

// ---------- Rang-Embleme ----------
const TC = [
  ['#d2d5da', '#80858d', '#3a3d43', '#fff'],
  ['#ffd2a8', '#c27a42', '#5e3214', '#fff'],
  ['#ffffff', '#cdd1d7', '#787e86', '#16171a'],
  ['#fff3c4', '#e8b23e', '#7d520a', '#2a1a02'],
  ['#f5feff', '#a6e2ec', '#4a838f', '#0c2328'],
  ['#d9c2ff', '#6c3cdb', '#110726', '#fff'],
];
export const TIER_HEX = ['#9095a0', '#d0773a', '#dfe3e8', '#f2b42c', '#8fe6f2', '#a77cff'];
export const TIER_COLOR = TIER_HEX.map((_, i) => `var(--t${i})`);
let embN = 0;
export function emblem(t, sub = 0, size = 44) {
  const c = TC[t] || TC[0], id = 'em' + (++embN);
  const mark = t === 5
    ? `<path d="M24 22l4.5 5-4.5 5-4.5-5z" fill="${c[3]}" opacity=".95"/>`
    : `<text x="24" y="31.6" text-anchor="middle" font-size="${sub === 0 ? 11 : 13}" fill="${c[3]}">${['III', 'II', 'I'][sub]}</text>`;
  return `<svg class="emb t${t}" width="${size}" height="${Math.round(size * 54 / 48)}" viewBox="0 0 48 54" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset=".5" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient></defs>
    <path d="M24 2L45 14v26L24 52 3 40V14z" fill="url(#${id})"/>
    <path d="M24 2L45 14 24 26.5 3 14z" fill="#fff" opacity=".22"/>
    <path d="M24 26.5L45 40 24 52 3 40z" fill="#000" opacity=".16"/>
    <path d="M24 7.5l16 9.2v20.6L24 46.5 8 37.3V16.7z" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="1"/>
    ${mark}</svg>`;
}

// ---------- Quests ----------
export function questsCard() {
  const Q = weekQuests();
  const done = Q.list.filter((q) => q.done).length;
  const C = 2 * Math.PI * 16;
  return html`<h2>Wochen-Quests <span class="act">${Q.left <= 1 ? 'nur noch heute' : 'bis Sonntag'}</span></h2>
    <div class="group quests">${Q.list.map((q) => html`<div class="li ${q.done ? 'done' : ''}">
      <div class="q-ring"><svg class="r" viewBox="0 0 38 38"><circle class="bg" cx="19" cy="19" r="16" fill="none" stroke-width="3.5"/>
        <circle class="fg" cx="19" cy="19" r="16" fill="none" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - q.v / q.of)}"/></svg>
        <div class="ic">${q.done ? raw(ICO.check) : `${n0(q.v)}/${q.of}`}</div></div>
      <div class="meta"><div class="name">${q.t}</div><div class="sub">${q.s}</div></div>
      <div class="q-xp">+${XP.quest}</div></div>`)}
      <div class="q-bonus"><span>${done === Q.list.length ? 'Alle geschafft. Stark.' : `Bonus für alle ${Q.list.length === 4 ? 'vier' : 'drei'}`}</span><b>+${XP.questAll} XP</b></div></div>`;
}

// ---------- Ränge (Fortschritt) ----------
const ORDER = ['chest', 'shoulders', 'lats', 'midback', 'traps', 'lowerback', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves'];
export function ranksView(G = game()) {
  const ranks = G.ranks;
  const list = ORDER.filter((m) => ranks[m]);
  if (!list.length) return html`<div class="card"><div class="row gap">${raw(emblem(0, 0, 40))}<div class="grow"><b>Noch keine Ränge</b>
    <p class="muted small">Trag ein paar Trainings mit Gewicht ein${state.bodyweight.length ? '' : ' und dein Körpergewicht'}. Jeder Muskel bekommt dann einen Rang von Eisen bis Obsidian, gemessen an deinem Körpergewicht.</p></div></div></div>`;
  const avg = list.reduce((a, m) => a + ranks[m].step, 0) / list.length;
  const ov = Math.floor(avg);
  const colors = {};
  for (const m of Object.keys(MUSCLES)) colors[m] = ranks[m] ? 't' + ranks[m].t : null;
  const sorted = [...list].sort((a, b) => ranks[a].score - ranks[b].score);
  return html`<div class="card rank-hero">${raw(emblem(Math.min(5, Math.floor(ov / 3)), ov % 3, 58))}
      <div class="grow"><div class="k">Dein Gesamtrang</div><div class="v">${stepLabel(ov)}</div>
      <div class="muted small">Schnitt aus ${list.length} Muskeln, relativ zu deinem Körpergewicht</div></div></div>
    <div class="card body-card" style="padding:12px 12px 10px">
      ${raw(bodySVG(colors))}
      <div class="legs-wrap">${raw(legsSVG(colors))}
        <div class="legs-list"><div class="tiny" style="letter-spacing:.3em;color:var(--ash)">BEINE</div>${['quads', 'hamstrings', 'glutes', 'calves'].map((m) => html`<div class="r" data-m="${m}"><i style="background:${raw(ranks[m] ? TIER_COLOR[ranks[m].t] : 'var(--none)')}"></i><span>${MUSCLES[m]}</span><b>${ranks[m] ? ranks[m].tier.n : '–'}</b></div>`)}</div></div>
      <div class="tier-legend">${TIERS.map((t, i) => html`<span>${raw(emblem(i, 2, 22))}${t.n}</span>`)}</div>
    </div>
    <h2>Dein nächster Aufstieg</h2>
    <div class="group rank-list">${sorted.map((m) => {
      const r = ranks[m], nt = nextTarget(m, G.ms);
      return html`<div class="li" data-rank="${m}">${raw(emblem(r.t, r.sub, 38))}
        <div class="meta"><div class="row between"><div class="name">${MUSCLES[m]}</div><span class="rk-lbl" style="color:${raw(TIER_COLOR[r.t])}">${r.label}</span></div>
          <div class="rk-bar"><i style="width:${(r.frac * 100).toFixed(0)}%;background:${raw(TIER_COLOR[r.t])}"></i></div>
          <div class="rk-next">${nt ? raw(html`${nt.tier.n}: <b>${nt.name.split(' – ')[0]}</b> ${nt.bwEx ? (nt.w ? `+${fmt(nt.w, 1)} kg` : 'Körpergewicht') : fmt(nt.w, 1) + ' kg'}${nt.perHand ? ' je Hand' : ''} × ${nt.reps}`) : 'Höchster Rang. Respekt.'}</div></div></div>`;
    })}</div>
    <p class="dim small" style="margin:0 6px">Ränge vergleichen dein geschätztes Maximum mit deinem Körpergewicht. Jeder Aufstieg gibt ${XP.rankStep} XP pro Stufe, ein ganzer Rang wird gefeiert.</p>`;
}

// ---------- Belohnungen-Seite ----------
// Erfolge: gestufte zeigen nur die nächste Stufe, dazu drei Punkte für Bronze, Silber und Gold
const TIER_N = ['Bronze', 'Silber', 'Gold'];
function achCards(G) {
  const fams = [...new Set(G.ach.filter((a) => a.fam).map((a) => a.fam))].map((id) => {
    const L = G.ach.filter((a) => a.fam === id), got = L.filter((a) => a.done).length, a = L[Math.min(got, 2)];
    return { a, got, all: got === 3 };
  });
  const bar = (a) => html`<div class="rk-bar"><i style="width:${Math.min(100, (a.v / a.of) * 100).toFixed(0)}%"></i></div><span>${n0(Math.min(a.v, a.of))}${a.u || ''} / ${n0(a.of)}${a.u || ''}</span>`;
  return html`${fams.map(({ a, got, all }) => html`<div class="ach tier ${got ? 'done' : ''}" ${got ? raw(`style="--mc:var(--t${got})"`) : ''}><div class="md">${raw(got ? ICO.medal : ICO.lock)}</div>
      <div class="pips" aria-label="${got} von 3 Stufen">${[0, 1, 2].map((i) => html`<i class="${i < got ? 'p' + i : ''}"></i>`)}</div><b>${a.n}</b><span>${a.d}</span><em>${all ? 'Alle Stufen geschafft' : `${TIER_N[got]}, +${a.xp} XP`}</em>${all ? '' : bar(a)}</div>`)}
    ${G.ach.filter((a) => !a.fam).map((a) => html`<div class="ach ${a.done ? 'done' : ''}"><div class="md">${raw(a.done ? ICO.medal : ICO.lock)}</div><b>${a.n}</b><span>${a.d}</span>${a.done ? '' : html`<em>+${a.xp} XP</em>${bar(a)}`}</div>`)}`;
}
export function rewardsPage(el, go) {
  const G = fresh();
  const C = 2 * Math.PI * 58;
  const cur = accentId();
  const nextTitle = TITLE_LIST.find(([l]) => l > G.L);
  const secretOpen = G.L >= SECRET_LVL || state.game.lsdFound;
  const achDone = G.ach.filter((a) => a.done).length;
  el.innerHTML = html`<div class="top"><button class="iconbtn" id="rw-back" aria-label="Zurück">${raw(ICO.back)}</button><div class="title-s">Belohnungen</div><div style="width:44px"></div></div>
    <div class="rw-head">
      <div class="lv-ring big"><svg viewBox="0 0 128 128"><circle class="bg" cx="64" cy="64" r="58" fill="none" stroke-width="6"/>
        <circle class="fg" cx="64" cy="64" r="58" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - G.frac)}"/></svg><div class="lv-n">${G.L}</div></div>
      <div class="t">Level ${G.L}</div><div class="ti">${G.title}</div>
      <div class="xpbar"><i style="width:${(G.frac * 100).toFixed(1)}%"></i></div>
      <div class="pc-s">${n0(G.into)} von ${n0(G.need)} XP · insgesamt ${n0(G.xp)} XP</div>
      ${nextTitle ? html`<div class="dim small mt">Nächster Titel: ${nextTitle[1]} ab Level ${nextTitle[0]}</div>` : ''}
    </div>
    <div class="stats mt"><div><b>${G.streak}</b><span>${G.streak === 1 ? 'Woche' : 'Wochen'} Serie</span></div><div><b>${G.shields}</b><span>${G.shields === 1 ? 'Schutzschild' : 'Schutzschilde'}</span></div><div><b>${achDone}</b><span>Erfolge</span></div></div>
    ${questsCard()}
    <div style="height:12px"></div>
    <button class="li month-row" id="rw-month"><div class="meta"><div class="name">Monatsrückblick</div><div class="sub">${ymLabel(ymOf())} und alle Monate davor</div></div>${raw(CHEV)}</button>
    <button class="li month-row" id="rw-share"><div class="meta"><div class="name">Level teilen</div><div class="sub">Als Bild für Freunde</div></div>${raw(CHEV)}</button>

    <h2>Akzentfarbe</h2>
    <div class="sw-grid">${ACCENTS.map((a) => {
      const lock = G.L < a.lvl;
      return html`<button class="sw ${a.id === cur ? 'on' : ''} ${lock ? 'lock' : ''}" data-acc="${a.id}" data-lvl="${a.lvl}"><i style="background:${raw(a.sw)}"></i>${lock ? raw(ICO.lock.replace('<svg', '<svg class="lk"')) : ''}<span>${lock ? 'Level ' + a.lvl : a.n}</span></button>`;
    })}</div>
    <div class="secret ${secretOpen ? '' : 'lock'}" id="rw-secret"><i></i><div class="grow"><b>${secretOpen ? 'LSD-Modus' : 'Geheimer Modus'}</b>
      <div class="muted small">${secretOpen ? (state.settings.lsd ? 'Läuft gerade. Tippen zum Beenden.' : 'Tippen zum Einschalten.') : `Ab Level ${SECRET_LVL}. Oder du findest ihn vorher …`}</div></div></div>

    <h2>Erfolge <span class="act">${achDone} von ${G.ach.length}</span></h2>
    <div class="ach-grid">${achCards(G)}</div>

    <h2>Titel</h2>
    <div class="row wrap gap-s">${TITLE_LIST.map(([l, t]) => html`<span class="chip ${titleFor(G.L) === t ? 'on' : ''}" style="${raw(G.L < l ? 'opacity:.45' : '')}">${t} · ${l}</span>`)}</div>

    <h2>So sammelst du XP</h2>
    <div class="xp-how">
      <span>Training abschließen</span><b>+${XP.workout}</b>
      <span>Je Arbeitssatz (bis ${XP.setCap})</span><b>+${XP.set}</b>
      <span>Satz stärker als dein Ghost</span><b>+${XP.ghost}</b>
      <span>Neuer Rekord</span><b>+${XP.pr}</b>
      ${mod('run') ? html`<span>Lauf, dazu ${XP.km} je Kilometer</span><b>+${XP.act}</b>
      <span>Lauf mit neuer Bestzeit</span><b>+${XP.runPr}</b>` : ''}
      <span>Protein-Ziel am Tag</span><b>+${XP.protein}</b>
      <span>Kalorien im Ziel (±10 %)</span><b>+${XP.kcal}</b>
      <span>Combo: Training + Protein am selben Tag</span><b>×1,5</b>
      <span>Wochenziel erreicht (${G.target} Einheiten)</span><b>+${XP.perfectWeek}</b>
      <span>Wochen-Quest</span><b>+${XP.quest}</b>
      <span>Rang-Stufe aufgestiegen</span><b>+${XP.rankStep}</b>
      <span>Erfolg: Bronze, Silber, Gold</span><b>+${XP.ach.join('/')}</b>
    </div>
    <p class="dim small" style="margin:10px 6px 0">Alle 4 perfekten Wochen gibt's ein Schutzschild. Es rettet deine Serie, wenn du mal eine Woche nicht kannst. Maximal 2. Für Krankheit und Urlaub trag auf „Heute“ eine Pause ein, die kostet kein Schild.</p>`;

  $('#rw-back').onclick = () => (history.length > 1 ? history.back() : go('/today'));
  $$('.sw', el).forEach((b) => b.onclick = () => {
    if (b.classList.contains('lock')) { toast(`Schaltest du mit Level ${b.dataset.lvl} frei`); return; }
    state.game.accent = b.dataset.acc; save(); applyAccent(b.dataset.acc);
    $$('.sw', el).forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#rw-secret').onclick = (ev) => {
    if (!secretOpen) { toast('Noch gesperrt. Es gibt einen geheimen Weg …'); return; }
    state.settings.lsd = !state.settings.lsd; save();
    initLsd(state.settings.lsd);
    rewardsPage(el, go);
  };
  $('#rw-share').onclick = () => shareCard(G);
  $('#rw-month').onclick = () => go('/month/' + ymOf());
}

// ---------- XP-Pop im Training ----------
export function floatXP(anchor, text) {
  if (!anchor) return;
  const s = document.createElement('span');
  s.className = 'xp-float';
  s.textContent = text;
  anchor.appendChild(s);
  setTimeout(() => s.remove(), 1600);
}

// ---------- Feiern ----------
let busy = false;
function overlay(inner, acts) {
  return new Promise((resolve) => {
    const o = document.createElement('div');
    o.className = 'celeb';
    o.innerHTML = `<div class="stage">${inner}</div><div class="acts">${acts.map((a, i) => `<button class="btn block ${i === 0 ? 'primary' : 'ghost'}" data-i="${i}">${a}</button>`).join('')}</div>`;
    document.body.appendChild(o);
    o.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => {
      o.classList.add('out');
      setTimeout(() => o.remove(), 300);
      resolve(+b.dataset.i);
    });
  });
}
async function showOne(it) {
  const G = game();
  if (it.type === 'level') {
    const unl = ACCENTS.filter((a) => a.lvl > it.from && a.lvl <= it.to);
    const newT = titleFor(it.to) !== titleFor(it.from) ? titleFor(it.to) : null;
    const secret = it.from < SECRET_LVL && it.to >= SECRET_LVL;
    setTimeout(() => celebrate(true), 350);
    const r = await overlay(`<div class="big-lv">${it.to}</div><div class="k">LEVEL UP</div><div class="h">Level ${it.to}</div>
      <div class="p">${newT ? `Neuer Titel: <b>${newT}</b>` : `Noch ${n0(G.need - G.into)} XP bis Level ${it.to + 1}.`}</div>
      ${unl.map((a) => `<div class="unl"><i style="background:${a.sw}"></i><div><b>Akzentfarbe ${a.n}</b><span>freigeschaltet</span></div></div>`).join('')}
      ${secret ? '<div class="unl"><i style="background:conic-gradient(#ff006e,#ffbe0b,#06d6a0,#3a86ff,#8338ec,#ff006e)"></i><div><b>Geheimer Modus</b><span>unter Belohnungen</span></div></div>' : ''}`,
      unl.length ? [`${unl.at(-1).n} ausprobieren`, 'Weiter'] : ['Weiter']);
    if (unl.length && r === 0) { state.game.accent = unl.at(-1).id; applyAccent(unl.at(-1).id); save(); }
  } else if (it.type === 'rank') {
    const t = Math.floor(it.step / 3);
    const nt = nextTarget(it.m, G.ms);
    setTimeout(() => celebrate(true), 350);
    await overlay(`${emblem(Math.min(5, t), t >= 5 ? 0 : it.step % 3, 132)}<div class="k">NEUER RANG</div><div class="h">${TIERS[Math.min(5, t)].n}</div>
      <div class="p"><b>${MUSCLES[it.m]}</b> ist aufgestiegen. +${XP.rankStep * (it.step - it.from)} XP.${nt ? `<br>Nächstes Ziel ${nt.tier.n}: ${nt.name.split(' – ')[0]} ${nt.bwEx ? (nt.w ? '+' + fmt(nt.w, 1) + ' kg' : '') : fmt(nt.w, 1) + '\u00a0kg'}\u00a0×\u00a0${nt.reps}.` : ''}</div>`, ['Weiter']);
  } else if (it.type === 'ach') {
    setTimeout(() => celebrate(false), 300);
    await overlay(`<div class="big-lv" style="font-size:0">${ICO.medal.replace('<svg', '<svg style="width:78px;height:78px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"')}</div>
      <div class="k">ERFOLG FREIGESCHALTET</div><div class="h"${Math.max(...it.a.n.split(' ').map((x) => x.length)) > 11 ? ' style="font-size:30px"' : ''}>${it.a.n}</div><div class="p">${it.a.d}${it.a.tier == null ? '' : `, ${TIER_N[it.a.tier]}`}. <b>+${it.a.xp} XP</b></div>`, ['Weiter']);
  }
}
// Einmaliges Intro für alle, die Zenit schon benutzen
async function intro(go) {
  const G = fresh();
  const r = await overlay(`<div class="big-lv">${G.L}</div><div class="k">Neu in Zenit</div><div class="h">Dein Training zählt jetzt</div>
    <div class="p">${state.workouts.filter((w) => !w.baseline).length > 1 ? 'Aus deinem bisherigen Verlauf hast du' : 'Mit deinem ersten Training hast du'} <b>${n0(G.xp)} XP</b> gesammelt. Das ist Level ${G.L}, <b>${G.title}</b>.</div>
    <div class="feat">
      <div>${ICO.rank}<span><b>Muskel-Ränge</b>Eisen bis Obsidian, je nachdem wie stark du im Verhältnis zu deinem Körpergewicht bist.</span></div>
      <div>${ICO.ghost.replace('<svg', '<svg style="fill:#fff;stroke:none"')}<span><b>Ghost-Duell</b>Jeder Satz tritt gegen dein letztes Training an. Stärker = XP.</span></div>
      <div>${ICO.bolt}<span><b>Combo ×1,5</b>Trainieren und am selben Tag dein Protein-Ziel treffen.</span></div>
    </div>`, ['Meine Ränge ansehen', 'Los geht\'s']);
  markShown();
  state.game.recap = weekStart(weekStart(Date.now()) - 3 * 864e5);
  state.game.month = ymShift(ymOf(), -1); save();
  if (r === 0) { sessionStorage.setItem('gains-prog-mode', 'ranks'); go('/progress'); }
}
// Wochenrückblick: beim ersten Öffnen in einer neuen Woche
const isoWeek = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const w1 = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7); };
async function recap() {
  const G = fresh();
  const ws = weekStart(Date.now());
  const last = weekStart(ws - 3 * 864e5);
  if ((state.game.recap || 0) >= last) return false;
  state.game.recap = last; save();
  const wk = G.wk[last];
  const all = wk ? (wk.sessions || 0) + (wk.acts || 0) : 0;
  if (!all) return false;
  const qs = (state.game.quests || {})[last] || [];
  const wkInfo = G.weeks.find((w) => w.ws === last) || {};
  const qd = qs.filter((q) => questProgress(q, wk).done).length;
  const cell = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  const r = await overlay(`<div class="k">KW ${isoWeek(last)} IM RÜCKBLICK</div><div class="h">+${n0(wk.xp)} XP</div>
    <div class="p">${wkInfo.st === 'perfect' ? `Wochenziel geschafft. Deine Serie steht bei <b>${G.streak} ${G.streak === 1 ? 'Woche' : 'Wochen'}</b>.` : wkInfo.st === 'shield' ? 'Wochenziel verpasst, aber dein <b>Schutzschild</b> hat die Serie gerettet.' : wkInfo.st === 'pause' ? 'Pausenwoche: Deine Serie ist unverändert.' : `Wochenziel diesmal verpasst (${all} von ${G.target}). Neue Woche, neue Chance.`}</div>
    <div class="recap">${cell(all, all === 1 ? 'Einheit' : 'Einheiten')}${wk.km ? cell(fmt(wk.km, 1), 'km gelaufen') : ''}${wk.sessions ? cell(wk.prs, 'Rekorde') + cell(wk.ghosts, 'Ghost besiegt') : ''}${cell(wk.protein || 0, 'Protein-Tage')}${qs.length ? cell(`${qd}/${qs.length}`, 'Quests') : ''}</div>`,
    ['Teilen', 'Weiter']);
  if (r === 0) shareCard(G, last);
  return true;
}

export async function maybeCelebrate(go) {
  if (busy || document.body.classList.contains('onb-open') || document.querySelector('.onb, .sheet-wrap, .celeb')) return;
  if (location.hash === '#/workout') return;
  const g = state.game;
  if (g.shownLevel == null) {
    const real = state.workouts.filter((w) => !w.baseline).length;
    if (!real) return; // Intro kommt nach dem ersten Training
    busy = true;
    try { await intro(go); } finally { busy = false; }
    return;
  }
  busy = true;
  try { if (await monthRecap(go)) return; await recap(); } finally { busy = false; }
  const list = pending();
  if (!list.length) { syncSteps(); return; }
  busy = true;
  try {
    for (const it of list.slice(0, 4)) await showOne(it);
  } finally { busy = false; markShown(); }
}

// ---------- Teilen-Karte (Instagram-Story-Format) ----------
// Teilen-Bilder sind immer schwarz, also die helle Variante der Akzentfarbe nehmen
export const shareBg = () => ({ black: '#000', navy: '#0a1229' })[state.settings.tone] || '#0b0e15';
export const shareInk = () => GLOW[accentId()] || '#ededef';
function hexPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 3 * i - Math.PI / 2;
    const x = cx + r * Math.cos(a) * 0.9, y = cy + r * Math.sin(a);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}
function drawEmblem(ctx, cx, cy, r, t, sub) {
  const c = TC[t];
  const g = ctx.createLinearGradient(cx - r * 0.3, cy - r, cx + r * 0.3, cy + r);
  g.addColorStop(0, c[0]); g.addColorStop(0.5, c[1]); g.addColorStop(1, c[2]);
  hexPath(ctx, cx, cy, r); ctx.fillStyle = g; ctx.fill();
  ctx.save(); hexPath(ctx, cx, cy, r * 0.8); ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  ctx.fillStyle = c[3]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(r * 0.42)}px Archivo, sans-serif`;
  ctx.fillText(t === 5 ? '◆' : ['III', 'II', 'I'][sub], cx, cy + 2);
}
export async function shareCard(G = game(), weekTs = null) {
  try { await document.fonts.load('800 40px Archivo'); } catch { /* egal */ }
  const W = 1080, H = 1920;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  try { ctx.fontStretch = 'expanded'; } catch { /* älteres Safari */ }
  const acc = shareInk();
  ctx.fillStyle = shareBg(); ctx.fillRect(0, 0, W, H);
  const rg = ctx.createRadialGradient(W * 0.8, 200, 0, W * 0.8, 200, 1100);
  rg.addColorStop(0, 'rgba(255,255,255,.12)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  const metal = (x0, x1) => { const g = ctx.createLinearGradient(x0, 0, x1, 0); [['#7c7c82', 0], ['#f4f4f6', .3], ['#9d9ea3', .48], ['#ffffff', .64], ['#85858b', 1]].forEach(([c, o]) => g.addColorStop(o, c)); return g; };
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = metal(340, 740); ctx.font = '800 96px Archivo, sans-serif';
  ctx.fillText('Zenit', W / 2, 200);
  // Level-Medaille
  const cx = W / 2, cy = 520;
  ctx.beginPath(); ctx.arc(cx, cy, 190, 0, Math.PI * 2); ctx.strokeStyle = '#1c1c20'; ctx.lineWidth = 18; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 190, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * G.frac); ctx.strokeStyle = acc; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 150, 0, Math.PI * 2); ctx.fillStyle = metal(cx - 150, cx + 150); ctx.fill();
  ctx.fillStyle = '#050505'; ctx.font = '800 150px Archivo, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillText(String(G.L), cx, cy + 8);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ededef'; ctx.font = '800 84px Archivo, sans-serif'; ctx.fillText(`Level ${G.L}`, W / 2, 840);
  ctx.fillStyle = acc; ctx.font = '600 46px -apple-system, system-ui, sans-serif'; ctx.fillText(G.title, W / 2, 910);
  // Woche
  const ws = weekTs || weekStart(Date.now()), wk = G.wk[ws] || {};
  const stats = [[wk.sessions || 0, 'Trainings'], [wk.prs || 0, 'Rekorde'], [wk.ghosts || 0, 'Ghosts geschlagen']];
  ctx.fillStyle = '#8b8b91'; ctx.font = '500 38px -apple-system, system-ui, sans-serif'; ctx.fillText(weekTs ? 'Letzte Woche' : 'Diese Woche', W / 2, 1040);
  stats.forEach(([v, l], i) => {
    const x = 200 + i * 340;
    ctx.fillStyle = '#ededef'; ctx.font = '800 96px Archivo, sans-serif'; ctx.fillText(String(v), x, 1150);
    ctx.fillStyle = '#8b8b91'; ctx.font = '500 32px -apple-system, system-ui, sans-serif'; ctx.fillText(l, x, 1200);
  });
  // Ränge je Gruppe
  const groups = [['Brust', ['chest']], ['Rücken', ['lats', 'midback']], ['Schultern', ['shoulders']], ['Arme', ['biceps', 'triceps']], ['Beine', ['quads', 'hamstrings', 'glutes']]];
  const shown = groups.map(([n, ms]) => { const v = ms.filter((m) => G.ranks[m]); return v.length ? [n, Math.floor(v.reduce((a, m) => a + G.ranks[m].step, 0) / v.length)] : [n, null]; });
  shown.forEach(([n, st], i) => {
    const x = 130 + i * 205, y = 1400;
    if (st == null) { hexPath(ctx, x, y, 70); ctx.fillStyle = '#16161a'; ctx.fill(); }
    else drawEmblem(ctx, x, y, 70, Math.min(5, Math.floor(st / 3)), st % 3);
    ctx.fillStyle = '#ededef'; ctx.font = '600 32px -apple-system, system-ui, sans-serif'; ctx.textBaseline = 'alphabetic'; ctx.fillText(n, x, y + 125);
    ctx.fillStyle = st == null ? '#4d4d53' : TIER_HEX[Math.min(5, Math.floor(st / 3))]; ctx.font = '600 28px -apple-system, system-ui, sans-serif';
    ctx.fillText(st == null ? '–' : TIERS[Math.min(5, Math.floor(st / 3))].n, x, y + 165);
  });
  ctx.fillStyle = '#ededef'; ctx.font = '700 44px -apple-system, system-ui, sans-serif';
  ctx.fillText(`${G.streak} ${G.streak === 1 ? 'Woche' : 'Wochen'} Rhythmus am Stück`, W / 2, 1720);
  ctx.fillStyle = '#4d4d53'; ctx.font = '500 32px -apple-system, system-ui, sans-serif'; ctx.fillText('Trainiert mit Zenit', W / 2, 1820);
  await shareCanvas(cv, `Zenit-Level-${G.L}.png`, 'Mein Zenit-Fortschritt');
}
export async function shareCanvas(cv, name, title) {
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const file = new File([blob], name, { type: 'image/png' });
  if (await shareNative(file)) return;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Bild gespeichert');
}

// ---------- Monatsrückblick ----------
const hours = (min) => (min >= 60 ? `${fmt(min / 60, min < 600 ? 1 : 0)} h` : `${min} min`);
const signed = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), d)}`;
export function monthPage(el, ym, go) {
  const S = monthStats(ym), first = firstMonth(), cur = ymOf();
  const cmp = S.prevTotal && !S.running ? S.total - S.prevTotal : null;
  el.innerHTML = html`<div class="top"><button class="iconbtn" id="mo-back" aria-label="Zurück">${raw(ICO.back)}</button><div class="title-s">Monatsrückblick</div><div style="width:44px"></div></div>
    <div class="day-nav"><button class="iconbtn plain" id="mo-prev" aria-label="Voriger Monat" ${ym <= first ? 'disabled style="opacity:.25"' : ''}>${raw(ICO.back)}</button><b>${S.label}${S.running ? ' bisher' : ''}</b><button class="iconbtn plain" id="mo-next" aria-label="Nächster Monat" style="transform:scaleX(-1);${ym >= cur ? 'opacity:.25' : ''}" ${ym >= cur ? 'disabled' : ''}>${raw(ICO.back)}</button></div>
    <div class="mo-hero"><b>${S.total}</b><span>${S.total === 1 ? 'Einheit' : 'Einheiten'}${cmp ? `, ${Math.abs(cmp)} ${cmp > 0 ? 'mehr' : 'weniger'} als im Vormonat` : ''}</span></div>
    ${S.runs ? html`<h2>Laufen</h2><div class="stats"><div><b>${fmt(S.km, 1)}</b><span>Kilometer${S.prevKm && !S.running ? `, ${signed(S.km - S.prevKm, 0)} zum Vormonat` : ''}</span></div><div><b>${S.runs}</b><span>${S.runs === 1 ? 'Lauf' : 'Läufe'}, ${hours(S.runMin)}</span></div><div><b>${fmt(S.long, 1)}</b><span>km am Stück</span></div></div>
    ${S.runPrs.length ? html`<div class="group mt">${S.runPrs.map((p) => html`<div class="li" style="cursor:default"><div class="meta"><div class="name">${distName(p.d)}</div><div class="sub">Neue Bestzeit ${fmtTime(p.to)}</div></div><div class="end"><span class="up-t">−${fmtTime(p.from - p.to)}</span></div></div>`)}</div>` : ''}` : ''}
    ${S.workouts ? html`${S.runs ? html`<h2>Kraft</h2>` : ''}<div class="stats"><div><b>${hours(S.minutes)}</b><span>im Gym</span></div><div><b>${fmt(S.tons, 1)}</b><span>Tonnen bewegt</span></div><div><b>${n0(S.sets)}</b><span>${S.sets === 1 ? 'Arbeitssatz' : 'Arbeitssätze'}</span></div></div>
    <h2>Rekorde <span class="act">${S.prCount}</span></h2>
    ${S.prs.length ? html`<div class="group">${S.prs.slice(0, 5).map((p) => html`<div class="li" data-ex="${p.exId}"><div class="meta"><div class="name">${p.name}</div><div class="sub">Geschätztes Maximum ${fmt(p.to, 1)} kg</div></div><div class="end"><span class="up-t">+${fmt(p.gain, 1)} kg</span></div></div>`)}</div>` : html`<div class="card muted small">In diesem Monat kein neuer Rekord.</div>`}
    ${S.ranks.length ? html`<h2>Rang-Aufstiege</h2><div class="group">${S.ranks.map((r) => html`<div class="li" style="cursor:default">${raw(emblem(Math.min(5, Math.floor(r.to / 3)), r.to % 3, 34))}<div class="meta"><div class="name">${MUSCLES[r.m]}</div><div class="sub">Von ${stepLabel(r.from)} auf ${stepLabel(r.to)}</div></div></div>`)}</div>` : ''}
    <h2>Schwerpunkte</h2>
    <div class="group">
      <div class="li" style="cursor:default"><div class="meta"><div class="name">Meiste Sätze</div><div class="sub">${S.muscles.map(([m, k]) => `${MUSCLES[m]} (${k})`).join(', ') || '–'}</div></div></div>
      ${S.fav ? html`<div class="li" style="cursor:default"><div class="meta"><div class="name">Häufigste Übung</div><div class="sub">${S.fav.name}, ${S.fav.sets} ${S.fav.sets === 1 ? 'Satz' : 'Sätze'}</div></div></div>` : ''}
      <div class="li" style="cursor:default"><div class="meta"><div class="name">Ghost geschlagen</div><div class="sub">${n0(S.ghosts)} Sätze stärker als beim letzten Mal</div></div></div>
    </div>` : S.total ? '' : html`<div class="card muted small">Kein Training in diesem Monat.</div>`}
    ${mod('food') && S.foodDays ? html`<h2>Ernährung</h2><div class="stats"><div><b>${n0(S.avgKcal)}</b><span>kcal am Tag im Schnitt</span></div><div><b>${S.proteinDays}/${S.foodDays}</b><span>Tage mit Protein-Ziel</span></div><div><b>${S.kcalDays}/${S.foodDays}</b><span>Tage im Kalorienziel</span></div></div>` : ''}
    ${S.weight ? html`<h2>Gewicht</h2><div class="card row between"><b>${fmt(S.weight.from, 1)} auf ${fmt(S.weight.to, 1)} kg</b><span class="muted">${signed(S.weight.diff)} kg</span></div>` : ''}
    ${S.total ? html`<button class="btn primary block mt" id="mo-share">${raw(ICO.share)} Teilen</button><p class="dim tiny center" style="margin-top:10px">Das Bild enthält kein Körpergewicht und keine Ernährung.</p>` : ''}`;
  $('#mo-back').onclick = () => (history.length > 1 ? history.back() : go('/rewards'));
  const turn = (x) => { history.replaceState(null, '', '#/month/' + ymShift(ym, x)); monthPage(el, ymShift(ym, x), go); };
  $('#mo-prev').onclick = () => { if (ym > first) turn(-1); };
  $('#mo-next').onclick = () => { if (ym < cur) turn(1); };
  $$('[data-ex]', el).forEach((r) => r.onclick = () => go('/ex/' + encodeURIComponent(r.dataset.ex)));
  const sh = $('#mo-share'); if (sh) sh.onclick = () => shareMonth(S);
}
// Bild im Story-Format. Bewusst ohne Körpergewicht und Ernährung.
async function shareMonth(S) {
  try { await document.fonts.load('800 40px Archivo'); } catch { /* egal */ }
  const W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), acc = shareInk();
  try { ctx.fontStretch = 'expanded'; } catch { /* älteres Safari */ }
  const sans = '-apple-system, system-ui, sans-serif';
  // Langer Text wird kleiner, bis er passt
  const text = (t, x, y, weight, px, fam, color, max = 940) => { let s = px; do { ctx.font = `${weight} ${s}px ${fam}`; s -= 2; } while (ctx.measureText(t).width > max && s > 18); ctx.fillStyle = color; ctx.fillText(t, x, y); };
  ctx.fillStyle = shareBg(); ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.8, 200, 0, W * 0.8, 200, 1100); g.addColorStop(0, acc + '33'); g.addColorStop(1, '#00000000');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  text('Zenit', W / 2, 200, 800, 84, 'Archivo, sans-serif', '#ededef');
  text(`${S.label}${S.running ? ' bisher' : ''}`, W / 2, 285, 600, 46, sans, acc);
  text(String(S.total), W / 2, 590, 800, 280, 'Archivo, sans-serif', '#ffffff');
  text(S.total === 1 ? 'Einheit' : 'Einheiten', W / 2, 670, 600, 48, sans, '#8b8b91');
  (S.runs ? [[fmt(S.km, 0), 'km gelaufen'], S.workouts ? [fmt(S.tons, 1), 'Tonnen bewegt'] : [hours(S.runMin), 'unterwegs'], [String(S.prCount + S.runPrs.length), S.prCount + S.runPrs.length === 1 ? 'Rekord' : 'Rekorde']] : [[hours(S.minutes), 'im Gym'], [fmt(S.tons, 1), 'Tonnen bewegt'], [String(S.prCount), S.prCount === 1 ? 'Rekord' : 'Rekorde']]).forEach(([v, l], i) => { const x = 200 + i * 340; text(v, x, 860, 800, 84, 'Archivo, sans-serif', '#ededef', 310); text(l, x, 915, 500, 34, sans, '#8b8b91', 310); });
  let y = 1070;
  const list = (title, rows) => { if (!rows.length) return; text(title, W / 2, y, 700, 40, sans, '#8b8b91'); y += 78; for (const [a, b] of rows) { ctx.textAlign = 'left'; text(a, 100, y, 600, 42, sans, '#ededef', 620); ctx.textAlign = 'right'; text(b, W - 100, y, 700, 42, sans, acc, 270); ctx.textAlign = 'center'; y += 74; } y += 46; };
  list('Lauf-Bestzeiten', S.runPrs.slice(0, 2).map((p) => [distName(p.d), fmtTime(p.to)]));
  list('Stärkste Rekorde', S.prs.slice(0, 3).map((p) => [p.name, `+${fmt(p.gain, 1)} kg`]));
  list('Rang-Aufstiege', S.ranks.slice(0, 3).map((r) => [MUSCLES[r.m], stepLabel(r.to)]));
  text('Trainiert mit Zenit', W / 2, 1830, 500, 32, sans, '#6b6b72');
  await shareCanvas(cv, `Zenit-${S.ym}.png`, `Zenit ${S.label}`);
}
// Beim ersten Öffnen im neuen Monat: kurzer Rückblick auf den letzten
async function monthRecap(go) {
  const last = ymShift(ymOf(), -1), seen = state.game.month || '';
  if (seen >= last) return false;
  state.game.month = last; save();
  const S = monthStats(last);
  if (!S.total) return false;
  const cell = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  const r = await overlay(`<div class="k">${S.label.toUpperCase()} IM RÜCKBLICK</div><div class="h">${S.total} ${S.total === 1 ? 'Einheit' : 'Einheiten'}</div>
    <div class="p">${S.prs[0] ? `Dein stärkster Fortschritt: <b>${esc(S.prs[0].name)}</b>, +${fmt(S.prs[0].gain, 1)} kg.` : 'Neuer Monat, neue Rekorde.'}</div>
    <div class="recap">${S.runs ? cell(fmt(S.km, 1), 'km gelaufen') : ''}${S.workouts ? cell(hours(S.minutes), 'im Gym') + cell(fmt(S.tons, 1), 'Tonnen') + cell(S.prCount, S.prCount === 1 ? 'Rekord' : 'Rekorde') + cell(S.ghosts, 'Ghost besiegt') : ''}${S.ranks.length ? cell(S.ranks.length, S.ranks.length === 1 ? 'Rang-Aufstieg' : 'Rang-Aufstiege') : ''}${mod('food') && S.foodDays ? cell(S.proteinDays, 'Protein-Tage') : ''}</div>`,
    ['Ganzen Monat ansehen', 'Weiter']);
  if (r === 0) { go('/month/' + last); return true; }
  return false;
}
export { levelOf };
