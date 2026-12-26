// Ernährung: Tagesübersicht, Open-Food-Facts-Suche, Barcode-Scanner, eigene Lebensmittel, Ziele
import { state, save, currentBW, setBW } from './store.js';
import { CHEV, askBodyweight } from './app.js';
import { $, $$, html, raw, esc, toast, sheet, confirmSheet, num, fmt, uid, todayKey, addDays, fmtDayKey, fmtDate, keyToDate, debounce } from './util.js';
import { ideas, ideaCard, recipeSheet, allIdeasSheet, FILTERS, MEALS_DB } from './meals.js';
import { game, XP, refreshQuests } from './game.js';
import { mod } from './privacy.js';
import { GOALS, goalOf } from './goals.js';
import {
  ACT, calcNeeds, entryVals, sumVals, goalFor, setGoals, changeFood, splitGoals, splitOn, SPLIT_PCT, isTrainDay, kcalFloor,
  foodKey, isFavFood, toggleFavFood, remember, entryOf, lastMeal, copyEntries, saveMeal, weekSummary, thisWeek, checkGoal, acceptCheck,
} from './nutrition.js';
import { changeGoal } from './onboarding.js';
import { backupCard, bindBackupCard } from './backup.js';

let ideaF = 'fit';

const MEALS = [['b', 'Frühstück'], ['l', 'Mittagessen'], ['d', 'Abendessen'], ['s', 'Snacks']];
let day = todayKey();
let view = 'day', week = null; // Tages- oder Wochenansicht
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';

const I = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  l: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  r: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
};

export function render(el) {
  if (view === 'week') { renderWeek(el); return; }
  const log = state.food.log[day] || [];
  const tot = sumVals(log);
  const g = goalFor(day);
  const yest = log.length ? null : (state.food.log[addDays(day, -1)] || []);
  const pct = Math.min(1, tot.kcal / (g.kcal || 1));
  const over = tot.kcal > g.kcal;
  const C = 2 * Math.PI * 52;
  el.innerHTML = html`
    <div class="top"><h1>Essen</h1><button class="iconbtn" id="goals" aria-label="Ziele">${raw(I.gear)}</button></div>
    ${mod('train') ? '' : backupCard()}
    ${raw(viewSeg())}
    <div class="day-nav">
      <button class="iconbtn plain" id="prev">${raw(I.l)}</button><b>${fmtDayKey(day)}</b><button class="iconbtn plain" id="next">${raw(I.r)}</button>
    </div>
    ${g.kind ? html`<div class="seg daykind" id="daykind"><button data-k="t" class="${g.kind === 't' ? 'on' : ''}">Trainingstag</button><button data-k="r" class="${g.kind === 'r' ? 'on' : ''}">Ruhetag</button></div>` : ''}
    <div class="card">
      <div class="ring-wrap">
        <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" style="stroke:var(--graphite)" stroke-width="10"/>
          <circle class="fg" cx="60" cy="60" r="52" fill="none" style="stroke:${raw(over ? 'var(--bad)' : 'currentColor')}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/></svg>
          <div class="c"><b>${fmt(Math.abs(g.kcal - tot.kcal), 0)}</b><span>${over ? 'kcal drüber' : 'kcal übrig'}</span></div></div>
        <div class="kcal-side"><div class="muted small">Gegessen</div><div class="d kc-big">${fmt(tot.kcal, 0)}</div><div class="muted small">von ${fmt(g.kcal, 0)} kcal</div></div>
      </div>
      <div class="macros3">
        ${macroBar('Protein', tot.p, g.p, 'g', 'var(--p)')}
        ${macroBar('Kohlenhydrate', tot.c, g.c, 'g', 'var(--c)')}
        ${macroBar('Fett', tot.f, g.f, 'g', 'var(--f)')}
      </div>
    </div>
    ${state.settings.foodGoals.calc ? html`<button class="li calc-row" id="calc-open"><div class="meta"><div class="name">${goalOf(state.profile.goal).name}: ${fmt(state.settings.foodGoals.kcal, 0)} kcal am Tag</div><div class="sub">${g.kind ? `Im Wochenschnitt, am ${g.kind === 't' ? 'Trainingstag mehr' : 'Ruhetag weniger'}` : 'Bedarf neu berechnen'}</div></div>${raw(CHEV)}</button>`
      : html`<div class="hero beam calc-hero"><div class="k">Noch kein persönliches Ziel</div><div class="t" style="font-size:26px">Wie viel darfst du essen?</div>
        <div class="s">Gewicht, Größe und Ziel eingeben, GAINS rechnet deinen Kalorienbedarf aus.</div>
        <button class="btn primary metal shimmer block" id="calc-open">Kalorienbedarf berechnen</button></div>`}
    ${day === todayKey() ? checkCard() : ''}
    ${comboBanner(tot, g)}
    ${yest && yest.length ? html`<button class="btn block mb" id="copy-day">Alles von gestern übernehmen (${fmt(sumVals(yest).kcal, 0)} kcal)</button>` : ''}
    <h2 style="margin-top:22px">Ideen für heute <button class="act" id="ideas-all">Alle</button></h2>
    <div class="idea-chips" id="idea-f">${FILTERS.slice(0, 6).map(([k, n]) => html`<button class="chip ${k === ideaF ? 'on' : ''}" data-f="${k}">${n}</button>`)}</div>
    <div class="ideas" id="ideas">${ideas(ideaF, { kcal: g.kcal - tot.kcal, p: g.p - tot.p }).slice(0, 8).map(ideaCard)}</div>
    ${MEALS.map(([k, name]) => {
      const items = log.filter((e) => e.meal === k);
      const t = sumVals(items);
      return html`<div class="meal"><div class="meal-h"><b>${name}</b><span class="kcal">${fmt(t.kcal, 0)} kcal</span><button class="addbtn" data-add="${k}" aria-label="${name} hinzufügen"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>
        ${items.map((e) => html`<div class="food-row" data-e="${e.id}">${e.img ? raw(`<div class="food-img" style="background-image:url('${esc(e.img)}')"></div>`) : raw('<div class="food-img"></div>')}
          <div class="meta"><div class="name">${e.name}</div><div class="dim small">${e.quick ? 'Schnell-Eintrag' : fmt(e.g, 0) + ' g'}${e.brand ? ' · ' + e.brand : ''}</div></div>
          <div class="right"><div class="kc">${fmt(entryVals(e).kcal, 0)}</div><div class="dim tiny">${fmt(entryVals(e).p, 0)} g Protein</div></div></div>`)}
        ${items.length >= 2 ? html`<div class="meal-act"><button class="chip" data-savemeal="${k}">Als Mahlzeit merken</button></div>` : ''}
        ${items.length ? '' : lastChip(k)}
      </div>`;
    })}
    <p class="dim tiny center">Lebensmittel-Daten: Open Food Facts (ODbL)</p>`;
  bindViewSeg(el); bindCheck(el);
  $$('#daykind button').forEach((b) => b.onclick = () => { (state.food.dayType ||= {})[day] = b.dataset.k; save(); render(el); });
  $$('[data-last]').forEach((b) => b.onclick = () => { const m = b.dataset.last, l = lastMeal(day, m); if (!l) return; copyEntries(l.items, day); save(); toast(`${MEALS.find((x) => x[0] === m)[1]} übernommen`); render(el); });
  $$('[data-savemeal]').forEach((b) => b.onclick = () => nameMeal(log.filter((e) => e.meal === b.dataset.savemeal), MEALS.find((x) => x[0] === b.dataset.savemeal)[1]));
  const cd = $('#copy-day'); if (cd) cd.onclick = () => { copyEntries(yest, day); save(); toast('Von gestern übernommen'); render(el); };
  $('#prev').onclick = () => { day = addDays(day, -1); render(el); };
  $('#next').onclick = () => { day = addDays(day, 1); render(el); };
  $('#goals').onclick = () => goalsSheet(() => render(el));
  bindBackupCard(el, () => render(el));
  $('#calc-open').onclick = () => calorieCalc(() => render(el));
  $$('[data-add]').forEach((b) => b.onclick = () => addSheet(b.dataset.add, () => render(el)));
  const left = { kcal: g.kcal - tot.kcal, p: g.p - tot.p };
  const bindIdeas = () => $$('#ideas [data-idea]').forEach((c) => c.onclick = () => recipeSheet(MEALS_DB.find((m) => m.id === c.dataset.idea), day, () => render(el)));
  $$('#idea-f .chip').forEach((c) => c.onclick = () => {
    ideaF = c.dataset.f; $$('#idea-f .chip').forEach((x) => x.classList.toggle('on', x === c));
    const box = $('#ideas'); box.innerHTML = String(html`${ideas(ideaF, left).slice(0, 8).map(ideaCard)}`); box.scrollLeft = 0; bindIdeas();
  });
  bindIdeas();
  $('#ideas-all').onclick = () => allIdeasSheet(left, day, () => render(el));
  $$('[data-e]').forEach((r) => r.onclick = () => {
    const e = (state.food.log[day] || []).find((x) => x.id === r.dataset.e);
    if (e) amountSheet(e, { edit: true, meal: e.meal, after: () => render(el) });
  });
}

// Combo: Training + Protein-Ziel am selben Tag = ×1,5 XP auf das Training
function comboBanner(tot, g) {
  if (day !== todayKey() || !mod('game') || !mod('train')) return '';
  const G = game();
  const d = G.day[day] || {};
  const trained = (d.train || 0) > 0;
  const hit = (state.food.log[day] || []).length > 0 && tot.p >= g.p * 0.95;
  const need = Math.max(1, Math.ceil(g.p * 0.95 - tot.p));
  if (trained && hit) return html`<div class="combo-banner on"><div class="x">×1,5</div><div><b>Combo geschafft.</b> Training und Protein-Ziel heute: +${Math.round(d.combo || d.xp * XP.comboMul)} XP extra.</div></div>`;
  if (trained) return html`<div class="combo-banner"><div class="x">×1,5</div><div><b>Noch ${need} g Protein bis zur Combo.</b> Dein Training von heute zählt dann 1,5-fach: +${Math.round(d.xp * XP.comboMul)} XP.</div></div>`;
  if (hit) return html`<div class="combo-banner"><div class="x">×1,5</div><div><b>Protein-Ziel erreicht.</b> Wenn du heute noch trainierst, zählt das Training 1,5-fach.</div></div>`;
  return '';
}

function macroBar(label, v, goal, unit, color) {
  const p = Math.min(100, (v / (goal || 1)) * 100);
  return html`<div class="macro"><div class="ml">${label}</div><div class="mv d">${fmt(v, 0)}<span> / ${fmt(goal, 0)} ${unit}</span></div>
    <div class="bar-h"><div style="width:${p}%;background:${raw(color)}"></div></div></div>`;
}

// ---------- Open Food Facts ----------
const cache = new Map();
const cleanBrand = (b) => (Array.isArray(b) ? b[0] : (b || '').split(',')[0] || '').replace(/^xx:/, '').replace(/(^|\s|-)\w/g, (m) => m.toUpperCase()).trim();
function normalize(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n.energy_100g != null) kcal = n.energy_100g / 4.184;
  if (kcal == null && n['energy-kj_100g'] != null) kcal = n['energy-kj_100g'] / 4.184;
  let serving = p.serving_quantity ? +p.serving_quantity : null;
  if (!serving && p.serving_size) { const m = String(p.serving_size).match(/([\d.,]+)\s*(g|ml)/i); if (m) serving = num(m[1]); }
  return {
    code: p.code, name: p.product_name_de || p.product_name || 'Unbenannt', brand: cleanBrand(p.brands),
    img: p.image_front_small_url || null, serving,
    per100: { kcal: round(kcal), p: round(n.proteins_100g), c: round(n.carbohydrates_100g), f: round(n.fat_100g) },
  };
}
const round = (v) => (v == null || isNaN(v) ? 0 : Math.round(+v * 10) / 10);
const FIELDS = 'code,product_name,product_name_de,brands,nutriments,image_front_small_url,serving_size,serving_quantity';

async function searchOFF(q) {
  const key = q.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  let hits = [];
  try {
    const r = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&langs=de,en&page_size=30&fields=${FIELDS}`);
    if (!r.ok) throw new Error(r.status);
    hits = (await r.json()).hits || [];
  } catch {
    const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=30&fields=${FIELDS}`);
    if (!r.ok) throw new Error('Suche gerade nicht erreichbar');
    hits = (await r.json()).products || [];
  }
  const out = hits.map(normalize).filter((x) => x.per100.kcal || x.per100.p);
  cache.set(key, out);
  return out;
}
async function lookupBarcode(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  if (!r.ok && r.status !== 404) throw new Error('Datenbank nicht erreichbar');
  const j = await r.json();
  if (j.status !== 1 || !j.product) return null;
  return normalize({ ...j.product, code });
}

// ---------- Hinzufügen ----------
function addSheet(meal, after) {
  const known = () => (state.food.fav || []).length + state.food.recent.length > 0;
  let tab = known() ? 'often' : 'search';
  const s = sheet(html`
    <div class="top"><button class="iconbtn" data-close>${raw(I.x)}</button><div class="title-s">${MEALS.find((m) => m[0] === meal)[1]}</div><button class="btn small ghost" id="quick">Schnell</button></div>
    <div class="seg ftabs" id="ftabs"><button data-t="often">Häufig</button><button data-t="search">Suche</button><button data-t="scan">Scan</button><button data-t="meals">Mahlzeiten</button><button data-t="own">Eigene</button></div>
    <div id="fbody" class="mt"></div>`, { full: true, onClose: () => stopScan() });
  const body = $('#fbody', s);
  const done = () => { s.close(); after(); };
  const pick = (food) => amountSheet(food, { meal, after: done });
  const show = () => {
    stopScan();
    $$('#ftabs button', s).forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    if (tab === 'search') searchTab(body, pick);
    if (tab === 'scan') scanTab(body, pick);
    if (tab === 'often') oftenTab(body, pick, meal, done);
    if (tab === 'meals') mealsTab(body, meal, done);
    if (tab === 'own') ownTab(body, pick);
  };
  $$('#ftabs button', s).forEach((b) => b.onclick = () => { tab = b.dataset.t; show(); });
  $('#quick', s).onclick = () => quickSheet(meal, () => { s.close(); after(); });
  show();
}

const foodRow = (f, i) => html`<div class="food-row" data-i="${i}">
  ${f.img ? raw(`<div class="food-img" style="background-image:url('${esc(f.img)}')"></div>`) : raw('<div class="food-img"></div>')}
  <div class="meta"><div class="name">${f.name}</div><div class="dim small">${f.brand || ''}</div></div>
  <div class="right"><div class="kc">${fmt(f.per100.kcal, 0)}</div><div class="dim tiny">kcal je 100 g</div></div></div>`;

function listTab(body, list, pick, empty) {
  body.innerHTML = list.length ? `<div class="meal" style="padding:4px 0">${String(html`${list.map(foodRow)}`)}</div>` : `<div class="empty small">${esc(empty)}</div>`;
  $$('[data-i]', body).forEach((r) => r.onclick = () => pick(list[+r.dataset.i]));
}

// Favoriten zuerst, dann zuletzt benutzt. Das Plus trägt sofort die letzte Menge ein.
function oftenTab(body, pick, meal, done) {
  const fav = state.food.fav || [], rec = state.food.recent.filter((r) => !isFavFood(r)).slice(0, 25);
  const amount = (f) => f.lastG || f.serving || 100;
  const row = (f, i, l) => { const v = entryVals({ ...f, g: amount(f) }); return html`<div class="food-row often" data-l="${l}" data-i="${i}">
    <button class="star ${isFavFood(f) ? 'on' : ''}" data-star aria-label="Favorit">${raw(STAR)}</button>
    <div class="meta"><div class="name">${f.name}</div><div class="dim small">${fmt(amount(f), 0)} g, ${fmt(v.kcal, 0)} kcal, ${fmt(v.p, 0)} g Protein</div></div>
    <button class="addbtn" data-quick aria-label="${fmt(amount(f), 0)} g ${f.name} eintragen">${raw(PLUS)}</button></div>`; };
  const block = (t, list, l) => (list.length ? html`<h2 style="margin-top:14px">${t}</h2><div class="meal" style="padding:4px 0">${list.map((f, i) => row(f, i, l))}</div>` : '');
  body.innerHTML = fav.length + rec.length ? String(html`<p class="dim small" style="margin:0 4px">Plus trägt die letzte Menge sofort ein. Tipp auf den Namen, um sie zu ändern.</p>${block('Favoriten', fav, 'fav')}${block('Zuletzt', rec, 'rec')}`)
    : '<div class="empty small">Hier landen Lebensmittel, die du schon mal eingetragen hast. Mit dem Stern hältst du sie oben.</div>';
  $$('.often', body).forEach((r) => {
    const f = (r.dataset.l === 'fav' ? fav : rec)[+r.dataset.i];
    r.onclick = (ev) => {
      if (ev.target.closest('[data-star]')) { toggleFavFood(f); save(); oftenTab(body, pick, meal, done); return; }
      if (ev.target.closest('[data-quick]')) { addEntry(entryOf(f, amount(f), meal)); remember(f, amount(f)); save(); done(); return; }
      pick(f);
    };
  });
}

// Eigene Mahlzeiten: mehrere Lebensmittel mit einem Tipp
function mealsTab(body, meal, done) {
  const list = state.food.meals || [];
  body.innerHTML = list.length ? String(html`<div class="meal" style="padding:4px 0">${list.map((m, i) => { const v = sumVals(m.items); return html`<div class="food-row often" data-i="${i}">
      <div class="meta"><div class="name">${m.name}</div><div class="dim small">${m.items.length} Lebensmittel, ${fmt(v.kcal, 0)} kcal, ${fmt(v.p, 0)} g Protein</div></div>
      <button class="addbtn" data-quick aria-label="${m.name} eintragen">${raw(PLUS)}</button></div>`; })}</div>`)
    : '<div class="empty small">Noch keine eigenen Mahlzeiten. Trag zum Beispiel dein Frühstück ein und tipp dort auf „Als Mahlzeit merken“.</div>';
  $$('.often', body).forEach((r) => r.onclick = (ev) => {
    const m = list[+r.dataset.i];
    if (ev.target.closest('[data-quick]')) { copyEntries(m.items, day, meal); save(); toast(`${m.name} eingetragen`); done(); return; }
    const s = sheet(html`<div class="pad"><h3>${m.name}</h3>
      <div class="field mt"><label>Name</label><input class="inp" id="mm-n" value="${m.name}"></div>
      <ul class="rec-list">${m.items.map((e) => html`<li>${e.quick ? '' : fmt(e.g, 0) + ' g '}${e.name}</li>`)}</ul>
      <div class="row gap"><button class="btn ghost" id="mm-del" style="color:var(--bad)">Löschen</button><button class="btn primary grow" id="mm-ok">Fertig</button></div></div>`);
    $('#mm-ok', s).onclick = () => { m.name = $('#mm-n', s).value.trim() || m.name; save(); s.close(); mealsTab(body, meal, done); };
    $('#mm-del', s).onclick = async () => { s.close(); if (await confirmSheet('Mahlzeit löschen?', 'Deine bisherigen Einträge bleiben.', 'Löschen', true)) { state.food.meals = list.filter((x) => x !== m); save(); mealsTab(body, meal, done); } };
  });
}
function nameMeal(items, def) {
  const v = sumVals(items);
  const s = sheet(html`<div class="pad"><h3>Als Mahlzeit merken</h3><p class="muted small">${items.map((e) => e.name).join(', ')}. Zusammen ${fmt(v.kcal, 0)} kcal und ${fmt(v.p, 0)} g Protein.</p>
    <div class="field mt"><label>Name</label><input class="inp" id="nm-n" value="Mein ${def}"></div><button class="btn primary block" id="nm-ok">Merken</button></div>`);
  $('#nm-ok', s).onclick = () => { saveMeal($('#nm-n', s).value.trim() || def, items); save(); s.close(); toast('Gemerkt. Du findest sie unter Mahlzeiten.'); };
}
function lastChip(meal) {
  const l = lastMeal(day, meal); if (!l) return '';
  const names = l.items.map((e) => e.name).join(', ');
  return html`<div class="meal-act"><button class="chip" data-last="${meal}">Wie ${l.ago === 1 ? (day === todayKey() ? 'gestern' : 'am Vortag') : 'am ' + WD[(keyToDate(l.key).getDay() + 6) % 7]}: ${names.length > 26 ? names.slice(0, 25) + '…' : names}, ${fmt(sumVals(l.items).kcal, 0)} kcal</button></div>`;
}

function searchTab(body, pick) {
  body.innerHTML = `<div class="search"><span>${I.search}</span><input class="inp" id="fq" type="search" placeholder="z. B. Skyr, Haferflocken, Nutella" autocomplete="off" enterkeyhint="search"></div><div id="floc"></div><div id="fres" class="mt"></div>`;
  const q = $('#fq', body), res = $('#fres', body);
  let last = '';
  const run = async () => {
    const v = q.value.trim();
    if (v.length < 3 || v === last) return;
    last = v;
    res.innerHTML = '<div class="empty small">Suche …</div>';
    try {
      const list = await searchOFF(v);
      if (q.value.trim() !== v) return;
      listTab(res, list, pick, 'Nichts gefunden. Probier einen anderen Begriff oder leg ein eigenes Lebensmittel an.');
    } catch (e) {
      res.innerHTML = `<div class="empty small">Keine Verbindung zur Datenbank. ${navigator.onLine ? 'Kurz warten und nochmal probieren.' : 'Du bist offline.'}</div>`;
      last = '';
    }
  };
  // Bekannte Lebensmittel sofort zeigen, auch offline
  const local = () => {
    const v = q.value.trim().toLowerCase(), seen = new Set();
    const list = v.length < 2 ? [] : [...(state.food.fav || []), ...state.food.recent, ...state.food.own].filter((f) => f.name.toLowerCase().includes(v) && !seen.has(foodKey(f)) && seen.add(foodKey(f))).slice(0, 5);
    const box = $('#floc', body);
    box.innerHTML = list.length ? '<h2 style="margin-top:16px">Kennst du schon</h2><div id="floc-l"></div>' : '';
    if (list.length) listTab($('#floc-l', body), list, pick, '');
  };
  const later = debounce(run, 700);
  q.oninput = () => { local(); later(); };
  q.onkeydown = (e) => { if (e.key === 'Enter') { q.blur(); run(); } };
  setTimeout(() => q.focus(), 300);
}

// Barcode-Scanner (ZXing)
let reader = null, stream = null;
function stopScan() {
  try { reader && reader.reset(); } catch { /* egal */ }
  reader = null;
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
}
function scanTab(body, pick) {
  body.innerHTML = `<div class="scanner"><video id="cam" playsinline muted autoplay></video><div class="frame"></div></div>
    <p class="muted small center" id="scan-msg">Barcode in den Rahmen halten …</p>
    <div class="row gap"><input class="inp grow" id="code" inputmode="numeric" placeholder="oder Barcode eintippen"><button class="btn primary" id="code-ok">OK</button></div>`;
  const msg = $('#scan-msg', body);
  let busy = false;
  const handle = async (code) => {
    if (busy) return; busy = true;
    stopScan();
    msg.textContent = `Gefunden: ${code} – lade …`;
    try {
      const f = await lookupBarcode(code);
      if (!f) { msg.textContent = 'Produkt nicht in der Datenbank. Leg es unter „Eigene“ an.'; busy = false; return; }
      pick(f);
    } catch { msg.textContent = 'Keine Verbindung zur Datenbank.'; busy = false; }
  };
  $('#code-ok', body).onclick = () => { const c = $('#code', body).value.replace(/\D/g, ''); if (c.length >= 6) handle(c); };
  if (!window.ZXing || !navigator.mediaDevices) { msg.textContent = 'Kamera nicht verfügbar – Barcode bitte eintippen.'; return; }
  try {
    const hints = new Map();
    const F = ZXing.BarcodeFormat;
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128]);
    reader = new ZXing.BrowserMultiFormatReader(hints, 300);
    const video = $('#cam', body);
    reader.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1280 } } }, video, (result) => {
      if (result) handle(result.getText());
    }).then(() => { stream = video.srcObject; }).catch((e) => {
      msg.textContent = e && e.name === 'NotAllowedError' ? 'Kamera-Zugriff verweigert. In den iOS-Einstellungen erlauben oder Barcode eintippen.' : 'Kamera konnte nicht gestartet werden – Barcode eintippen.';
    });
  } catch { msg.textContent = 'Scanner konnte nicht starten – Barcode eintippen.'; }
}

function ownTab(body, pick) {
  const list = state.food.own;
  body.innerHTML = `<button class="btn primary block mb" id="own-new">+ Neues Lebensmittel</button><div id="own-list"></div>`;
  listTab($('#own-list', body), list, pick, 'Noch keine eigenen Lebensmittel – z. B. dein Shake oder ein Rezept.');
  $('#own-new', body).onclick = () => ownSheet(null, () => ownTab(body, pick));
}

function ownSheet(food, after) {
  const f = food || { id: uid('f'), name: '', brand: '', per100: { kcal: null, p: null, c: null, f: null }, serving: null, own: true };
  const s = sheet(html`<div class="pad"><h3>Eigenes Lebensmittel</h3>
    <div class="field mt"><label>Name</label><input class="inp" id="o-n" value="${f.name}" placeholder="z. B. Protein-Shake"></div>
    <p class="muted small">Nährwerte pro 100 g</p>
    <div class="row gap"><div class="field grow"><label>kcal</label><input class="inp" id="o-k" inputmode="decimal" value="${f.per100.kcal ?? ''}"></div>
      <div class="field grow"><label>Protein</label><input class="inp" id="o-p" inputmode="decimal" value="${f.per100.p ?? ''}"></div></div>
    <div class="row gap"><div class="field grow"><label>Kohlenh.</label><input class="inp" id="o-c" inputmode="decimal" value="${f.per100.c ?? ''}"></div>
      <div class="field grow"><label>Fett</label><input class="inp" id="o-f" inputmode="decimal" value="${f.per100.f ?? ''}"></div></div>
    <div class="field"><label>Portion in g (optional)</label><input class="inp" id="o-s" inputmode="decimal" value="${f.serving ?? ''}" placeholder="z. B. 30"></div>
    <button class="btn primary block" id="o-ok">Speichern</button></div>`);
  $('#o-ok', s).onclick = () => {
    f.name = $('#o-n', s).value.trim();
    if (!f.name) { toast('Name fehlt'); return; }
    f.per100 = { kcal: num($('#o-k', s).value) || 0, p: num($('#o-p', s).value) || 0, c: num($('#o-c', s).value) || 0, f: num($('#o-f', s).value) || 0 };
    f.serving = num($('#o-s', s).value);
    const i = state.food.own.findIndex((x) => x.id === f.id);
    if (i >= 0) state.food.own[i] = f; else state.food.own.unshift(f);
    save(); s.close(); after && after();
  };
}

function quickSheet(meal, after) {
  const s = sheet(html`<div class="pad"><h3>Schnell-Eintrag</h3>
    <div class="field mt"><label>Bezeichnung</label><input class="inp" id="q-n" placeholder="z. B. Döner"></div>
    <div class="row gap"><div class="field grow"><label>kcal</label><input class="inp" id="q-k" inputmode="decimal"></div>
      <div class="field grow"><label>Protein g</label><input class="inp" id="q-p" inputmode="decimal"></div></div>
    <div class="row gap"><div class="field grow"><label>Kohlenh. g</label><input class="inp" id="q-c" inputmode="decimal"></div>
      <div class="field grow"><label>Fett g</label><input class="inp" id="q-f" inputmode="decimal"></div></div>
    <button class="btn primary block" id="q-ok">Hinzufügen</button></div>`);
  $('#q-ok', s).onclick = () => {
    const kcal = num($('#q-k', s).value);
    if (!kcal) { toast('kcal eintragen'); return; }
    addEntry({ id: uid('e'), meal, quick: true, name: $('#q-n', s).value.trim() || 'Schnell-Eintrag', g: 1,
      per100: { kcal, p: num($('#q-p', s).value) || 0, c: num($('#q-c', s).value) || 0, f: num($('#q-f', s).value) || 0 } });
    s.close(); after();
  };
}

function addEntry(e) {
  (state.food.log[day] ||= []).push(e);
  save();
  toast(`${e.name} hinzugefügt`);
}

function amountSheet(food, { meal, edit = false, after }) {
  let m = meal;
  const def = edit ? food.g : (food.lastG || food.serving || 100);
  const quickBtns = [...new Set([food.serving, food.lastG, 50, 100, 150, 200, 250].filter(Boolean))].slice(0, 4);
  const s = sheet(html`<div class="pad">
    <div class="row gap">${food.img ? raw(`<div class="food-img" style="width:56px;height:56px;background-image:url('${esc(food.img)}')"></div>`) : ''}
      <div class="grow"><h3 style="margin:0">${food.name}</h3><div class="dim small">${food.brand || ''}</div></div>${food.quick ? '' : html`<button class="star ${isFavFood(food) ? 'on' : ''}" id="a-fav" aria-label="Favorit">${raw(STAR)}</button>`}</div>
    <div class="dim small mt">Pro 100 g: ${fmt(food.per100.kcal, 0)} kcal · ${fmt(food.per100.p, 1)} P · ${fmt(food.per100.c, 1)} K · ${fmt(food.per100.f, 1)} F</div>
    ${food.quick ? '' : html`<div class="field mt"><label>Menge (g)</label><input class="inp" id="a-g" inputmode="decimal" value="${def}" style="font-size:22px;font-weight:700"></div>
    <div class="qty-row">${quickBtns.map((v) => html`<button class="chip" data-q="${v}">${v === food.serving ? `Portion (${fmt(v, 0)} g)` : v + ' g'}</button>`)}</div>`}
    <div class="stat-row mt" id="a-prev"></div>
    <div class="field mt"><label>Mahlzeit</label><div class="seg" id="a-m">${MEALS.map(([k, n]) => html`<button data-m="${k}" class="${k === m ? 'on' : ''}">${{ b: 'Früh', l: 'Mittag', d: 'Abend', s: 'Snack' }[k]}</button>`)}</div></div>
    <div class="row gap">${edit ? html`<button class="btn ghost" id="a-del" style="color:var(--bad)">Löschen</button>` : ''}<button class="btn primary grow" id="a-ok">${edit ? 'Speichern' : 'Hinzufügen'}</button></div></div>`);
  const gIn = $('#a-g', s);
  const fb = $('#a-fav', s); if (fb) fb.onclick = () => { const on = toggleFavFood({ ...food, lastG: num(gIn.value) || food.lastG }); save(); fb.classList.toggle('on', on); toast(on ? 'Favorit: steht jetzt oben unter Häufig' : 'Kein Favorit mehr'); };
  const upd = () => {
    const g = food.quick ? 1 : num(gIn.value) || 0;
    const v = entryVals({ ...food, g });
    $('#a-prev', s).innerHTML = `<div class="stat"><b>${fmt(v.kcal, 0)}</b><span>kcal</span></div><div class="stat"><b>${fmt(v.p, 1)}</b><span>Protein g</span></div><div class="stat"><b>${fmt(v.c, 0)}/${fmt(v.f, 0)}</b><span>Kohlenh./Fett g</span></div>`;
  };
  if (gIn) gIn.oninput = upd;
  $$('[data-q]', s).forEach((b) => b.onclick = () => { gIn.value = b.dataset.q; upd(); });
  $$('#a-m button', s).forEach((b) => b.onclick = () => { m = b.dataset.m; $$('#a-m button', s).forEach((x) => x.classList.toggle('on', x === b)); });
  upd();
  $('#a-ok', s).onclick = () => {
    const g = food.quick ? 1 : num(gIn.value);
    if (!g) { toast('Menge eintragen'); return; }
    if (edit) { food.g = g; food.meal = m; save(); }
    else {
      addEntry(entryOf(food, g, m));
      remember(food, g);
      save();
    }
    s.close(); after && after();
  };
  const del = $('#a-del', s);
  if (del) del.onclick = () => { state.food.log[day] = (state.food.log[day] || []).filter((x) => x.id !== food.id); save(); s.close(); after && after(); };
}

// ---------- Ziele ----------
function goalsSheet(after) {
  const g = state.settings.foodGoals;
  const s = sheet(html`<div class="pad"><h3>Tagesziele</h3>
    <button class="li calc-cta" id="g-calc" style="width:100%;border:0;margin:10px 0 16px;border-radius:18px;background:var(--graphite);text-align:left">
      <div class="meta"><div class="name">Kalorienbedarf berechnen</div><div class="sub">Aus Gewicht, Größe, Alltag und Ziel</div></div>${raw(CHEV)}</button>
    <div class="row gap"><div class="field grow"><label>Kalorien</label><input class="inp" id="g-k" inputmode="numeric" value="${g.kcal}"></div>
      <div class="field grow"><label>Protein (g)</label><input class="inp" id="g-p" inputmode="numeric" value="${g.p}"></div></div>
    <div class="row gap"><div class="field grow"><label>Kohlenhydrate (g)</label><input class="inp" id="g-c" inputmode="numeric" value="${g.c}"></div>
      <div class="field grow"><label>Fett (g)</label><input class="inp" id="g-f" inputmode="numeric" value="${g.f}"></div></div>
    <button class="btn primary block" id="g-ok">Speichern</button>
    <button class="li calc-cta" id="g-split" style="width:100%;border:0;margin:16px 0 0;border-radius:18px;background:var(--graphite);text-align:left">
      <div class="meta"><div class="name">Trainings- und Ruhetage</div><div class="sub">${splitOn() ? 'An: mehr Kohlenhydrate, wenn du trainierst' : 'Jeden Tag das gleiche Ziel'}</div></div>${raw(CHEV)}</button></div>`);
  $('#g-split', s).onclick = () => { s.close(); splitSheet(after); };
  $('#g-calc', s).onclick = () => { s.close(); calorieCalc(after); };
  $('#g-ok', s).onclick = () => {
    const v = (id) => num($(id, s).value);
    setGoals({ ...g, kcal: v('#g-k') || g.kcal, p: v('#g-p') || g.p, c: v('#g-c') || g.c, f: v('#g-f') || g.f });
    save(); s.close(); after && after();
  };
}

// ---------- Trainings- und Ruhetage ----------
function splitSheet(after) {
  const d = { pct: 25, wd: [], ...(state.settings.foodSplit || {}) }; d.wd = [...d.wd];
  const s = sheet(html`<div class="pad"><h3>Trainings- und Ruhetage</h3>
    <p class="muted small">An Trainingstagen gibt es mehr Kohlenhydrate, an Ruhetagen weniger. Dein Wochenschnitt und dein Protein bleiben gleich.</p>
    <div class="group" style="background:var(--graphite)"><label class="li"><div class="meta"><div class="name">Nach Tag unterscheiden</div></div><input type="checkbox" class="switch" id="sp-on" ${d.on ? 'checked' : ''}></label></div>
    <div id="sp-more"><div class="small muted mb">Unterschied</div>
      <div class="seg" id="sp-pct" style="background:var(--graphite)">${SPLIT_PCT.map(([v, l]) => html`<button data-v="${v}">${l}</button>`)}</div>
      <div class="small muted mb mt">Feste Trainingstage (optional)</div>
      <div class="wd-row" id="sp-wd">${WD.map((l, i) => html`<button data-v="${i}">${l}</button>`)}</div>
      <p class="dim small" style="margin:8px 4px 0">Ohne feste Tage zählt ein Tag als Trainingstag, sobald du trainierst. Du kannst jeden Tag auch von Hand umstellen.</p>
      <div class="stats mt" id="sp-prev" style="grid-template-columns:1fr 1fr;background:var(--graphite)"></div></div>
    <button class="btn primary block mt" id="sp-ok">Speichern</button></div>`);
  const draw = () => {
    $('#sp-more', s).hidden = !d.on;
    $$('#sp-pct button', s).forEach((b) => b.classList.toggle('on', +b.dataset.v === d.pct));
    $$('#sp-wd button', s).forEach((b) => b.classList.toggle('on', d.wd.includes(+b.dataset.v)));
    const g = splitGoals(state.settings.foodGoals, { pct: d.pct, n: d.wd.length || state.profile.days || 3 }, kcalFloor({ w: currentBW(), h: state.profile.height, a: state.profile.age, sex: state.settings.sex }));
    $('#sp-prev', s).innerHTML = String(html`<div><b>${fmt(g.t.kcal, 0)}</b><span>kcal am Trainingstag, ${g.t.c} g Kohlenhydrate</span></div><div><b>${fmt(g.r.kcal, 0)}</b><span>kcal am Ruhetag, ${g.r.c} g Kohlenhydrate</span></div>`);
  };
  $('#sp-on', s).onchange = (e) => { d.on = e.target.checked; draw(); };
  $$('#sp-pct button', s).forEach((b) => b.onclick = () => { d.pct = +b.dataset.v; draw(); });
  $$('#sp-wd button', s).forEach((b) => b.onclick = () => { const v = +b.dataset.v; d.wd = d.wd.includes(v) ? d.wd.filter((x) => x !== v) : d.wd.length < 6 ? [...d.wd, v].sort() : d.wd; draw(); });
  $('#sp-ok', s).onclick = () => { changeFood(() => { state.settings.foodSplit = { on: !!d.on, pct: d.pct, wd: d.wd }; }); save(); s.close(); after && after(); };
  draw();
}

// ---------- Kalorienziel-Check ----------
const kgw = (v) => (Math.abs(v) < 0.05 ? 'gleich geblieben' : `${v > 0 ? 'gestiegen' : 'gesunken'}, etwa ${fmt(Math.abs(v), 2)} kg pro Woche`);
function checkCard() {
  if ((state.food.checkSnooze || '') > todayKey()) return '';
  const r = checkGoal();
  if (r.state !== 'propose') return '';
  const want = Math.abs(r.target) < 0.05 ? 'dein Gewicht halten' : `etwa ${fmt(Math.abs(r.target), 1)} kg pro Woche ${r.target < 0 ? 'abnehmen' : 'zunehmen'}`;
  return html`<div class="card bk-card" id="chk-card"><b>Vorschlag: ${fmt(r.kcal, 0)} statt ${fmt(state.settings.foodGoals.kcal, 0)} kcal</b>
    <p class="muted small">Du hast im Schnitt ${fmt(r.eaten, 0)} kcal gegessen und dein Gewicht ist ${kgw(r.trend)}. Dein Ziel heißt ${want}. Daraus schätze ich deinen Bedarf auf rund ${fmt(r.tdee, 0)} kcal.</p>
    <div class="row gap"><button class="btn primary small grow" id="chk-ok">Übernehmen</button><button class="btn small" id="chk-no">Später</button></div></div>`;
}
function bindCheck(el) {
  const ok = $('#chk-ok', el); if (!ok) return;
  ok.onclick = () => { const r = checkGoal(); if (r.state === 'propose') { acceptCheck(r); save(); toast(`Neues Tagesziel: ${fmt(r.kcal, 0)} kcal`); } render(el); };
  $('#chk-no', el).onclick = () => { state.food.checkSnooze = addDays(todayKey(), 7); save(); render(el); };
}
function checkText() {
  const r = checkGoal(), n = (v, a, b) => `${v} ${v === 1 ? a : b}`;
  if (r.state === 'profile') return 'Berechne zuerst deinen Kalorienbedarf, dann kann ich dein Ziel mit der Waage abgleichen.';
  if (r.state === 'need') return `Ich gleiche dein Ziel mit der Waage ab, sobald genug Daten da sind. Es fehlen noch: ${[r.food ? n(r.food, 'Tag Essen', 'Tage Essen') : '', r.weights ? n(r.weights, 'Mal wiegen', 'Mal wiegen') : '', r.span && !r.weights ? n(r.span, 'Tag Abstand', 'Tage Abstand') + ' zwischen erster und letzter Messung' : ''].filter(Boolean).join(', ')}.`;
  if (r.state === 'unclear') return 'Deine Einträge und die Waage passen nicht zusammen. Meist fehlen Mahlzeiten. Deshalb mache ich keinen Vorschlag.';
  if (r.state === 'ok') return `Dein Ziel passt: Gewicht ${kgw(r.trend)}, geschätzter Bedarf rund ${fmt(r.tdee, 0)} kcal.`;
  if (r.state === 'wait') return `Dein Ziel wurde gerade angepasst. Die nächste Prüfung kommt in ${n(r.left, 'Tag', 'Tagen')}.`;
  return `Vorschlag: ${fmt(r.kcal, 0)} statt ${fmt(state.settings.foodGoals.kcal, 0)} kcal. Du findest ihn in der Tagesansicht von heute.`;
}

// ---------- Wochenansicht ----------
const viewSeg = () => `<div class="seg" id="fview" style="margin-bottom:12px"><button data-v="day" class="${view === 'day' ? 'on' : ''}">Tag</button><button data-v="week" class="${view === 'week' ? 'on' : ''}">Woche</button></div>`;
function bindViewSeg(el) { $$('#fview button').forEach((b) => b.onclick = () => { if (view === b.dataset.v) return; view = b.dataset.v; week = null; render(el); }); }
let pickDay = null;
function renderWeek(el) {
  const now = thisWeek(); week ??= now;
  const S = weekSummary(week), end = keyToDate(S.days[6].key);
  const max = Math.max(...S.days.map((d) => Math.max(d.kcal, d.goal.kcal))) * 1.08;
  const y = (v) => ((v / max) * 100).toFixed(1);
  const sel = S.days.find((d) => d.key === pickDay) || [...S.days].reverse().find((d) => d.n) || S.days[0];
  const diff = S.avg ? S.avg.kcal - S.goal.kcal : 0;
  el.innerHTML = html`
    <div class="top"><h1>Essen</h1><button class="iconbtn" id="goals" aria-label="Ziele">${raw(I.gear)}</button></div>
    ${raw(viewSeg())}
    <div class="day-nav"><button class="iconbtn plain" id="prev" aria-label="Vorige Woche">${raw(I.l)}</button><b>${week === now ? 'Diese Woche' : `${fmtDate(week, false)} bis ${fmtDate(end, false)}`}</b><button class="iconbtn plain" id="next" aria-label="Nächste Woche" ${week === now ? 'disabled style="opacity:.25"' : ''}>${raw(I.r)}</button></div>
    ${S.avg ? html`<div class="stats">
      <div><b>${fmt(S.avg.kcal, 0)}</b><span>kcal am Tag, Ziel ${fmt(S.goal.kcal, 0)}</span></div>
      <div><b>${fmt(S.avg.p, 0)} g</b><span>Protein am Tag, Ziel ${fmt(S.goal.p, 0)} g</span></div>
      <div><b>${S.pHits}/${S.n}</b><span>Tage mit Protein-Ziel</span></div></div>
      <p class="dim small" style="margin:8px 4px 0">Schnitt aus ${S.n} ${S.n === 1 ? 'eingetragenen Tag' : 'eingetragenen Tagen'}${S.skipsToday ? ', heute zählt noch nicht mit' : ''}. ${Math.abs(diff) < S.goal.kcal * 0.03 ? 'Du triffst dein Ziel fast genau.' : `Du liegst ${fmt(Math.abs(diff), 0)} kcal ${diff > 0 ? 'über' : 'unter'} deinem Ziel.`}</p>`
      : html`<div class="card muted small">In dieser Woche ist noch nichts eingetragen.</div>`}
    <h2>Kalorien pro Tag</h2>
    <div class="card"><div class="wk-read" id="wk-read"></div>
      <div class="wk-bars" role="group" aria-label="Kalorien pro Tag">${S.days.map((d) => html`<button data-d="${d.key}" class="${d.key === sel.key ? 'on' : ''} ${d.today ? 'now' : ''}" aria-label="${WD[d.i]}: ${d.n ? fmt(d.kcal, 0) + ' kcal' : 'nichts eingetragen'}, Ziel ${fmt(d.goal.kcal, 0)}"><span class="col"><i style="height:${y(d.kcal)}%"></i><u style="bottom:${y(d.goal.kcal)}%"></u></span><em>${WD[d.i]}</em></button>`)}</div>
      <div class="wk-key"><span><u></u>Tagesziel</span></div></div>
    <div class="group">${S.days.filter((d) => !d.future).reverse().map((d) => html`<div class="li" data-open="${d.key}"><div class="meta"><div class="name">${fmtDayKey(d.key)}${d.goal.kind === 't' ? ' · Training' : ''}</div><div class="sub">${d.n ? `${fmt(d.p, 0)} g Protein, ${fmt(d.c, 0)} g Kohlenhydrate, ${fmt(d.f, 0)} g Fett` : 'Nichts eingetragen'}</div></div><div class="end">${d.n ? fmt(d.kcal, 0) + ' kcal' : '–'}</div></div>`)}</div>
    <h2>Gewicht</h2>
    <div class="card"><div class="row between"><div><b>${S.weight != null ? `${fmt(S.weight, 1)} kg im Schnitt` : 'Diese Woche noch nicht gewogen'}</b>
      <div class="muted small">${S.weightDiff != null ? `${S.weightDiff > 0 ? '+' : S.weightDiff < 0 ? '−' : '±'}${fmt(Math.abs(S.weightDiff), 1)} kg zur Vorwoche` : 'Zwei- bis dreimal pro Woche reicht, am besten morgens.'}</div></div><button class="btn small" id="wk-bw">Wiegen</button></div>
      <p class="dim small" style="margin:12px 0 0;line-height:1.45">${checkText()}</p></div>`;
  const read = (d) => { $('#wk-read').innerHTML = String(html`<b>${d.n ? fmt(d.kcal, 0) + ' kcal' : 'Nichts eingetragen'}</b><span>${fmtDayKey(d.key)}, Ziel ${fmt(d.goal.kcal, 0)}${d.today && d.n ? ', läuft noch' : ''}</span>`); };
  read(sel); bindViewSeg(el);
  $$('.wk-bars button').forEach((b) => b.onclick = () => { pickDay = b.dataset.d; $$('.wk-bars button').forEach((x) => x.classList.toggle('on', x === b)); read(S.days.find((d) => d.key === pickDay)); });
  $$('[data-open]').forEach((r) => r.onclick = () => { day = r.dataset.open; view = 'day'; render(el); window.scrollTo(0, 0); });
  $('#prev').onclick = () => { week = keyToDate(addDays(S.days[0].key, -7)).getTime(); pickDay = null; render(el); };
  $('#next').onclick = () => { if (week < now) { week = keyToDate(addDays(S.days[0].key, 7)).getTime(); pickDay = null; render(el); } };
  $('#goals').onclick = () => goalsSheet(() => render(el));
  $('#wk-bw').onclick = () => askBodyweight(() => render(el));
}

// ---------- Kalorienbedarf ----------
export function calorieCalc(after) {
  const pr = state.profile;
  const v = { w: currentBW(), h: pr.height, a: pr.age, sex: state.settings.sex || 'm', act: pr.activity || 1.55, goal: pr.goal || 'recomp' };
  const s = sheet(html`
    <div class="top"><button class="iconbtn" data-close aria-label="Schließen">${raw(I.x)}</button><div class="grow"></div></div>
    <h1>Kalorienbedarf</h1>
    <p class="page-sub">Wie viel du brauchst und wie viel du für dein Ziel essen solltest</p>
    <div class="group">
      <label class="li"><div class="meta"><div class="name">Gewicht</div></div><input class="inp calc-in d" id="c-w" inputmode="decimal" placeholder="kg" value="${v.w ? String(v.w).replace('.', ',') : ''}"><span class="unit">kg</span></label>
      <label class="li"><div class="meta"><div class="name">Größe</div></div><input class="inp calc-in d" id="c-h" inputmode="numeric" placeholder="cm" value="${v.h ?? ''}"><span class="unit">cm</span></label>
      <label class="li"><div class="meta"><div class="name">Alter</div></div><input class="inp calc-in d" id="c-a" inputmode="numeric" placeholder="Jahre" value="${v.a ?? ''}"><span class="unit">Jahre</span></label>
    </div>
    <div class="seg" id="c-sex"><button data-v="m" class="${v.sex === 'm' ? 'on' : ''}">Mann</button><button data-v="w" class="${v.sex === 'w' ? 'on' : ''}">Frau</button></div>

    <h2>Dein Alltag</h2>
    <div class="group" id="c-act">${ACT.map(([f, n, d]) => html`<div class="li" data-v="${f}"><div class="meta"><div class="name">${n}</div><div class="sub">${d}</div></div><div class="check ${f === v.act ? 'on' : ''}"></div></div>`)}</div>

    <h2>Dein Ziel</h2>
    <p class="dim small" style="margin:-4px 4px 12px">Bestimmt auch deine Wiederholungen im Training.</p>
    <div class="goal-grid" id="c-goal">${Object.entries(GOALS).map(([k, G]) => html`<button class="goal ${k === v.goal ? 'on' : ''}" data-v="${k}"><b>${G.name}</b><span>${G.note}</span></button>`)}</div>

    <div class="calc-res" id="c-res"></div>
    <div class="sheet-foot"><button class="btn primary metal block" id="c-ok">Als Tagesziel übernehmen</button></div>`, { full: true });

  let last = null;
  const read = () => {
    v.w = num($('#c-w', s).value); v.h = num($('#c-h', s).value); v.a = num($('#c-a', s).value);
    const r = calcNeeds(v);
    const box = $('#c-res', s);
    if (!r) { box.innerHTML = '<div class="empty small">Trag Gewicht, Größe und Alter ein, dann rechne ich deinen Bedarf aus.</div>'; $('#c-ok', s).disabled = true; return; }
    $('#c-ok', s).disabled = false;
    const wk = Math.abs(r.weekly) < 0.05 ? 'Dein Gewicht bleibt etwa gleich.' : `Etwa ${fmt(Math.abs(r.weekly), 2)} kg ${r.weekly < 0 ? 'weniger' : 'mehr'} pro Woche.`;
    box.innerHTML = String(html`
      <div class="res-main"><span>Du darfst essen</span><b class="d" id="c-kcal">${fmt(r.kcal, 0)}</b><em>kcal pro Tag</em></div>
      <div class="stats">
        <div><b>${fmt(r.tdee, 0)}</b><span>Bedarf zum Halten</span></div>
        <div><b>${fmt(r.bmr, 0)}</b><span>Grundumsatz</span></div>
        <div><b>${r.kcal - r.tdee > 0 ? '+' : r.kcal < r.tdee ? '−' : ''}${fmt(Math.abs(r.kcal - r.tdee), 0)}</b><span>${r.kcal < r.tdee ? 'Defizit' : r.kcal > r.tdee ? 'Überschuss' : 'Ausgleich'}</span></div>
      </div>
      <div class="macro-row">
        <div><b class="d">${r.p}</b><span>g Protein</span></div>
        <div><b class="d">${r.c}</b><span>g Kohlenhydrate</span></div>
        <div><b class="d">${r.f}</b><span>g Fett</span></div>
      </div>
      <p class="small muted" style="margin:12px 4px 0">${wk}${r.clamped ? ' Weniger solltest du nicht essen, deshalb ist das Ziel auf deinen Grundumsatz begrenzt.' : ''}</p>
      <p class="dim tiny" style="margin:6px 4px 0">Berechnet nach der Mifflin-St-Jeor-Formel. Ein Richtwert: Wiege dich regelmäßig und passe nach 2 bis 3 Wochen an.</p>`);
    if (last !== r.kcal && window.Motion) {
      const el = $('#c-kcal', s), from = last ?? 0, to = r.kcal;
      window.Motion.animate(from, to, { duration: 0.6, ease: [0.16, 1, 0.3, 1], onUpdate: (x) => { el.textContent = fmt(x, 0); } });
    }
    last = r.kcal;
  };
  $$('.calc-in', s).forEach((i) => { i.oninput = read; });
  $$('#c-sex button', s).forEach((b) => b.onclick = () => { v.sex = b.dataset.v; $$('#c-sex button', s).forEach((x) => x.classList.toggle('on', x === b)); read(); });
  $$('#c-act .li', s).forEach((r) => r.onclick = () => { v.act = +r.dataset.v; $$('#c-act .check', s).forEach((c) => c.classList.toggle('on', c.parentElement === r)); read(); });
  $$('#c-goal .goal', s).forEach((b) => b.onclick = () => { v.goal = b.dataset.v; $$('#c-goal .goal', s).forEach((x) => x.classList.toggle('on', x === b)); read(); });
  $('#c-ok', s).onclick = () => {
    const r = calcNeeds(v); if (!r) return;
    pr.height = v.h; pr.age = v.a; pr.activity = v.act;
    if (changeGoal(v.goal)) refreshQuests();
    state.settings.sex = v.sex;
    if (v.w && v.w !== currentBW()) setBW(v.w);
    setGoals({ kcal: r.kcal, p: r.p, c: r.c, f: r.f, calc: true });
    save(); s.close();
    toast(`Tagesziel: ${fmt(r.kcal, 0)} kcal`);
    after && after();
  };
  read();
}
