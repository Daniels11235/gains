import { LANGS, SEP, initLang, lang, tr, trDeep } from './i18n.js';
import { state, load, save, resetAll, currentBW, setBW, onSave } from './store.js';
import { backupSheet, restoreFlow, backupLabel, everySeg } from './backup.js';
import { loadExercises } from './data.js';
import { $, $$, html, raw, toast, sheet, confirmSheet, num, fmt, fmtDur, lineChart, keyToDate, unlockAudio, focusSoon } from './util.js';
import * as train from './train.js';
import { notifyOn, notifyCfg, ensureTopic, testNotify } from './notify.js';
const APP_BUILD = 3;
import * as exlib from './exlib.js';
import * as progress from './progress.js';
import * as food from './food.js';
import { todayPage, formPage, pauseSheet, habitSheet, checkSheet } from './today.js';
import { initNative, syncNative, isNative, call } from './native.js';
import { snapshot, accentInk } from './snapshot.js';
import { render as coachPage } from './coach.js';
import { healthPage, metricPage } from './healthui.js';
import { syncHealth } from './health.js';
import { guidePage, guideAt, guideFromOutside, resumeGuide } from './guide.js';
import { quickAdd } from './food.js';
import { runHome, planPage, listPage, detailPage, statsPage, racePage, goalSheet, goalPage, importSheet, manualSheet } from './runui.js';
import { addMenu } from './add.js';
import { avatar, rw, IC } from './ui.js';
import { distName } from './run.js';
import { calorieCalc } from './food.js';
import { needsOnboarding, startOnboarding, editSetup, planSheet } from './onboarding.js';
import { goalOf, EXPS } from './goals.js';
import { gearLabel, ALL_GEAR } from './planner.js';
import { shortName } from './data.js';
import { fadeIn, ticker } from './fx.js';
import { initTheme, setTheme, THEMES, TONES, toneOf, initLsd, toggleLsd } from './theme.js';
import { initGame, game, applyAccent } from './game.js';
import { rewardsPage, monthPage, maybeCelebrate } from './rewards.js';
import { initLock, syncLock, lockOn, setPinSheet, clearPin, snapshotsSheet, MODS, mod, applyMods } from './privacy.js';

const view = $('#view');
const CHEV = '<svg class="chev" viewBox="0 0 8 13"><path d="M1.5 1.5l5 5-5 5"/></svg>';
export { CHEV };

const routes = [
  [/^\/today$/, (el) => todayPage(el, go)],
  [/^\/run$/, (el) => runHome(el, go)],
  [/^\/run\/goal$/, (el) => goalPage(el, go)],
  [/^\/run\/plan$/, (el) => planPage(el, go)],
  [/^\/run\/list$/, (el) => listPage(el, go)],
  [/^\/run\/stats$/, (el) => statsPage(el, go)],
  [/^\/run\/guide$/, (el) => guidePage(el, go, manualSheet)],
  [/^\/run\/race$/, (el) => racePage(el, go)],
  [/^\/run\/a\/(.+)$/, (el, id) => detailPage(el, id, go)],
  [/^\/train$/, train.home],
  [/^\/plan\/(.+)$/, train.planEdit],
  [/^\/workout$/, train.workout],
  [/^\/history$/, train.historyList],
  [/^\/history\/(.+)$/, train.historyDetail],
  [/^\/ex$/, exlib.library],
  [/^\/ex\/(.+)$/, exlib.detail],
  [/^\/progress$/, progress.render],
  [/^\/food$/, food.render],
  [/^\/more$/, (el) => more(el)],
  [/^\/more\/(\w+)$/, more],
  [/^\/form$/, (el) => formPage(el, go)],
  [/^\/health$/, (el) => healthPage(el, go)],
  [/^\/health\/(\w+)$/, (el, id) => metricPage(el, id, go)],
  [/^\/coach$/, (el) => coachPage(el, go)],
  [/^\/rewards$/, (el) => rewardsPage(el, go)],
  [/^\/month\/(\d{4}-\d{2})$/, (el, ym) => monthPage(el, ym, go)],
];

// again: Seite auch dann neu zeichnen, wenn man schon dort ist
export function go(path, again = false) {
  if (again && location.hash === '#' + path) { render(); return; }
  location.hash = '#' + path;
}

let lastPath = null;
const MOD_OF = { run: 'run', train: 'train', plan: 'train', workout: 'train', history: 'train', ex: 'train', progress: 'train', food: 'food', rewards: 'game', month: 'game' };
function render() {
  let path = location.hash.slice(1) || '/today';
  const mk = MOD_OF[path.split('/')[1]];
  if (mk && !mod(mk)) { path = '/today'; history.replaceState(null, '', '#' + path); }
  const same = lastPath === path;
  const scroll = same ? window.scrollY : 0;
  $$('.sheet-wrap').forEach((w) => (w.close ? w.close() : w.remove()));
  train.closeKeypad && train.closeKeypad();
  if (path !== '/workout') $('#rest-slot').innerHTML = '';
  lastPath = path;
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (!m) continue;
    document.body.classList.toggle('in-workout', path === '/workout' || (path === '/run/guide' && !!state.run.guide));
    const tab = path.split('/')[1];
    setTab({ form: 'today', health: 'today', coach: 'today', plan: 'train', workout: 'train', history: 'train', ex: 'train', progress: 'train', rewards: 'today', month: 'today' }[tab] || tab);
    view.innerHTML = '';
    fn(view, ...m.slice(1).map(decodeURIComponent));
    updateActiveBar(path);
    window.scrollTo(0, scroll);
    if (!same) enter(view);
    if (path !== '/workout' && mod('game')) setTimeout(() => maybeCelebrate(go), 650);
    return;
  }
  go('/today');
}
// Zurück-Pfeile der Unterseiten
document.addEventListener('click', (e) => { const b = e.target.closest('[data-back]'); if (b) go(b.dataset.back); });
export const rerender = render;

function setTab(name) { $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name)); }
$('#tab-add').onclick = () => addMenu(render);

// Seitenwechsel: kurz einblenden, markierte Zahlen zählen hoch
function enter(root) {
  fadeIn(root);
  $$('[data-count]', root).forEach(ticker);
}
export const countUp = ticker;

// Leiste "Training läuft"
let barTimer;
function updateActiveBar(path) {
  const bar = $('#active-bar');
  clearInterval(barTimer);
  const G = state.run.guide && path !== '/run/guide' ? state.run.guide : null;
  if (!G && (!state.active || path === '/workout' || path === '/run/guide')) { bar.hidden = true; return; }
  bar.hidden = false;
  const tick = () => {
    if (G) { const x = guideAt(G); if (x.done) { clearInterval(barTimer); bar.innerHTML = `<span>${html`${G.name}`} geschafft</span>`; return; } bar.innerHTML = `<span>${html`${x.step.n}`}${G.paused ? ' (Pause)' : ''}</span><span class="d">${fmtDur(x.left * 1000)}</span>`; return; }
    bar.innerHTML = `<span>${html`${state.active.name}`} läuft</span><span class="d">${fmtDur(Date.now() - state.active.start)}</span>`; };
  tick();
  barTimer = setInterval(tick, 1000);
  bar.onclick = () => go(G ? '/run/guide' : '/workout');
}

// Nach dem Einspielen oder Zurückholen: alles aus den neuen Daten neu aufbauen
async function reloadAll() {
  syncLock();
  await loadExercises();
  initGame(); applyMods(); initTheme(state.settings.theme, state.settings.tone); initLsd(state.settings.lsd);
  render();
}

// ---------- Profil ----------
// Menü mit wenigen Zeilen, alles Weitere liegt auf eigenen Unterseiten
const back = (t) => html`<div class="top"><button class="iconbtn" data-back="/more" aria-label="Zurück">${raw('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</button><div class="title-s">${t}</div><div style="width:44px"></div></div>`;
function more(el, sec = '') {
  const bw = currentBW(), s = state.settings, again = () => more(el, sec), G = mod('game') ? game() : null;
  const restLabel = (v) => (v >= 120 ? (v % 60 ? Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0') : v / 60) + ' min' : v + ' s');
  const SEC = {
    '': () => html`<div class="top"><button class="iconbtn" data-back="/today" aria-label="Zurück">${raw('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</button><div class="grow"></div></div>
      <div class="row gap" style="gap:16px;margin:10px 0 22px">${avatar(true)}<div class="grow"><h1 style="margin:0">${(s.name || '').trim() || 'Profil'}</h1><div class="muted">${G ? `Level ${G.L} · ${G.title}` : 'Deine Werte und Einstellungen'}</div></div></div>
      ${rw({ i: IC.user, t: 'Körper', s: [bw ? `${fmt(bw, 1)} kg` : '', state.profile.height ? `${state.profile.height} cm` : ''].filter(Boolean).join(' · ') || 'Gewicht, Größe, Alter', a: 'data-back="/more/body"' })}
      ${rw({ i: IC.target, t: 'Ziele und Woche', s: s.onboarded && state.profile.goal ? goalOf(state.profile.goal).name : 'Körperziel, Trainingstage, Laufziel', a: 'data-back="/more/goals"' })}
      ${mod('train') ? rw({ i: IC.gym, t: 'Krafttraining', s: 'Geräte, Lieblingsübungen, Pausen', a: 'data-back="/more/gym"' }) : ''}
      ${G ? rw({ i: IC.trophy, t: 'Level und Erfolge', s: `${G.ach.filter((a) => a.done).length} von ${G.ach.length} Erfolgen`, a: 'data-back="/rewards"' }) : ''}
      <h2>App</h2>
      ${rw({ i: IC.gear, t: 'Darstellung und Bereiche', s: 'Hell oder dunkel, was du nutzt', a: 'data-back="/more/look"' })}
      ${rw({ i: IC.lock, t: 'Privatsphäre', s: lockOn() ? 'App-Sperre ist an' : 'App-Sperre mit PIN', a: 'data-back="/more/privacy"' })}
      ${rw({ i: IC.cloud, t: 'Daten und Backup', s: backupLabel(), a: 'data-back="/more/data"' })}
      ${rw({ i: IC.info, t: 'Über Zenit', s: `Version ${APP_BUILD}`, a: 'data-back="/more/about"' })}`,
    body: () => html`${back('Körper')}
      <div class="hc"><div class="hc-l">Gewicht</div><div class="hc-n">${bw ? fmt(bw, 1) : '–'}<small>kg</small></div></div>
      ${state.bodyweight.length > 1 ? html`<div class="mt">${raw(lineChart(state.bodyweight.slice(-60).map((b) => ({ x: keyToDate(b.d).getTime(), y: b.kg })), { color: 'var(--acc-ink)' }))}</div>` : ''}
      <button class="btn primary block mt" id="bw-add">Gewicht eintragen</button>
      <h2>Über dich</h2>
      <label class="li"><div class="meta"><div class="name">Name</div></div><input class="inp num-in" id="pf-n" value="${s.name || ''}" placeholder="–" autocomplete="given-name" style="width:180px"></label>
      <label class="li"><div class="meta"><div class="name">Größe in cm</div></div><input class="inp num-in" id="pf-h" inputmode="numeric" value="${state.profile.height ?? ''}" placeholder="–"></label>
      <label class="li"><div class="meta"><div class="name">Alter</div></div><input class="inp num-in" id="pf-a" inputmode="numeric" value="${state.profile.age ?? ''}" placeholder="–"></label>
      <p class="muted small mt mb">Richtwerte für Kraft und Kalorien</p><div class="seg" id="sex-seg"><button data-v="m" class="${s.sex === 'm' ? 'on' : ''}">Männlich</button><button data-v="w" class="${s.sex === 'w' ? 'on' : ''}">Weiblich</button></div>
      <h2>Kalorienbedarf</h2>${rw({ i: IC.food, t: 'Bedarf berechnen', s: 'Aus Gewicht, Größe, Alltag und Ziel', v: s.foodGoals.calc ? `${fmt(s.foodGoals.kcal, 0)} kcal` : null, a: 'id="pf-calc"' })}`,
    goals: () => html`${back('Ziele und Woche')}<div style="height:8px"></div>
      ${rw({ i: IC.target, t: 'Körperziel', s: s.onboarded && state.profile.goal ? goalOf(state.profile.goal).name : 'Noch nicht gewählt', a: 'data-setup="goal"' })}
      ${mod('train') ? rw({ i: IC.gym, t: 'Krafttage und Erfahrung', s: `${state.profile.days ? `${state.profile.days} Tage pro Woche` : 'Noch nicht gewählt'}${state.profile.exp ? ' · ' + (EXPS.find((x) => x[0] === state.profile.exp) || EXPS[2])[1] : ''}`, a: 'data-setup="training"' }) : ''}
      ${mod('run') ? rw({ i: IC.run, t: 'Laufziel und Wochenplan', s: state.run.goal ? `${state.run.goal.base ? 'Regelmäßig laufen' : state.run.goal.name || distName(state.run.goal.dist)} · ${(state.week.run || []).length} Lauftage` : 'Wettkampf, Lauftage und Krafttage', a: 'id="pf-run"' }) : ''}
      ${mod('day') ? rw({ i: IC.check, t: 'Gewohnheiten', s: state.habits.length ? state.habits.map((h) => h.n).join(', ') : 'Trinken, dehnen, Schritte', a: 'id="pf-hab"' }) : ''}
      ${rw({ i: IC.pause, t: 'Pause', s: 'Krank, verletzt oder im Urlaub', a: 'id="pf-pause"' })}
      ${rw({ i: IC.list, t: 'Einrichtung wiederholen', s: 'Alles einmal neu durchgehen', a: 'id="pf-onb"' })}`,
    gym: () => html`${back('Krafttraining')}<div style="height:8px"></div>
      ${rw({ i: IC.gym, t: 'Geräte', s: gearLabel(state.profile.gear || ALL_GEAR) || 'Nur Körpergewicht', a: 'data-setup="gear"' })}
      ${rw({ i: IC.star, t: 'Lieblingsübungen', s: (state.profile.fav || []).length ? state.profile.fav.slice(0, 3).map((id) => shortName(id)).join(', ') + (state.profile.fav.length > 3 ? ` und ${state.profile.fav.length - 3} mehr` : '') : 'Bekommen in deinen Plänen Vorrang', a: 'data-setup="fav"' })}
      ${rw({ i: IC.list, t: 'Pläne passend erstellen', s: 'Aus Ziel, Tagen, Geräten und Lieblingsübungen', a: 'id="pf-plans"' })}
      <h2>Pause zwischen Sätzen</h2><div class="seg" id="rest-seg">${[60, 90, 120, 150, 180].map((v) => html`<button data-v="${v}" class="${s.restSec === v ? 'on' : ''}">${restLabel(v)}</button>`)}</div>
      <div style="height:12px"></div>
    ${isNative() ? html`<p class="muted small">Pausen laufen in der Dynamic Island und auf dem Sperrbildschirm weiter. Am Ende meldet sich Zenit von selbst.</p>` : ''}
    <div class="group" ${isNative() ? 'hidden' : ''}>
      <label class="li"><div class="meta"><div class="name">Mitteilung, wenn die Pause vorbei ist</div><div class="sub">Auch wenn du gerade in einer anderen App bist</div></div><input type="checkbox" class="switch" id="nt-sw" ${notifyOn() ? 'checked' : ''}></label>
    </div>
    ${notifyOn() ? html`<div class="card nt-card">
      <div class="nt-step"><b>1</b><span>Lade die kostenlose App <a href="https://apps.apple.com/app/id1625396347" target="_blank" rel="noopener">ntfy</a> aus dem App Store und erlaube Mitteilungen.</span></div>
      <div class="nt-step"><b>2</b><span>Tipp in ntfy auf das Plus und trag dieses Thema ein:</span></div>
      <div class="nt-topic"><code id="nt-t">${notifyCfg().topic}</code><button class="btn small" id="nt-copy">Kopieren</button></div>
      <div class="nt-step"><b>3</b><span>Teste es. Danach kommt die Mitteilung von allein, sobald eine Pause endet und Zenit nicht offen ist.</span></div>
      <button class="btn block" id="nt-test">Test-Mitteilung senden</button>
      <p class="small nt-res" id="nt-res" role="status"></p>
      <p class="dim small" style="margin:10px 0 0">Ohne Ton: iPhone-Einstellungen, Mitteilungen, ntfy, Töne aus.</p>
    </div>` : ''}

`,
    look: () => html`${back('Darstellung und Bereiche')}
      <h2>Sprache</h2><div class="seg" id="lang-seg" data-raw>${LANGS.map(([v, l]) => html`<button data-v="${v}" class="${(s.lang || 'auto') === v ? 'on' : ''}">${v === 'auto' ? tr('Automatisch') : l}</button>`)}</div>
      <h2>Aussehen</h2><div class="tones" id="tones">${TONES.map(([v, l, d]) => html`<button data-v="${v}" class="${toneOf(s.tone) === v ? 'on' : ''}" aria-pressed="${toneOf(s.tone) === v}"><i class="tn-${v}" aria-hidden="true"><b></b><svg viewBox="0 0 100 40"><path d="M4 34 20 28 34 30 52 16 66 20 92 6"/><circle cx="92" cy="6" r="4"/></svg><u></u></i><b>${l}</b><span>${d}</span></button>`)}</div>
      <div class="seg theme-seg" id="theme-seg">${THEMES.map(([v, l, ico]) => html`<button data-v="${v}" class="${(s.theme || 'dark') === v ? 'on' : ''}">${raw(ico)}${l}</button>`)}</div>
      <p class="dim small" style="margin:8px 0 6px" id="theme-hint">${s.lsd ? 'LSD-Modus läuft. 5× schnell auf Auto tippen zum Beenden.' : 'Auto folgt der Einstellung deines iPhones.'}</p>
      ${isNative() ? html`<h2>App-Symbol</h2><div class="icons" id="app-icons">${[['', 'klar', 'Klar'], ['Schlicht', 'schlicht', 'Schlicht'], ['Sonne', 'navy', 'Navy'], ['Hell', 'hell', 'Hell']].map(([v, f, l]) => html`<button data-v="${v}"><img src="icons/wahl-${f}.png" alt="">${l}</button>`)}</div>` : ''}
      ${G ? rw({ i: IC.star, t: 'Akzentfarbe', s: 'Weitere Farben schaltest du mit Leveln frei', a: 'data-back="/rewards"' }) : ''}
      <h2>Was du nutzt</h2>
    <div class="group">${MODS.map(([k, n, d]) => html`<label class="li"><div class="meta"><div class="name">${n}</div><div class="sub">${d}</div></div><input type="checkbox" class="switch" data-mod="${k}" ${mod(k) ? 'checked' : ''}></label>`)}</div>
    <p class="dim small" style="margin:0 4px">Nutz nur, was du brauchst. Ausgeschaltetes verschwindet, deine Daten bleiben.</p>

`,
    privacy: () => html`${back('Privatsphäre')}<h1 class="mt">Deine Daten gehören dir</h1>
      <p class="muted" style="line-height:1.5">Kein Konto, keine Cloud, kein Tracking. Alles liegt nur auf diesem iPhone. Aus Apple Health wird nur gelesen, und nur wenn du es erlaubst. Ins Internet gehen nur Suchbegriffe und Barcodes an Open Food Facts${notifyOn() ? ' und für die Pause-Mitteilung die nächste Übung an ntfy.sh' : ''}.</p>
      <div class="group mt"><label class="li"><div class="meta"><div class="name">App-Sperre mit PIN</div><div class="sub">Schützt Fotos, Gewicht, Läufe und Ernährung vor neugierigen Blicken</div></div><input type="checkbox" class="switch" id="pin-sw" ${lockOn() ? 'checked' : ''}></label></div>`,
    data: () => html`${back('Daten und Backup')}<div style="height:8px"></div>
    <div class="group">
      <div class="li" id="bk-exp"><div class="meta"><div class="name">Backup sichern</div><div class="sub">${backupLabel()}</div></div>${raw(CHEV)}</div>
      <label class="li"><div class="meta"><div class="name">Backup einspielen</div><div class="sub">Du siehst vorher, was drin ist</div></div>${raw(CHEV)}<input type="file" accept="application/json,.json" id="bk-imp" hidden></label>
      <div class="li" id="bk-snap"><div class="meta"><div class="name">Frühere Stände</div><div class="sub">Automatische Kopien vor Updates und Backups</div></div>${raw(CHEV)}</div>
    </div>
    <div class="card"><div class="small muted mb">Ans Backup erinnern nach</div><div class="seg" id="bk-every">${everySeg()}</div></div>
    <p class="dim small" style="margin:0 4px">${state.workouts.filter((w) => !w.baseline).length} Trainings, ${state.activities.length} Läufe und andere Einheiten, ${state.plans.length} Pläne und ${Object.keys(state.food.log).length} Tage Ernährung liegen nur auf diesem Gerät.</p>


      <button class="btn danger block mt" id="reset">Alle Daten löschen</button>`,
    about: () => html`${back('Über Zenit')}<h1 class="mt">Zenit</h1><p class="page-sub">Kraft, Laufen, Alltag. Version ${APP_BUILD}</p>
      <p class="muted" style="line-height:1.55">In Safari über Teilen und „Zum Home-Bildschirm“ installieren. Danach startet Zenit im Vollbild und läuft auch offline im Gym und unterwegs.</p>
      <p class="dim small mt" style="line-height:1.5">Übungen und Bilder: free-exercise-db (Public Domain). Lebensmittel: Open Food Facts (ODbL). Kraft-Richtwerte, Laufprognosen und Tagesform sind Schätzungen zur Orientierung und ersetzen keinen ärztlichen Rat.</p>`,
  };
  el.innerHTML = (SEC[sec] || SEC['']).call();
  // Jede Unterseite hat nur einen Teil der Felder, der Rest läuft ins Leere
  const at = (q) => $(q, el) || {};
  at('#bw-add').onclick = () => askBodyweight(() => again());
  at('#pf-calc').onclick = () => calorieCalc(() => again());
  $$('[data-setup]').forEach((r) => r.onclick = () => editSetup(r.dataset.setup, () => again()));
  at('#pf-plans').onclick = () => planSheet(() => again());
  at('#pf-run').onclick = () => goalSheet(again); at('#pf-hab').onclick = () => habitSheet(again);
  at('#pf-n').onchange = (e) => { s.name = e.target.value.trim().slice(0, 30); save(); };
  at('#pf-pause').onclick = () => pauseSheet(() => again());
  at('#pf-onb').onclick = () => startOnboarding(afterSetup);
  at('#pf-h').onchange = (e) => { state.profile.height = num(e.target.value); save(); };
  at('#pf-a').onchange = (e) => { state.profile.age = num(e.target.value); save(); };
  at('#nt-sw').onchange = (e) => {
    if (e.target.checked) ensureTopic();
    state.settings.ntfy = { ...notifyCfg(), on: e.target.checked }; save(); again();
  };
  if ($('#nt-copy')) at('#nt-copy').onclick = async () => { try { await navigator.clipboard.writeText(notifyCfg().topic); toast('Thema kopiert'); } catch { toast('Halte das Thema gedrückt zum Kopieren'); } };
  if ($('#nt-test')) at('#nt-test').onclick = async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true; btn.textContent = 'Sende …';
    let r;
    try { r = (await testNotify()) || { ok: false, status: 0, msg: 'alte Version geladen' }; } catch (e) { r = { ok: false, status: 0, msg: String(e && e.message || e) }; }
    btn.disabled = false; btn.textContent = 'Test-Mitteilung senden';
    const why = r.ok ? 'Bei ntfy angekommen. Kommt kein Banner, prüf in ntfy das Thema und ob Mitteilungen erlaubt sind.'
      : r.status === 429 ? 'ntfy hat abgelehnt: Tageslimit für dein Netz erreicht. Probier es im WLAN noch mal.'
      : r.status === 0 ? `Keine Verbindung zu ntfy.sh (${r.msg}).`
      : `ntfy hat abgelehnt (${r.status}${r.msg ? ': ' + r.msg : ''}).`;
    $('#nt-res').textContent = why; $('#nt-res').className = 'small nt-res ' + (r.ok ? 'ok' : 'bad');
  };
  $$('#rest-seg button').forEach((b) => b.onclick = () => { s.restSec = +b.dataset.v; for (const id of Object.keys(state.exSettings)) state.exSettings[id].rest = s.restSec; save(); $$('#rest-seg button').forEach((x) => x.classList.toggle('on', x === b)); });
  let autoTaps = [];
  if ($('#app-icons')) {
    const mark = (v) => $$('#app-icons button').forEach((b) => b.classList.toggle('on', b.dataset.v === (v || '')));
    call('icon').then(mark); $$('#app-icons button').forEach((b) => b.onclick = async () => mark(await call('icon', { name: b.dataset.v })));
  }
  $$('#lang-seg button').forEach((b) => b.onclick = async () => { if ((s.lang || 'auto') === b.dataset.v) return; s.lang = b.dataset.v; await save(true); location.reload(); });
  $$('#tones button').forEach((b) => b.onclick = (ev) => {
    const v = b.dataset.v; if (toneOf(s.tone) === v) return;
    s.tone = v; const own = state.game.accent; if (['klar', 'sonne', 'platin'].includes(own)) delete state.game.accent; // eigene Farben bleiben
    save(); setTheme(s.theme || 'dark', ev, () => { applyAccent(); $$('#tones button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); }, v);
  });
  $$('#theme-seg button').forEach((b) => b.onclick = (ev) => {
    // Easter Egg: 5× schnell auf „Auto“ = LSD-Modus an/aus
    if (b.dataset.v === 'auto') {
      const now = Date.now();
      autoTaps = autoTaps.filter((x) => now - x < 2500); autoTaps.push(now);
      if (autoTaps.length >= 5) {
        autoTaps = [];
        s.lsd = toggleLsd(ev); state.game.lsdFound = true; save();
        toast(s.lsd ? 'LSD-Modus an 🌈' : 'Willkommen zurück in der Realität');
        $('#theme-hint').textContent = s.lsd ? 'LSD-Modus läuft. 5× schnell auf Auto tippen zum Beenden.' : 'Auto folgt der Einstellung deines iPhones.';
        return;
      }
    } else autoTaps = [];
    if (s.theme === b.dataset.v) return;
    s.theme = b.dataset.v; save();
    setTheme(s.theme, ev, () => $$('#theme-seg button').forEach((x) => x.classList.toggle('on', x === b)));
  });
  $$('#sex-seg button').forEach((b) => b.onclick = () => { s.sex = b.dataset.v; save(); $$('#sex-seg button').forEach((x) => x.classList.toggle('on', x === b)); });
  at('#bk-exp').onclick = () => backupSheet(() => again());
  $$('#bk-every button').forEach((b) => b.onclick = () => { state.backup = { ...state.backup, every: +b.dataset.v, snooze: 0 }; save(); $$('#bk-every button').forEach((x) => x.classList.toggle('on', x === b)); });
  at('#bk-snap').onclick = () => snapshotsSheet(reloadAll);
  $$('[data-mod]').forEach((c) => c.onchange = () => {
    const m = { ...(state.settings.mod || {}) };
    m[c.dataset.mod] = c.checked;
    if (m.train === false && m.food === false && m.run === false) { c.checked = true; toast('Kraft, Laufen oder Ernährung muss an bleiben'); return; }
    state.settings.mod = m; save(); applyMods(); again();
  });
  at('#pin-sw').onchange = (e) => {
    if (e.target.checked) { e.target.checked = false; setPinSheet(() => again()); }
    else { confirmSheet('App-Sperre ausschalten?', '', 'Ausschalten').then((ok) => { if (ok) { clearPin(); toast('App-Sperre aus'); } again(); }); }
  };
  at('#bk-imp').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    await restoreFlow(f, reloadAll);
  };
  at('#reset').onclick = async () => {
    if (!(await confirmSheet('Alle Daten löschen?', 'Trainings, Läufe, Pläne, Ernährung, Alltag und Gewicht werden gelöscht. Sicher vorher ein Backup.', 'Alles löschen', true))) return;
    await resetAll(); initGame(); initTheme(state.settings.theme, state.settings.tone); initLsd(state.settings.lsd); toast('Daten gelöscht'); go('/today');
  };
}

export function askBodyweight(after) {
  const s = sheet(html`<div class="pad">
    <h3>Körpergewicht</h3>
    <div class="field mt"><input class="inp d" id="bw-in" inputmode="decimal" placeholder="85,5" value="${currentBW() ? String(currentBW()).replace('.', SEP()) : ''}" style="font-size:28px;font-weight:650"></div>
    <button class="btn primary block" id="bw-ok">Speichern</button></div>`);
  const inp = $('#bw-in', s);
  focusSoon(inp, 250);
  $('#bw-ok', s).onclick = () => {
    const v = num(inp.value);
    if (!v || v < 30 || v > 300) { toast('Gewicht zwischen 30 und 300 kg eingeben'); return; }
    setBW(v); s.close(); toast('Gewicht gespeichert'); after && after();
  };
}

// Nach der Einrichtung: Startseite, und wer läuft, legt gleich sein Laufziel fest
function afterSetup(askRun) {
  go('/today', true);
  if (askRun) setTimeout(() => goalSheet(render), 500);
}

// ---------- iOS-App ----------
// Beim Öffnen und Zurückkehren neue Werte aus Apple Health holen, ohne die Seite unter dem Finger wegzuziehen
async function healthTick() { const r = await syncHealth(); if (r && (r.days || r.acts) && /^#\/(today|health|run)$/.test(location.hash) && !document.querySelector('.sheet-wrap,.onb,.celeb') && window.scrollY < 40) render(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { healthTick(); train.forgotten(); } });
function startNative() {
  onSave(syncNative);
  const later = (fn) => { const t = setInterval(() => { if (document.querySelector('.onb')) return; clearInterval(t); fn(); }, 300); };
  initNative({
    live: () => { const L = train.liveWorkout(); return L && trDeep({ ...L, accent: accentInk(), lang: lang() }); },
    snap: () => trDeep({ ...snapshot(mod('train') ? train.nextPlan() : null), lang: lang() }),
    sets: (list) => { if (train.applyOutside(list)) { save(); render(); } },
    rest: (r) => { train.setRest(r); save(); if (location.hash === '#/workout') render(); },
    guide: (p) => { if (guideFromOutside(p) && p.stop && location.hash === '#/run/guide') render(); }, // die Seite liest den Stand selbst nach
    file: (f) => later(() => { if (/\.json$/i.test(f.name)) restoreFlow(f, reloadAll); else importSheet(() => go('/run', true), [f]); }),
    open: (to) => later(() => { if (to === 'start') { if (state.active) go('/workout'); else { const p = train.nextPlan(); train.startWorkout(p ? p.id : null); } } else if (to === 'eat') quickAdd(render); else if (to === 'weight') askBodyweight(render); else if (to === 'check') checkSheet(render); else go('/' + to); }),
  });
}

// ---------- Start ----------
async function start() {
  await load();
  await initLang(state.settings.lang);
  initLock();
  initGame();
  applyMods();
  initTheme(state.settings.theme, state.settings.tone);
  initLsd(state.settings.lsd);
  await loadExercises();
  window.addEventListener('hashchange', render);
  document.addEventListener('touchstart', unlockAudio, { once: true, passive: true });
  document.addEventListener('click', unlockAudio, { once: true });
  // Alte Installationen starten noch auf der Kraft-Seite. Beim frischen Öffnen geht es immer zu „Heute“.
  const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (location.hash === '#/train' && document.documentElement.classList.contains('standalone') && (!nav || nav.type === 'navigate')) history.replaceState(null, '', '#/today');
  render();
  startNative(); resumeGuide(); healthTick(); setTimeout(train.forgotten, 1900);
  train.watchRest();
  const sp = $('#splash');
  if (sp) setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 700); }, 950);
  if (needsOnboarding()) setTimeout(() => startOnboarding(afterSetup), 1000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Neue Version: einmal automatisch neu laden (nur wenn vorher schon eine Version lief)
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // Wenn du Zenit wieder öffnest (ohne es ganz zu schließen): nach einer neuen Version schauen
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
}
window.ZENIT = { state, save };
start();
