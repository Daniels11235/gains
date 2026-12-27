// Plan aus Text übernehmen: einfügen, Erkanntes prüfen, einzelne Übungen tauschen, speichern
import { tr } from './i18n.js';
import { state, save } from './store.js';
import { getEx } from './data.js';
import { thumb, pickExercises } from './exlib.js';
import { parsePlan, planText } from './plantext.js';
import { copyNative } from './native.js';
import { $, $$, html, raw, sheet, toast, uid } from './util.js';

const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const EXAMPLE = 'Push:\n3x8-12 Bankdrücken\n3x Seitheben Kabel\n2x Trizeps Pushdown\n\nPull:\n3x10 Latzug breit\n3x Rudern eng';

export function savePlans(plans) {
  const names = new Set(state.plans.map((p) => p.name)), made = [];
  for (const p of plans) {
    const items = p.items.filter((it) => it.exId); if (!items.length) continue;
    let name = p.name || tr('Mein Plan'); for (let n = 2; names.has(name); n++) name = `${p.name} (${n})`; names.add(name);
    const plan = { id: uid('p'), name, items: items.map((it) => ({ id: uid('i'), exId: it.exId, sets: it.sets, ...(it.note ? { note: it.note } : {}), ...(it.w ? { tmpl: Array.from({ length: it.sets }, () => ({ r: it.r ? it.r[0] : 8, w: it.w })) } : {}) })) };
    for (const it of items) if (it.r && !state.exSettings[it.exId]) state.exSettings[it.exId] = it.r[0] === it.r[1] ? { rmin: it.r[0], rmax: it.r[0] + 2 } : { rmin: it.r[0], rmax: it.r[1] };
    state.plans.push(plan); made.push(plan);
  }
  save(); return made;
}

export function textPlanSheet(go, text = '') {
  const s = sheet(html`<div class="top"><button class="iconbtn" data-close aria-label="Schließen">${raw(X)}</button><div class="title-s">Plan aus Text</div><div style="width:44px"></div></div><div id="tx"></div>
    <div class="sheet-foot"><button class="btn primary block" id="tx-ok">Übungen erkennen</button></div>`, { full: true });
  const box = $('#tx', s), ok = $('#tx-ok', s); let res = null;
  const input = () => {
    res = null; ok.textContent = 'Übungen erkennen'; ok.disabled = false;
    box.innerHTML = String(html`<h1 class="onb-h">Füg deinen Plan ein</h1><p class="muted" style="line-height:1.5;margin-bottom:14px">Aus deinen Notizen, einer Nachricht oder von einer KI. Eine Übung pro Zeile, die App erkennt den Rest. Alles bleibt auf deinem Gerät.</p>
      <textarea class="inp" id="tx-in" rows="13" placeholder="${EXAMPLE}" aria-label="Dein Plan als Text">${text}</textarea>`);
    $('#tx-in', box).oninput = (e) => { text = e.target.value; };
  };
  const count = () => res.plans.reduce((a, p) => a + p.items.filter((i) => i.exId).length, 0);
  const review = () => {
    const open = res.plans.reduce((a, p) => a + p.items.filter((i) => !i.exId).length, 0), n = res.plans.filter((p) => p.items.some((i) => i.exId)).length;
    ok.textContent = n > 1 ? `${n} Pläne übernehmen` : 'Plan übernehmen'; ok.disabled = !n;
    box.innerHTML = String(html`<h1 class="onb-h">${count()} Übungen erkannt</h1><p class="muted" style="line-height:1.5">${open ? `${open === 1 ? 'Eine Zeile braucht' : `${open} Zeilen brauchen`} noch deine Hilfe. ` : ''}Stimmt etwas nicht? Tipp auf die Übung und wähl eine andere.</p>
      ${res.plans.map((p, a) => html`<input class="inp tx-name" data-p="${a}" value="${p.name}" maxlength="40" aria-label="Name des Plans">
        ${p.items.map((it, b) => { const e = it.exId ? getEx(it.exId) : null; return html`<div class="tx-row ${e ? '' : 'miss'}"><button class="tx-ex" data-a="${a}" data-b="${b}">${e ? raw(thumb(e)) : html`<span class="tx-q">?</span>`}<span class="meta"><span class="name">${e ? e.n : 'Übung wählen'}</span><span class="sub">${it.raw}</span></span></button>
          <span class="tx-sets">${it.sets}${it.r ? ` × ${it.r[0]}${it.r[1] > it.r[0] ? '–' + it.r[1] : ''}` : it.sets === 1 ? ' Satz' : ' Sätze'}</span><button class="iconbtn" data-del="${a}.${b}" aria-label="Zeile weglassen">${raw(X)}</button></div>`; })}`)}
      ${res.skipped.length ? html`<p class="dim small" style="margin:18px 2px 0;line-height:1.5">Nicht übernommen: ${res.skipped.slice(0, 6).join(' · ')}${res.skipped.length > 6 ? ' …' : ''}</p>` : ''}
      <button class="btn block mt" id="tx-back">Text ändern</button>`);
    $$('.tx-name', box).forEach((i) => i.oninput = () => { res.plans[+i.dataset.p].name = i.value.trim(); });
    $$('.tx-ex', box).forEach((b) => b.onclick = () => { const it = res.plans[+b.dataset.a].items[+b.dataset.b]; pickExercises(([id]) => { it.exId = id; it.sure = true; const y = s.querySelector('.sheet').scrollTop; review(); s.querySelector('.sheet').scrollTop = y; }, { multi: false, title: it.name || 'Übung wählen' }); });
    $$('[data-del]', box).forEach((b) => b.onclick = () => { const [a, c] = b.dataset.del.split('.').map(Number); res.plans[a].items.splice(c, 1); res.plans = res.plans.filter((p) => p.items.length); if (res.plans.length) review(); else input(); });
    $('#tx-back', box).onclick = input;
  };
  ok.onclick = () => {
    if (!res) { const r = parsePlan(text); if (!r.plans.length) { toast('Keine Übungen gefunden. Schreib eine Übung pro Zeile, zum Beispiel „3x Beinpresse“.', 4000); return; } res = r; review(); s.querySelector('.sheet').scrollTop = 0; return; }
    const made = savePlans(res.plans); s.close(); toast(made.length > 1 ? `${made.length} Pläne übernommen` : `„${made[0].name}“ ist jetzt in deinen Plänen`); go(made.length > 1 ? '/train' : '/plan/' + made[0].id, true);
  };
  input(); if (text.trim()) ok.click();
}

// Pläne als Text weitergeben, zum Beispiel an Freunde oder eine KI
export async function copyText(t, done = 'Kopiert') { try { if (!(await copyNative(t))) await navigator.clipboard.writeText(t); toast(done); return true; } catch { toast('Kopieren hat nicht geklappt'); return false; } }
export const copyPlans = (plans) => copyText(planText(plans), plans.length > 1 ? 'Pläne kopiert' : 'Plan kopiert');
