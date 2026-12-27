// Gesundheit: letzte Nacht, Schlafenszeit, was auffällt, dazu jede Reihe als eigene Kurve
import { LOC, SEP } from './i18n.js';
import { state, save } from './store.js';
import { METRICS, series, healthInsights, nightOf, bedtime, hm, hhmm, clock, hasHealth, link, connectHealth, syncHealth, sleepGoal } from './health.js';
import { mountHero } from './hero.js';
import { importSheet } from './runui.js';
import { slice } from './trend.js';
import { isNative } from './native.js';
import { spark } from './icons.js';
import { rw, IC } from './ui.js';
import { $, $$, html, raw, toast, confirmSheet, addDays, todayKey, fmtDate } from './util.js';

const head = (t, to = '') => html`<div class="top"><button class="iconbtn" id="he-back" data-to="${to}" aria-label="Zurück">${raw('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</button><div class="title-s">${t}</div><div style="width:44px"></div></div>`;
const back = (el, go) => { $('#he-back', el).onclick = () => (history.length > 1 ? history.back() : go('/today')); };
const ICON = { sleep: IC.moon, steps: IC.steps, rhr: IC.heart, hrv: IC.pulse, vo2: IC.lungs, act: IC.fire, br: IC.lungs, ox: IC.drop };
const ABOUT = {
  sleep: ['Reine Schlafzeit, ohne Wachliegen. Die meisten Erwachsenen brauchen sieben bis neun Stunden, wer viel trainiert, eher mehr.', 'Uhren erkennen die Dauer recht gut, die Schlafphasen nur ungefähr. Achte auf den Trend, nicht auf eine einzelne Nacht.'],
  steps: ['Alle Schritte des Tages. Doppelte von iPhone und Uhr rechnet Apple Health selbst heraus.', 'Ab etwa 7.000 bis 8.000 Schritten am Tag flacht der Nutzen für die Gesundheit ab. Mehr schadet nicht, muss aber nicht sein.'],
  rhr: ['Dein Puls in völliger Ruhe. Mit mehr Ausdauer sinkt er über Monate langsam.', 'Liegt er mehrere Tage deutlich über deinem Normalwert, steckt oft wenig Schlaf, Stress, viel Training oder ein Infekt dahinter.'],
  hrv: ['Wie stark die Abstände zwischen zwei Herzschlägen schwanken, in Millisekunden. Höher heißt meist: gut erholt.', 'Vergleich dich nur mit dir selbst. Der Wert ist von Mensch zu Mensch völlig verschieden und schwankt von Tag zu Tag.'],
  vo2: ['Wie viel Sauerstoff dein Körper unter Volllast nutzen kann, geschätzt aus Puls und Tempo.', 'Intervalle und viele ruhige Kilometer heben ihn am besten.'],
  act: ['Was du durch Bewegung zusätzlich verbrauchst. Uhren liegen hier oft 20 Prozent und mehr daneben.', 'Nimm es als Trend, nicht als Freibrief beim Essen.'], br: ['Atemzüge pro Minute, meist im Schlaf gemessen. Bei den meisten bleibt der Wert sehr konstant.'], ox: ['Sauerstoffsättigung im Blut. Bänder und Uhren messen das nur grob. Bei Beschwerden zählt ein richtiges Messgerät und ärztlicher Rat.'],
};
const row = (id) => { const S = series(id), m = METRICS[id]; if (!S.length) return ''; const l = S.at(-1), old = Date.now() - l.x > 3 * 864e5; return rw({ i: ICON[id], t: m.n, s: l.k === todayKey() ? 'Heute' : l.k === addDays(todayKey(), -1) ? 'Gestern' : `Zuletzt ${fmtDate(l.x, false)}`, sp: spark(slice(S, 30)), v: m.num(l.y), cls: old ? 'dim-t' : '', a: `data-m="${id}"` }); };
// Schlafphasen als eine Leiste. Reihenfolge und Beschriftung tragen die Bedeutung, nicht nur die Farbe.
const PH = [['deep', 'Tief'], ['core', 'Leicht'], ['rem', 'Traum'], ['awake', 'Wach']];
const night = (n) => { const P = PH.filter(([k]) => n[k]); return html`<div class="he-n"><div class="he-t"><b>${hhmm(clock(n.from))} bis ${hhmm(clock(n.to))} Uhr</b><span>${n.ago ? 'Vorletzte Aufzeichnung' : 'Letzte Nacht'}</span></div>${P.length > 1 ? html`<div class="he-b" role="img" aria-label="${P.map(([k, l]) => `${l} ${hm(n[k])}`).join(', ')}">${P.map(([k]) => html`<i class="ph-${k}" style="flex:${n[k]}"></i>`)}</div><div class="he-l">${P.map(([k, l]) => html`<span><i class="ph-${k}"></i>${l}<b>${hm(n[k])}</b></span>`)}</div>` : ''}</div>`; };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} Minuten` : m < 1440 ? `vor ${Math.round(m / 60)} Stunden` : fmtDate(t, false); };

export function healthPage(el, go) {
  const H = link(), again = () => healthPage(el, go), have = hasHealth(), on = isNative() && H.on;
  if (!have && !on) {
    el.innerHTML = String(html`${head('Gesundheit')}<h1 class="mt">Schlaf, Schritte und Puls an einem Ort</h1><p class="muted" style="line-height:1.5;margin:6px 0 20px">Hol dir die Werte aus Apple Health. Dort landet, was deine Uhr oder dein Band misst, zum Beispiel über Zepp, Garmin oder die Apple Watch.</p>
      ${[['Deine Tagesform stimmt von allein', 'Schlaf, Ruhepuls und Herzvariabilität fließen jeden Morgen ein.'], ['Läufe kommen automatisch', 'Kein Export mehr. Doppelte erkennt die App.'], ['Du siehst Zusammenhänge', 'Zum Beispiel, ob du nach guten Nächten schneller läufst, und wann du ins Bett solltest.'], ['Es bleibt auf deinem iPhone', 'Die App liest nur. Sie schreibt nichts hinein und verschickt nichts.']].map(([t, s]) => html`<div class="insight"><span class="dot lv-ok"></span><span><b>${t}</b><br><span class="muted small">${s}</span></span></div>`)}
      ${isNative() ? html`<button class="btn primary block mt" id="he-on">Mit Apple Health verbinden</button>` : html`<p class="note mt" style="display:block;line-height:1.45">Der direkte Abgleich braucht die iPhone-App. Im Browser kannst du deinen Export aus Apple Health als ZIP einlesen, mit Gewicht, Ruhepuls, Schlaf und Läufen.</p><button class="btn block mt" id="he-imp">Export einlesen</button>`}`);
    back(el, go); const i = $('#he-imp', el); if (i) i.onclick = () => importSheet(again);
    const b = $('#he-on', el); if (b) b.onclick = async () => { b.disabled = true; b.textContent = 'Lese deine Werte …'; const r = await connectHealth(); if (!r) { toast('Apple Health war nicht erreichbar'); again(); return; } toast(r.days || r.acts ? `${r.days} Tage${r.acts ? ` und ${r.acts} ${r.acts === 1 ? 'Einheit' : 'Einheiten'}` : ''} übernommen` : 'Noch keine Werte gefunden', 3200); again(); };
    return;
  }
  const n = nightOf(), bt = bedtime(), I = healthInsights(), S = series('sleep');
  el.innerHTML = String(html`${head('Gesundheit')}<div id="he-hero"></div>${n ? night(n) : ''}
    ${!have ? html`<div class="note mt"><div class="grow"><b>Noch keine Werte</b><p>Schalte in deiner Uhren-App den Abgleich mit Apple Health ein. Bei Zepp: Profil, Drittanbieter, Apple Health. Prüf außerdem in den iPhone-Einstellungen unter Health, ob die App lesen darf.</p></div></div>` : ''}
    ${bt ? html`<h2>Heute Abend</h2>${rw({ i: IC.moon, t: `Um ${hhmm(bt.at)} Uhr ins Bett`, s: bt.step ? 'Eine Stunde früher als sonst, dann Schritt für Schritt' : `Aufstehen ${hhmm(bt.wake)}${bt.extra > 0.1 ? `, ${Math.round(bt.extra * 60)} Minuten zum Aufholen` : ''}`, v: `${String(sleepGoal()).replace('.', SEP())} h`, vs: 'Schlafziel', a: 'id="he-goal"' })}` : ''}
    ${I.length ? html`<h2>Das fällt auf</h2>${I.map((x) => html`<div class="insight"><span class="dot lv-${x.lv}"></span><span><b>${x.t}</b><br><span class="muted small">${x.s}</span></span></div>`)}` : ''}
    ${have ? html`<h2>Alle Werte</h2>${['steps', 'rhr', 'hrv', 'vo2', 'act', 'br', 'ox'].map(row)}` : ''}
    ${on ? html`<h2>Apple Health</h2><div class="group"><div class="li" id="he-sync"><div class="meta"><div class="name">Jetzt abgleichen</div><div class="sub">${H.at ? `Zuletzt ${ago(H.at)}` : 'Noch nie'}</div></div></div><div class="li" id="he-off"><div class="meta"><div class="name">Verbindung trennen</div><div class="sub">Übernommene Werte bleiben</div></div></div></div>` : isNative() ? html`<button class="btn primary block mt" id="he-on2">Mit Apple Health verbinden</button>` : ''}
    <p class="dim small" style="margin:14px 2px 0;line-height:1.45">Verglichen wird nur mit deinen eigenen Werten. Das ersetzt keinen ärztlichen Rat.</p>`);
  back(el, go);
  mountHero($('#he-hero', el), { id: 'schlaf', label: 'Schlaf', pts: S, start: '1M', bars: true, goal: sleepGoal(), num: (y) => hm(y), delta: (a, b) => { const P = slice(S, 7).slice(-7), m = P.reduce((x, p) => x + p.y, 0) / P.length; return { t: `Ø ${hm(m)}` }; }, span: () => 'in den letzten 7 Nächten', info: ABOUT.sleep, empty: 'Nach der zweiten Nacht siehst du hier deinen Verlauf.' });
  $$('[data-m]', el).forEach((b) => b.onclick = () => go('/health/' + b.dataset.m));
  const g = $('#he-goal', el); if (g) g.onclick = () => { const L = [7, 7.5, 8, 8.5, 9]; state.settings.sleepGoal = L[(L.indexOf(sleepGoal()) + 1) % L.length]; save(); again(); toast(`Schlafziel ${String(sleepGoal()).replace('.', SEP())} Stunden`); };
  const s = $('#he-sync', el); if (s) s.onclick = async () => { $('.sub', s).textContent = 'Lese …'; await syncHealth({ force: true }); again(); };
  const o = $('#he-off', el); if (o) o.onclick = async () => { if (await confirmSheet('Verbindung trennen?', 'Neue Werte kommen dann nicht mehr automatisch. Den Zugriff selbst nimmst du in den iPhone-Einstellungen unter Health zurück.', 'Trennen')) { H.on = false; save(); again(); } };
  const c = $('#he-on2', el); if (c) c.onclick = async () => { await connectHealth(); again(); };
}
const BAR = ['sleep', 'steps', 'act']; // Mengen je Tag: Balken statt Linie
export function metricPage(el, id, go) {
  const m = METRICS[id]; if (!m) { go('/health'); return; } const S = series(id), avg = (d) => { const P = S.filter((p) => p.x > Date.now() - d * 864e5); return P.length ? P.reduce((a, p) => a + p.y, 0) / P.length : null; };
  el.innerHTML = String(html`${head(m.n)}<div id="he-hero"></div><div class="stats mt">${[[7, '7 Tage'], [30, '30 Tage'], [365, 'Jahr']].map(([d, l]) => html`<div><b>${avg(d) == null ? '–' : m.num(avg(d))}</b><span>Ø ${l}</span></div>`)}</div>${m.u ? html`<p class="dim small" style="margin:10px 2px 0">${m.u}</p>` : ''}<h2>Was das heißt</h2>${ABOUT[id].map((t) => html`<p class="muted" style="line-height:1.5">${t}</p>`)}`);
  back(el, go); mountHero($('#he-hero', el), { id: 'he-' + id, label: m.n, pts: S, start: '1M', bars: BAR.includes(id), goal: id === 'sleep' ? sleepGoal() : id === 'steps' ? 8000 : null, low: m.up < 0, num: (y) => m.num(y), delta: (_, __, A) => {
    const mean = (L) => L.reduce((a, p) => a + p.y, 0) / L.length; if (BAR.includes(id)) return { t: `Ø ${m.num(mean(A))}`, up: null };
    const n = Math.max(1, Math.min(7, Math.floor(A.length / 2))), d = mean(A.slice(-n)) - mean(A.slice(0, n)); return Math.abs(d) < 0.5 ? { t: 'Unverändert' } : { t: m.num(Math.abs(d)), up: m.up ? d * m.up > 0 : null };
  }, empty: 'Ab dem zweiten Tag siehst du hier eine Kurve.' });
}
// Zeile für „Heute“
export const healthRow = () => {
  const n = nightOf(), st = state.day[todayKey()], s = st && st.steps; if (!hasHealth()) return isNative() && !link().on ? rw({ i: IC.heart, t: 'Gesundheit', s: 'Schlaf, Schritte und Puls aus Apple Health', a: 'data-go="/health"' }) : '';
  return rw({ i: IC.moon, t: 'Schlaf', s: s ? `${s.toLocaleString(LOC())} Schritte heute` : 'Und alle Gesundheitswerte', sp: spark(slice(series('sleep'), 30)), v: n && !n.ago ? hm(n.h) : '–', a: 'data-go="/health"' });
};
