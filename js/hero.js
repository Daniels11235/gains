// Große Kurve im Kopf einer Seite: ein Wert, seine Veränderung und der Verlauf.
// Wer mit dem Finger darüberfährt, liest den Wert an diesem Tag ab. Der Zeitraum wird je Kurve gemerkt.
import { $, $$, html, raw, fmtDate } from './util.js';
import { info, IC } from './ui.js';
import { slice } from './trend.js';

export const RANGES = [['1W', 7, 'in 7 Tagen'], ['1M', 30, 'in 30 Tagen'], ['3M', 91, 'in 3 Monaten'], ['1J', 365, 'in einem Jahr'], ['Max', 1e5, 'seit Beginn']];
const key = (id) => 'gains-range-' + id, seen = new Set();
const get = (id, d) => { try { return localStorage.getItem(key(id)) || d; } catch { return d; } };

// Mit bars: true werden Tageswerte zu Balken ab null, denn Schlaf und Schritte sind Mengen je Tag und kein Kurs. goal zeichnet das Ziel ein.
// o: { id, label, pts, num(y) => html, delta(first, last) => { t, up } | null, low: kleiner ist besser, start, empty, note }
export function mountHero(box, o) {
  let r = RANGES.find((x) => x[0] === get(o.id, o.start || '3M')) || RANGES[2];
  const last = o.pts.at(-1), lab = html`<div class="hc-l">${o.label}${o.info ? raw(`<button class="hc-q" aria-label="Was bedeutet das?">${IC.info}</button>`) : ''}</div>`;
  const q = () => { const b = $('.hc-q', box); if (b) b.onclick = () => info(o.label, o.info); };
  if (o.pts.length < 2) { box.innerHTML = String(html`<div class="hc">${lab}<div class="hc-n">${last ? o.num(last.y) : o.zero || '–'}</div><p class="hc-e">${o.empty}</p></div>`); q(); return; }
  box.innerHTML = String(html`<div class="hc">${lab}<div class="hc-n"></div><div class="hc-d"></div><div class="hc-c" role="img"></div>
    <div class="hc-r" role="group" aria-label="Zeitraum">${RANGES.map(([k]) => html`<button data-r="${k}">${k}</button>`)}</div></div>`);
  q();
  const N = $('.hc-n', box), D = $('.hc-d', box), C = $('.hc-c', box), H = 190;
  let P = [], A = [], X, Y, W = 0; // A: alle Werte im Zeitraum, auch wenn P zusammenfasst
  const show = (i) => {
    if (i == null) {
      N.innerHTML = String(html`${o.num(last.y)}`); const d = o.delta(P[0].y, P.at(-1).y, A);
      D.innerHTML = d ? String(html`<b class="${d.up ? 'up' : ''}">${d.up == null ? '' : d.up ? '▲ ' : '▼ '}${d.t}</b> ${o.span ? o.span(r) : r[2]}`) : '';
    } else { N.innerHTML = String(html`${o.num(P[i].y)}`); D.textContent = P[i].w ? `Woche ab ${fmtDate(P[i].x, false)}, im Schnitt` : fmtDate(P[i].x); }
    if (o.bars) { $$('.br', C).forEach((b, j) => b.classList.toggle('on', j === (i ?? P.length - 1))); return; }
    const cu = $('.cu', C), dt = $('.dt', C), hl = $('.hl', C), k = i ?? P.length - 1;
    for (const c of [dt, hl]) { c.setAttribute('cx', X(P[k].x)); c.setAttribute('cy', Y(P[k].y)); }
    cu.setAttribute('x1', X(P[k].x)); cu.setAttribute('x2', X(P[k].x)); cu.style.visibility = i == null ? 'hidden' : 'visible';
  };
  const draw = (anim) => {
    if (o.bars) { bars(); return; }
    P = A = slice(o.pts, r[1]); const st = Math.ceil(P.length / 240); if (st > 1) P = P.filter((_, i) => i % st === 0 || i === P.length - 1);
    W = C.clientWidth || Math.min(640, innerWidth);
    const xs = [P[0].x, P.at(-1).x], ys = P.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys), sp = hi - lo || Math.abs(hi) * 0.1 || 1;
    X = (x) => ((x - xs[0]) / (xs[1] - xs[0] || 1)) * (W - 22); Y = (y) => { const f = (y - lo) / sp; return hi === lo ? H / 2 : 16 + (o.low ? f : 1 - f) * (H - 34); };
    const d = P.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
    C.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><line class="bs" x1="0" x2="${W}" y1="${Y(P[0].y)}" y2="${Y(P[0].y)}"/><path class="ln" pathLength="1" d="${d}"/><line class="cu" y1="0" y2="${H}"/><circle class="hl" r="10"/><circle class="dt" r="4.5"/></svg>`;
    C.setAttribute('aria-label', `${o.label}, Verlauf ${r[2]}`);
    C.classList.toggle('draw', !!anim); if (anim) setTimeout(() => C.classList.remove('draw'), 800);
    $$('.hc-r button', box).forEach((b) => b.classList.toggle('on', b.dataset.r === r[0])); show(null);
  };
  const bars = () => {
    const from = Date.now() - r[1] * 864e5, raw0 = o.pts.filter((p) => p.x >= from), wk = raw0.length > 45; let L = A = raw0.length ? raw0 : [last];
    if (wk) { const G = new Map(); for (const p of L) { const k = Math.floor((p.x - 3 * 864e5) / (7 * 864e5)); G.set(k, [...(G.get(k) || []), p]); } L = [...G.values()].map((g) => ({ x: g[0].x, y: g.reduce((a, p) => a + p.y, 0) / g.length, w: true })); }
    P = L.slice(-110); W = (C.clientWidth || Math.min(640, innerWidth)) - 40; const hi = Math.max(o.goal || 0, ...P.map((p) => p.y)) * 1.06 || 1, st = W / P.length, w = Math.max(1.5, Math.min(26, st - Math.max(2, st * 0.28))), y = (v) => H - 6 - (v / hi) * (H - 16);
    X = (x) => { const i = P.findIndex((p) => p.x === x); return 20 + st * i + st / 2; }; Y = y;
    C.innerHTML = `<svg viewBox="0 0 ${W + 40} ${H}">${P.map((p, i) => { const t = y(p.y), rr = Math.min(w / 2, 5); return `<path class="br${o.goal && p.y < o.goal * 0.9 ? ' lo' : ''}" d="M${(20 + st * i + (st - w) / 2).toFixed(1)},${H - 6}v${(-(H - 6 - t) + rr).toFixed(1)}q0,${-rr} ${rr},${-rr}h${(w - 2 * rr).toFixed(1)}q${rr},0 ${rr},${rr}V${H - 6}z"/>`; }).join('')}${o.goal ? `<line class="bs" x1="20" x2="${W + 20}" y1="${y(o.goal)}" y2="${y(o.goal)}"/>` : ''}</svg>`;
    C.setAttribute('aria-label', `${o.label}, Verlauf ${r[2]}`); $$('.hc-r button', box).forEach((b) => b.classList.toggle('on', b.dataset.r === r[0])); show(null);
  };
  const at = (e) => { const x = e.clientX - C.getBoundingClientRect().left; let b = 0; for (let i = 1; i < P.length; i++) if (Math.abs(X(P[i].x) - x) < Math.abs(X(P[b].x) - x)) b = i; show(b); };
  let down = false;
  C.onpointerdown = (e) => { down = true; at(e); }; C.onpointermove = (e) => { if (down || e.pointerType === 'mouse') at(e); };
  C.onpointerup = C.onpointercancel = C.onpointerleave = () => { down = false; show(null); };
  $$('.hc-r button', box).forEach((b) => b.onclick = () => { r = RANGES.find((x) => x[0] === b.dataset.r); try { localStorage.setItem(key(o.id), r[0]); } catch { /* privat */ } draw(true); });
  draw(!seen.has(o.id)); seen.add(o.id); // nur beim ersten Öffnen zeichnen lassen, danach sofort da
}
export const heroSlot = (id) => raw(`<div id="${id}"></div>`);
