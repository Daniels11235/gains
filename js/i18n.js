// Sprache der App. Deutsch steht im Code, andere Sprachen übersetzen den fertigen Text, bevor er sichtbar wird.
// Dadurch bleibt der Code lesbar, und auch gespeicherte Texte wie „Lockerer Lauf“ erscheinen in der gewählten Sprache.
let cur = 'de', DICT = null, INNER = new Map(), PAT = [], EXN = {}, cache = new Map(), seen = new WeakMap();
export const missing = new Set(); // für den Test: was noch deutsch aussieht
export const LANGS = [['auto', 'Automatisch'], ['de', 'Deutsch'], ['en', 'English']];
export const lang = () => cur;
export const LOC = () => (cur === 'en' ? 'en-GB' : 'de-DE');
export const SEP = () => (cur === 'en' ? '.' : ','); // Dezimalzeichen
export const pick = (pref) => (pref === 'de' || pref === 'en' ? pref : /^de\b/i.test((typeof navigator !== 'undefined' && navigator.language) || 'de') ? 'de' : 'en');

const norm = (s) => s.replace(/\s+/g, ' ').trim(), esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GER = /[äöüßÄÖÜ]|\b(und|oder|der|die|das|den|dem|ein|eine|einen|ist|sind|mit|für|auf|nicht|noch|kein|keine|dein|deine|dir|dich|du|zum|zur|heute|woche|tage?|übung|lauf|läufe|satz|sätze|kraft|schlaf|puls|gewicht|ziel|essen|laufen|geschafft)\b/i;
// Wörter, die nur im deutschen Wortschatz der App vorkommen. Damit findet der Test auch „Guthaben“ ohne Umlaut.
let ONLY = new Set(); const words = (l) => l.join(' ').toLowerCase().match(/\p{L}{4,}/gu) || [];
export const looksGerman = (s) => GER.test(s);
export const german = (s) => looksGerman(s) || (s.toLowerCase().match(/\p{L}{4,}/gu) || []).some((w) => ONLY.has(w));

export function setDict({ EN, BITS = {}, EX = {} }) {
  DICT = new Map([...Object.entries(BITS), ...Object.entries(EN)].filter(([k]) => !/\{\d+\}/.test(k))); EXN = EX; cache = new Map(); INNER = new Map(Object.entries(BITS)); { const E = new Set(words([...Object.values(EN), ...Object.values(BITS), ...Object.values(EX)])); ONLY = new Set(words([...Object.keys(EN), ...Object.keys(BITS), ...Object.keys(EX)]).filter((w) => !E.has(w))); }
  // Steht am Rand ein Symbol statt Text, bleibt nur der Rest übrig: „{0} Nochmal machen“
  for (const [k, v] of Object.entries(EN)) { const a = k.match(/^\{0\} ([^{]+)$/), b = v.match(/^\{0\} ([^{]+)$/); if (a && b && !DICT.has(a[1])) DICT.set(a[1], b[1]); const c = k.match(/^([^{]+) \{0\}$/), d = v.match(/^([^{]+) \{0\}$/); if (c && d && !DICT.has(c[1])) DICT.set(c[1], d[1]); }
  // Halbsätze wie „, langer Lauf {0}“ kommen in Aufzählungen auch ohne ihr Komma an
  EN = { ...EN }; for (const [k, v] of Object.entries(EN)) { const a = k.match(/^[,.] (.+)$/), b = v.match(/^[,.] (.+)$/); if (a && b && !(a[1] in EN)) { EN[a[1]] = b[1]; if (!/\{\d/.test(a[1])) DICT.set(a[1], b[1]); } }
  PAT = Object.entries(EN).filter(([k]) => /\{\d+\}/.test(k)).map(([k, v]) => {
    const parts = k.split(/\{\d+\}/), lit = parts.join('').replace(/[^\p{L}]/gu, '').length, key = parts.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '');
    return { re: new RegExp('^' + parts.map((p) => esc(p)).join('([\\s\\S]*?)') + '$'), v, lit, key };
  }).filter((p) => p.lit >= 2).sort((a, b) => b.lit - a.lit);
}
const has = (s) => /\p{L}{2}/u.test(s);
// Zahlen, Einheiten, römische Ränge und Satzzeichen am Rand ablösen: „, je Bein“, „Platin II“, „Tief 1 h 13“
const EDGE = /^(?:[\d.,:;%+−–×/()„“"·Ø✓-]+|h|kg|km|min|g|ms|kcal|m|s|I{1,3}|IV|V)$/;
function edges(t) {
  const m = t.match(/^([,.:;(„–-]+ ?)(.+)$/s); if (m && has(m[2])) return [m[1], m[2], '']; const n = t.match(/^(.+?)([,:;)“.!?…]+| …)$/s); if (n && has(n[1])) return ['', n[1], n[2]];
  const W = t.split(' '); let a = 0, b = W.length; while (a < b && EDGE.test(W[a])) a++; while (b > a && EDGE.test(W[b - 1])) b--;
  return (a || b < W.length) && b > a ? [W.slice(0, a).join(' ') + (a ? ' ' : ''), W.slice(a, b).join(' '), (b < W.length ? ' ' : '') + W.slice(b).join(' ')] : null;
}
// Aufzählung: immer die längste bekannte Folge nehmen, denn „Fett runter, Muskeln rauf“ ist ein Name
function list(t, depth) {
  const P = t.split(', '), out = []; for (let i = 0; i < P.length;) { let n = P.length - i; if (n === P.length) n--; for (; n > 1; n--) { const x = norm(P.slice(i, i + n).join(', ')); if (DICT.has(x)) break; } const x = norm(P.slice(i, i + n).join(', ')); out.push(core(x, depth + 1)); i += Math.max(1, n); } return out.join(', ');
}
function core(t, depth) {
  if (!has(t)) return t; if (DICT.has(t)) return DICT.get(t); const c = cache.get(t); if (c !== undefined) return c;
  // „A · B“ sind immer zwei Angaben, und Zahlen am Rand ändern den Text dazwischen nicht
  if (depth < 6 && t.includes(' · ')) return keep(t, t.split(' · ').map((x) => core(x, depth + 1)).join(' · '), depth);
  let best = null, left = Infinity, tried = 0;
  if (depth < 5) for (const p of PAT) {
    if (!t.includes(p.key)) continue; const m = t.match(p.re); if (!m) continue;
    let bad = 0, weak = false; const G = m.slice(1).map((g) => { if (!has(g)) return g; const a = g.match(/^\s*/)[0], b = g.slice(a.length).match(/\s*$/)[0], x = (!p.v.startsWith('{0}') || g !== m[1]) && INNER.has(norm(g)) ? INNER.get(norm(g)) : core(norm(g), depth + 1); if (german(x)) bad++; if (p.lit <= 3 && x === norm(g) && !DICT.has(x)) weak = true; return a + x + b; }); if (weak) continue; // „A und B“ allein ist zu wenig, um eigene Texte anzufassen
    if (bad < left) { best = p.v.replace(/\{(\d+)\}/g, (_, i) => G[+i] ?? ''); left = bad; } if (!bad || ++tried > 14) break;
  }
  // Zusammengesetzte Texte: Aufzählungen, mehrere Sätze
  if ((best === null || left) && depth < 5 && t.includes(', ')) { const x = list(t, depth); if (x !== t && !(best !== null && german(x))) { best = x; left = german(x) ? 1 : 0; } }
  if ((best === null || left) && depth < 5) for (const sep of ['. ', ': ', ' und ', ' – ']) {
    if (!t.includes(sep)) continue; const P = t.split(sep), Q = P.map((x) => (has(x) ? core(norm(x) + (sep === '. ' && x !== P.at(-1) && DICT.has(norm(x) + '.') ? '.' : ''), depth + 1).replace(sep === '. ' && x !== P.at(-1) ? /\.$/ : /$^/, '') : x)), bad = P.filter((x, i) => german(Q[i])).length;
    // „und“ und Gedankenstrich kommen auch in eigenen Texten vor: nur übersetzen, wenn die App jeden Teil kennt
    if ((sep === ' und ' || sep === ' – ') && P.some((x, i) => has(x) && Q[i] === norm(x) && !DICT.has(norm(x)))) continue;
    if (bad < left && Q.some((x, i) => x !== P[i])) { best = Q.join(sep === ' und ' ? ' and ' : sep); left = bad; } if (!left) break;
  }
  if ((best === null || left) && depth < 6) { const e = edges(t); if (e) { const x = core(e[1], depth + 1); if (x !== e[1]) best = e[0] + x + e[2]; } }
  return keep(t, best ?? t, depth);
}
// An der Tiefengrenze ist das Ergebnis unvollständig und darf nicht gemerkt werden
function keep(t, r, depth) { if (depth < 4) { if (cache.size > 6000) cache.clear(); cache.set(t, r); } return r; }
export function tr(s) {
  if (cur === 'de' || !DICT || typeof s !== 'string' || !has(s)) return s;
  if (s.includes('\n')) return s.split('\n').map(tr).join('\n');
  const a = s.match(/^\s*/)[0], b = s.slice(a.length).match(/\s*$/)[0], t = norm(s), r = core(t, 0);
  if (looksGerman(r)) missing.add(t); return a + r + b;
}
// Übungsnamen aus Bausteinen: „Bankdrücken – Schrägbank – Kurzhantel“
export const exName = (n) => n.split(' – ').map((p) => EXN[p] || p).join(' – ');

// ---------- Fenster übersetzen ----------
const ATTR = ['aria-label', 'placeholder', 'title', 'alt'], SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'PRE']);
const CTX = [['.rest, #kp-rest', { Pause: 'Rest' }], ['.add-s, .ses', { Pause: 'Time off' }], ['.gd, .gd-f', { Schnell: 'Fast' }], ['.hc-r', { '1J': '1Y' }], ['.week, .wk-prog', { K: 'S', L: 'R' }]]; // gleiche Wörter, andere Bedeutung
function text(n) {
  const short = /^\s*(K|L|1J)\s*$/.test(n.data); if (seen.get(n) === n.data || (!short && !has(n.data))) return; const p = n.parentElement; if (p && (SKIP.has(p.tagName) || p.closest('[data-raw]'))) return;
  const w = norm(n.data), c = p && CTX.find(([q, m]) => m[w] && p.closest(q)), r = c ? c[1][w] : short ? n.data : tr(n.data); seen.set(n, r); if (r !== n.data) n.data = r;
}
const attrs = (e) => { for (const a of ATTR) { const v = e.getAttribute(a); if (v && has(v)) { const r = tr(v); if (r !== v) e.setAttribute(a, r); } } };
function walk(root) {
  if (root.nodeType === 3) { text(root); return; } if (root.nodeType !== 1) return; attrs(root); if (SKIP.has(root.tagName)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeType === 3) text(n); else attrs(n);
}
let obs = null;
export async function initLang(pref) {
  cur = pick(pref); try { localStorage.setItem('gains-lang', cur); } catch { /* privat */ } document.documentElement.lang = cur;
  if (cur === 'de') return; setDict(await import('./lang/en.js')); if (obs) return;
  document.title = tr(document.title); walk(document.body);
  // Geteilte Bilder werden gezeichnet statt geschrieben, auch dort kommt der Text übersetzt an
  const C = CanvasRenderingContext2D.prototype; for (const f of ['fillText', 'measureText']) { const o = C[f]; C[f] = function (t, ...a) { return o.call(this, tr(String(t)), ...a); }; }
  obs = new MutationObserver((L) => { for (const m of L) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') text(m.target); else attrs(m.target); } });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
}
// Ganze Objekte für Widgets und Dynamic Island. Kennungen, Farben und Datumsschlüssel bleiben unberührt.
const KEEP = new Set(['id', 'accent', 'accentLight', 'bg', 'icon', 'd', 'day', 'lang']);
export const trDeep = (o, k = '') => (typeof o === 'string' ? (KEEP.has(k) ? o : tr(o)) : Array.isArray(o) ? o.map((x) => trDeep(x, k)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([a, b]) => [a, trDeep(b, a)])) : o);
export const useLang = (l) => { cur = l; }; // nur für Tests ohne Browser
