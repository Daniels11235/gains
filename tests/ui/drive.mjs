// Steuert die App in einem eigenen Chrome ohne Fenster, mit echten Klicks auf sichtbare Stellen.
// Kein zusätzliches Paket nötig: Node spricht direkt mit Chrome (DevTools-Protokoll).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open({ width = 390, height = 844, dark = true, calm = true, inject = '', lang = 'de-DE' } = {}) {
  if (!CHROME) throw new Error('Chrome nicht gefunden. Pfad mit CHROME=… angeben.');
  const srv = createServer(async (q, r) => { try { const p = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.[/\\])+/, ''), f = join(ROOT, p.endsWith('/') ? p + 'index.html' : p); const b = await readFile(f); r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port, dir = await mkdtemp(join(tmpdir(), 'zenit-ui-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}/p`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  // Chrome sucht sich selbst einen freien Anschluss und schreibt ihn in diese Datei. Feste oder gewürfelte Nummern treffen sich irgendwann.
  let t; for (let i = 0; i < 100 && !t; i++) { await sleep(200); const dbg = await readFile(`${dir}/p/DevToolsActivePort`, 'utf8').then((x) => x.split('\n')[0]).catch(() => null); if (dbg) t = await fetch(`http://127.0.0.1:${dbg}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
  if (!t) { proc.kill(); srv.close(); throw new Error('Chrome startet nicht'); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map(), errs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); w && w(d); } else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push('console: ' + d.params.args.map((a) => a.value || a.description).join(' ')); };
  const send = (method, params = {}) => new Promise((r, j) => { const late = setTimeout(() => j(new Error(`${method}: Chrome antwortet nicht`)), 30000); wait.set(++id, (d) => { clearTimeout(late); if (d.error) j(new Error(`${method}: ${d.error.message}`)); else r(d.result); }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('Network.enable');
  const view = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await view(width, height); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }] });
  // Teilen-Menü, Kalender und Lebensmittel-Suche werden nachgestellt, damit nichts nach außen geht
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__shared=[];navigator.canShare=()=>true;navigator.share=async(d)=>{for(const f of d.files||[])__shared.push({name:f.name,size:f.size,text:f.type.startsWith('image')?'':await f.text()})};
    const rf=window.fetch;window.fetch=async(u,o)=>{const s=String(u&&u.url||u);if(/openfoodfacts/.test(s)){const p={code:'4001',product_name:'Skyr Natur',product_name_de:'Skyr Natur',brands:'Testhof',nutriments:{'energy-kcal_100g':63,proteins_100g:11,carbohydrates_100g:4,fat_100g:0.2},serving_quantity:150};return new Response(JSON.stringify({hits:[p],products:[p],product:p,status:1,count:1}),{headers:{'content-type':'application/json'}})}if(/^https?:/.test(s)&&!s.startsWith(location.origin)){(window.__net=window.__net||[]).push(s);return new Response('{}')}return rf(u,o)}` });
  await send('Emulation.setUserAgentOverride', { userAgent: await send('Runtime.evaluate', { expression: 'navigator.userAgent' }).then((x) => x.result.value), acceptLanguage: lang });
  if (inject) await send('Page.addScriptToEvaluateOnNewDocument', { source: inject });
  const ev = async (fn, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${typeof fn === 'string' ? `async()=>{${fn}}` : fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async (fn, ms = 5000, ...a) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await ev(fn, ...a).catch(() => null); if (v) return v; await sleep(40); } throw new Error('Nicht eingetreten: ' + String(fn).slice(0, 140) + ' ' + JSON.stringify(a)); };
  // Element suchen: CSS-Auswahl oder sichtbarer Text ("=Text" genau, sonst enthält)
  const FIND = `(q,n)=>{const top=[...document.querySelectorAll('.onb,.celeb,.sheet-wrap,.rest-pop,#lock')].filter(e=>e.isConnected&&!e.classList.contains('out')).at(-1),vis=(e)=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>1&&r.height>1&&s.visibility!=='hidden'&&s.display!=='none'};
    const roots=[top,document].filter(Boolean);for(const root of roots){let L;if(/^[.#\\[]|^[a-z]+[.#\\[ ]/.test(q))L=[...root.querySelectorAll(q)];else{const x=q.replace(/^=/,''),ex=q[0]==='=';L=[...root.querySelectorAll('button,a,label,[role=button],[role=checkbox],.li,.name,.rw,.goal,.chip,h1,h2,h3,b,span')].filter(e=>{const t=(e.innerText||e.getAttribute('aria-label')||'').trim();return ex?t===x:t.includes(x)});L=L.filter(e=>!L.some(o=>o!==e&&e.contains(o)))}
      L=L.filter(vis);if(L.length>(n||0))return L[n||0]}return null}`;
  const tap = async (q, n = 0) => {
    let last = '';
    for (let i = 0; i < 90; i++) {
      if (!q.includes('celeb')) await ev(`const c=[...document.querySelectorAll('.celeb')].filter(x=>!x.classList.contains('out'));if(c.length){const b=[...c.at(-1).querySelectorAll('button')].at(-1);b&&b.click()}`);
      const p = await ev(`const e=(${FIND})(${JSON.stringify(q)},${n});if(!e)return {no:'nicht da'};let r=e.getBoundingClientRect();if(r.top<70||r.bottom>innerHeight-90){e.scrollIntoView({block:'center'});r=e.getBoundingClientRect()}const x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);if(!h||!(e.contains(h)||h.contains(e)||h.closest('label')?.contains(e)))return {no:'verdeckt von '+(h?h.className||h.tagName:'nichts')};if(e.disabled)return {no:'gesperrt'};return {x,y}`);
      if (p.x != null) { const base = { x: p.x, y: p.y, button: 'left', clickCount: 1 }; await send('Input.dispatchMouseEvent', { ...base, type: 'mousePressed' }); await send('Input.dispatchMouseEvent', { ...base, type: 'mouseReleased' }); await sleep(30); return; }
      last = p.no; await sleep(60);
    }
    throw new Error(`Kann „${q}“ nicht antippen: ${last}`);
  };
  const type = async (q, v) => { await tap(q); await ev(`const e=document.activeElement;if(e&&e.select)e.select()`); await send('Input.insertText', { text: String(v) }); await ev(`document.activeElement.dispatchEvent(new Event('change',{bubbles:true}))`); };
  const set = (q, v) => ev(`const e=(${FIND})(${JSON.stringify(q)},0)||document.querySelector(${JSON.stringify(q)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))`);
  const files = async (q, list) => { const paths = []; await mkdir(dir + '/f', { recursive: true }); for (const [n, d] of list) { const p = join(dir, 'f', n); await writeFile(p, d); paths.push(p); } const { root } = await send('DOM.getDocument'); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: q }); if (!nodeId) throw new Error('Kein Dateifeld ' + q); await send('DOM.setFileInputFiles', { files: paths, nodeId }); };
  const see = (t, ms) => until(`return document.body.innerText.replace(/\\u00a0/g,' ').includes(${JSON.stringify(t)})`, ms).catch(() => { throw new Error(`Text nicht zu sehen: „${t}“`); });
  const gone = (q, ms = 3000) => until(`return !document.querySelector(${JSON.stringify(q)})`, ms);
  const at = (h, ms) => until(`return location.hash===${JSON.stringify('#' + h)}`, ms);
  const goto = async (h) => { await ev(`if(location.hash!==${JSON.stringify('#' + h)})location.hash=${JSON.stringify('#' + h)}`); await sleep(90); };
  const state = (f) => ev(`const {state}=await import('/js/store.js');return (${f})(state)`);
  const load = async (h = '') => { await send('Page.navigate', { url: `http://localhost:${port}/${h}` }); await until(`return document.readyState==='complete'&&!!window.ZENIT&&!!document.querySelector('#view').children.length`, 12000); await sleep(150); };
  const reload = async () => { await ev(`const {save}=await import('/js/store.js');await save(true)`); await send('Page.reload'); await sleep(250); await until(`return document.readyState==='complete'&&!!window.ZENIT&&!!document.querySelector('#view').children.length`, 9000); };
  const shot = async (p) => { const r = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(p, Buffer.from(r.data, 'base64')); };
  const drag = async (q, from, to) => { const r = await ev(`const e=document.querySelector(${JSON.stringify(q)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height}`), y = r.t + r.h / 2, x = (f) => r.l + r.w * f; await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x(from), y, button: 'left', clickCount: 1 }); for (let i = 1; i <= 6; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x(from + ((to - from) * i) / 6), y, button: 'left', buttons: 1 }); return async () => { await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x(to), y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); }; };
  const close = async () => { try { await Promise.race([send('Browser.close'), sleep(1500)]); } catch { /* schon zu */ } proc.kill(); srv.close(); srv.closeAllConnections?.(); await sleep(200); await rm(dir, { recursive: true, force: true }).catch(() => {}); };
  return { send, ev, until, tap, type, set, files, see, gone, at, goto, state, load, reload, shot, drag, view, close, errs, port, stopServer: () => { srv.close(); srv.closeAllConnections?.(); } };
}
