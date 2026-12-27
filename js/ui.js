// Bausteine, die jede Hauptseite nutzt: Seitenkopf und Zeilen
import { state } from './store.js';
import { html, raw, sheet } from './util.js';
import { IC } from './icons.js';

export { IC, spark } from './icons.js';
export const avatar = (big = false) => { const n = (state.settings.name || '').trim(); return html`<span class="ava ${big ? 'big' : ''}">${n ? n[0].toUpperCase() : raw(IC.user)}</span>`; };
export const pg = (title) => html`<div class="pg"><b>${title}</b><button data-back="/more" aria-label="Profil" style="border:0;background:none;padding:4px 0 4px 8px">${avatar()}</button></div>`;
// i: Symbol oder kurzer Text · t/s: Titel, Untertitel · v/vs: Wert rechts mit Zusatz · a: fertige Attribute · btn: { t, a } · lv: ok, warn, bad
export const rw = ({ i = '', t, s, v, vs, up, lv = '', on = false, a = '', btn, sp = '', cls = '' }) => html`<div class="rw ${cls} ${a || btn ? '' : 'still'}" ${raw(a ? 'role="button" ' + a : '')}>
  ${i !== '' ? html`<span class="rw-i ${on ? 'on' : ''} ${lv}">${typeof i === 'string' && i.startsWith('<') ? raw(i) : i}</span>` : ''}<span class="rw-m"><b>${t}</b>${s ? html`<small>${s}</small>` : ''}</span>${raw(sp)}
  ${v != null && v !== '' ? html`<span class="rw-v"><b>${v}</b>${vs ? html`<small class="${up ? 'up' : ''}">${vs}</small>` : ''}</span>` : ''}${btn ? html`<button class="btn small ${btn.p ? 'primary' : ''}" ${raw(btn.a)}>${btn.t}</button>` : ''}</div>`;
export const info = (title, text) => sheet(html`<div class="pad"><h3>${title}</h3>${text.map((t) => html`<p class="muted" style="line-height:1.5;margin-top:10px">${t}</p>`)}<button class="btn block mt" data-close>Alles klar</button></div>`);
