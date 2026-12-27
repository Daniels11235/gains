// Geführte Intervalle: Einlaufen, schnell, locker, Auslaufen. Mit Ansage, auch wenn das Handy in der Tasche steckt.
// Gespeichert sind nur Startzeit und Abschnitte. Der Stand ergibt sich immer aus der Uhr, deshalb übersteht er jeden Neustart.
import { LOC, SEP, lang, tr } from './i18n.js';
import { state, save } from './store.js';
import { hrFor } from './run.js';
import { guideSteps } from './runplan.js';
import { call, isNative, haptic } from './native.js';
import { IC } from './ui.js';
import { $, $$, html, raw, uid, beep, unlockAudio, confirmSheet, toast } from './util.js';

const mmss = (s) => { const x = Math.max(0, Math.ceil(s)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; }, min = (s) => (s % 60 ? `${String(s / 60).replace('.', SEP())}` : `${s / 60}`);
const dur = (s) => (s < 60 ? `${s} Sekunden` : s === 60 ? 'eine Minute' : s === 90 ? 'neunzig Sekunden' : `${min(s)} Minuten`);
export const TIMER = { warm: 10, hard: 4, easy: 3, reps: 4, cool: 10 };

// { warm, hard, easy, reps, cool } in Minuten → Abschnitte mit Text und Ansage
export function buildSteps(c, words = {}) {
  const T = (w) => (lang() === 'en' && w === 'Schnell' ? 'Fast' : tr(w)), S = [], H = T(words.hard || 'Schnell'), E = T(words.easy || 'Locker'), // beim Essen heißt „Schnell“ Quick
     hr = (k) => { const h = hrFor(k); return h ? `Puls ${h[0]} bis ${h[1]}` : ''; };
  if (c.warm) S.push({ n: 'Einlaufen', s: c.warm * 60, k: 'easy', hr: hr('easy'), say: `Los geht's. ${dur(c.warm * 60)} locker einlaufen.` });
  for (let i = 1; i <= c.reps; i++) {
    const last = i === c.reps; S.push({ n: H, s: c.hard * 60, k: 'hard', r: i, of: c.reps, hr: hr(words.zone || 'interval'), say: `${H}, ${dur(c.hard * 60)}.${c.reps > 1 ? (last ? ' Letzte Runde.' : ` Runde ${i} von ${c.reps}.`) : ''}` });
    if (!last && c.easy) S.push({ n: E, s: c.easy * 60, k: 'easy', r: i, of: c.reps, hr: '', say: `${E}, ${dur(c.easy * 60)}.` });
  }
  if (c.cool) S.push({ n: 'Auslaufen', s: c.cool * 60, k: 'easy', hr: '', say: `Geschafft. ${dur(c.cool * 60)} locker auslaufen.` });
  return S.map((s) => ({ ...s, n: tr(s.n), say: tr(s.say), hr: tr(s.hr) }));
}
export const totalOf = (steps) => steps.reduce((a, s) => a + s.s, 0);

// Wo stehe ich gerade?
export function guideAt(g, now = Date.now()) {
  let t = ((g.paused || now) - g.start) / 1000; const total = totalOf(g.steps), elapsed = Math.max(0, t);
  for (let i = 0; i < g.steps.length; i++) { if (t < g.steps[i].s) return { i, step: g.steps[i], next: g.steps[i + 1] || null, left: g.steps[i].s - Math.max(0, t), elapsed, total, done: false }; t -= g.steps[i].s; }
  return { i: g.steps.length - 1, step: g.steps.at(-1), next: null, left: 0, elapsed: total, total, done: true };
}
const push = () => { save(true); call('guide', { data: JSON.stringify(state.run.guide || null) }); };
export function startGuide(name, steps, ses = null) { state.run.guide = { id: uid('g'), name: tr(name), steps, lang: lang(), start: Date.now(), paused: null, ses, accent: null }; push(); }
export function pauseGuide() { const g = state.run.guide; if (!g) return; if (g.paused) { g.start += Date.now() - g.paused; g.paused = null; } else g.paused = Date.now(); push(); }
export function skipGuide() { const g = state.run.guide; if (!g) return; const x = guideAt(g); if (x.done) return; g.start -= x.left * 1000; push(); }
export function stopGuide() { state.run.guide = null; push(); }
// Nach einem Neustart: läuft noch eine Einheit, führt die iOS-App sie weiter. Längst vorbei? Dann weg damit.
export function resumeGuide(now = Date.now()) { const g = state.run.guide; if (!g) return; if (!g.paused && now - g.start > (totalOf(g.steps) + 7200) * 1000) { state.run.guide = null; save(); return; } if (isNative() && !guideAt(g, now).done) push(); }
// Stand aus der iOS-App: dort wurde pausiert, übersprungen oder beendet
export function guideFromOutside(p) { const g = state.run.guide; if (!g || !p || p.id !== g.id) return false; if (p.stop) state.run.guide = null; else if (Math.abs(g.start - p.start) < 50 && (g.paused || null) === (p.paused || null)) return false; else { g.start = p.start; g.paused = p.paused || null; } save(); return true; }

const talk = (t) => { if (isNative()) return; beep(2); try { const u = new SpeechSynthesisUtterance(tr(t)); u.lang = LOC(); speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* ohne Stimme bleibt der Ton */ } };
let tick = null, lock = null;
const awake = async (on) => { try { if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch { /* nicht überall erlaubt */ } };

export function guidePage(el, go, manual) {
  clearInterval(tick); if (!state.run.guide) { awake(false); setup(el, go); return; }
  const g = state.run.guide, all = totalOf(g.steps); let shown = -1;
  el.innerHTML = String(html`<div class="gd" id="gd"><div class="top"><button class="iconbtn" id="gd-min" aria-label="Zurück, Timer läuft weiter">${raw('<svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg>')}</button><div class="title-s">${g.name}</div><button class="btn small" id="gd-end">Beenden</button></div>
    <div class="gd-m"><div class="gd-r" id="gd-r"></div><div class="gd-n" id="gd-n" aria-live="assertive"></div><div class="gd-t" id="gd-t" role="timer"></div><div class="gd-h" id="gd-h"></div></div>
    <div class="gd-s">${g.steps.map((s) => html`<i class="${s.k}" style="flex:${s.s}"><b></b></i>`)}</div><div class="gd-x" id="gd-x"></div>
    <div class="gd-b"><button class="btn block" id="gd-skip">Überspringen</button><button class="btn primary block" id="gd-p"></button></div></div>`);
  const B = $$('.gd-s b', el), root = $('#gd', el);
  const draw = () => {
    if (!root.isConnected) { clearInterval(tick); awake(false); return; } const G = state.run.guide; if (!G) { guidePage(el, go, manual); return; }
    const x = guideAt(G); if (x.done) { finish(); return; }
    if (x.i !== shown) { if (shown >= 0) { talk(x.step.say); haptic('success'); } shown = x.i; $('#gd-n', el).textContent = x.step.n; $('#gd-r', el).textContent = x.step.r ? `Runde ${x.step.r} von ${x.step.of}` : ''; $('#gd-h', el).textContent = x.step.hr || ''; $('#gd-x', el).textContent = x.next ? `Danach ${x.next.n}, ${mmss(x.next.s)}` : 'Letzter Abschnitt'; root.classList.toggle('hard', x.step.k === 'hard'); }
    $('#gd-t', el).textContent = mmss(x.left); $('#gd-p', el).textContent = G.paused ? 'Weiter' : 'Pause'; root.classList.toggle('paused', !!G.paused);
    B.forEach((b, i) => { b.style.width = i < x.i ? '100%' : i > x.i ? '0' : `${((1 - x.left / x.step.s) * 100).toFixed(1)}%`; });
  };
  const finish = () => { clearInterval(tick); awake(false); talk('Fertig. Stark gelaufen.'); const n = g.name, ses = g.ses; stopGuide();
    el.innerHTML = String(html`<div class="gd"><div class="gd-m"><div class="gd-n">Geschafft</div><p class="muted" style="text-align:center;line-height:1.5">${n}, ${Math.round(all / 60)} Minuten.<br>Den Lauf holst du dir aus deiner Uhr oder trägst ihn kurz ein.</p></div><div class="gd-b one"><button class="btn primary block" id="gd-add">Lauf eintragen</button><button class="btn block" id="gd-ok">Fertig</button></div></div>`);
    $('#gd-ok', el).onclick = () => go('/run'); $('#gd-add', el).onclick = () => manual({ type: 'interval', ses, dur: all }, () => go('/run', true)); };
  $('#gd-min', el).onclick = () => go('/run'); $('#gd-p', el).onclick = () => { unlockAudio(); pauseGuide(); awake(!state.run.guide.paused); draw(); }; $('#gd-skip', el).onclick = () => { unlockAudio(); skipGuide(); draw(); };
  $('#gd-end', el).onclick = async () => { if (await confirmSheet('Timer beenden?', 'Der Rest der Einheit wird verworfen.', 'Beenden', true)) { stopGuide(); go('/run'); } };
  awake(!g.paused); draw(); tick = setInterval(draw, 250);
}

function setup(el, go) {
  const c = { ...TIMER, ...(state.run.timer || {}) }, F = [['warm', 'Einlaufen', 0, 30, 1, ' min'], ['hard', 'Schnell', 0.5, 30, 0.5, ' min'], ['easy', 'Locker dazwischen', 0, 15, 0.5, ' min'], ['reps', 'Runden', 1, 20, 1, ''], ['cool', 'Auslaufen', 0, 30, 1, ' min']], v = (x) => String(x).replace('.', SEP());
  const draw = () => {
    const S = buildSteps(c); el.innerHTML = String(html`<div class="top"><button class="iconbtn" data-back="/run" aria-label="Zurück">${raw('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</button><div class="title-s">Intervall-Timer</div><div style="width:44px"></div></div>
      <h1 class="mt">${c.reps} × ${v(c.hard)} Minuten</h1><p class="muted" style="margin:4px 0 18px;line-height:1.45">Dauert ${Math.round(totalOf(S) / 60)} Minuten. ${isNative() ? 'Die App sagt jeden Wechsel an, auch bei gesperrtem Bildschirm und über deiner Musik.' : 'Die App sagt jeden Wechsel an. Lass den Bildschirm dabei an.'}</p>
      ${F.map(([k, n, , , , u]) => html`<div class="gd-f"><span>${n}</span><button class="step" data-m="${k}" aria-label="${n} weniger">−</button><b>${v(c[k])}${u}</b><button class="step" data-p="${k}" aria-label="${n} mehr">+</button></div>`)}
      <div class="gd-s" style="margin:24px 0">${S.map((s) => html`<i class="${s.k}" style="flex:${s.s}"></i>`)}</div><button class="btn primary block" id="gd-go">Starten</button>${JSON.stringify(c) !== JSON.stringify(TIMER) ? html`<button class="btn block" id="gd-re" style="margin-top:10px">Zurück zum norwegischen 4 × 4</button>` : ''}`);
    const ch = (k, d) => { const [, , lo, hi, st] = F.find((x) => x[0] === k); c[k] = Math.max(lo, Math.min(hi, c[k] + d * st)); state.run.timer = { ...c }; save(); draw(); };
    $$('[data-m]', el).forEach((b) => b.onclick = () => ch(b.dataset.m, -1)); $$('[data-p]', el).forEach((b) => b.onclick = () => ch(b.dataset.p, 1)); const r = $('#gd-re', el); if (r) r.onclick = () => { Object.assign(c, TIMER); state.run.timer = null; save(); draw(); };
    $('#gd-go', el).onclick = () => { unlockAudio(); const S2 = buildSteps(c); startGuide(`${c.reps} × ${v(c.hard)} Minuten`, S2); talk(S2[0].say); go('/run/guide', true); };
  };
  draw();
}
// Einheit aus dem Laufplan geführt starten
export function guideSession(ses, go) { const x = guideSteps(ses.q); if (!x) { toast('Diese Einheit geht nach Strecke, nicht nach Zeit'); return; } unlockAudio(); const S = buildSteps(x.c, x.words); startGuide(ses.n, S, ses.id); talk(S[0].say); go('/run/guide', true); }
export const guideRow = () => { const g = state.run.guide, x = g ? guideAt(g) : null; return { i: IC.timer, t: 'Intervall-Timer', s: x && !x.done ? `${g.name} läuft` : '4 × 4 und eigene, mit Ansage', a: 'data-go="/run/guide"' }; };
