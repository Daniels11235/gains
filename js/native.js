// Brücke zur iOS-App (Ordner ios/). Im Browser und als Web-App passiert hier nichts.
// Web → iOS: Stand für Widgets, laufendes Training für Dynamic Island und Sperrbildschirm, Teilen, Vibration.
// iOS → Web: Sätze, die von außen abgehakt wurden, geöffnete Dateien, Schnellaktionen.
import { state, save } from './store.js';
import { debounce } from './util.js';

const port = () => (typeof window !== 'undefined' && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.zenit) || null;
export const isNative = () => !!port();
export const call = (type, data = {}) => { const p = port(); return p ? Promise.resolve(p.postMessage({ type, ...data })).catch(() => null) : Promise.resolve(null); };
export const haptic = (kind = 'light') => { if (isNative()) call('haptic', { kind }); };

const b64 = async (blob) => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
// Teilen-Menü von iOS. Ergebnis: 'shared', 'abort' oder null, wenn es die Hülle nicht gibt
export const shareNative = async (file) => (isNative() ? call('share', { name: file.name, data: await b64(file) }) : null);

// KI von Apple direkt auf dem iPhone. aiState(): 'ready' | 'off' | 'loading' | 'no'
const asks = new Map(); let askId = 0;
export const aiState = async () => (isNative() ? (await call('aiState')) || 'no' : 'no');
export const askAI = (system, prompt, on) => new Promise((ok, no) => { const id = ++askId; asks.set(id, { on, ok, no }); call('ai', { id, system, prompt }); });
export const copyNative = async (text) => isNative() && !!(await call('copy', { text }));
let hooks = {};
let last = {};
const push = (type, data) => { const j = JSON.stringify(data); if (last[type] === j) return; last[type] = j; call(type, { data: j }); };
const sync = debounce(() => { if (!isNative()) return; push('live', hooks.live ? hooks.live() : null); push('snap', hooks.snap ? hooks.snap() : null); }, 120);
export const syncNative = sync;

// hooks: live() → laufendes Training · snap() → Stand für Widgets · sets(list) → von außen abgehakte Sätze
//        rest(r) → geänderte Pause · file(File) → geöffnete Datei · open(ziel) → Schnellaktion
export async function initNative(h) {
  hooks = h; if (!isNative()) return;
  window.ZENIT_NATIVE = {
    resume(p) { try { if (p.sets && p.sets.length) hooks.sets(p.sets); if ('rest' in p) hooks.rest(p.rest); if (p.guide && hooks.guide) hooks.guide(p.guide); if (p.sets && p.sets.length || 'rest' in p) save(true); } finally { last.live = null; sync(); } return true; },
    file(name, data) { hooks.file(new File([unb64(data)], name)); return true; },
    open(to) { hooks.open(to); return true; },
    ai(id, text, done, err) { const a = asks.get(id); if (!a) return false; if (err) a.no(new Error(err)); else { a.on(text); if (done) a.ok(text); } if (done || err) asks.delete(id); return true; },
    health(d) { return hooks.health ? hooks.health(d) : null; },
  };
  document.documentElement.classList.add('native');
  const r = await call('ready'); if (r) window.ZENIT_NATIVE.resume(r);
  sync(); setInterval(sync, 60000);
}
export const nativeOn = () => isNative() && !!state;
