// Backup: sichern über das Teilen-Menü (z. B. iCloud Drive), einspielen mit Vorschau, Erinnerung in der App.
import { LOC, SEP } from './i18n.js';
import { state, save, buildBackup, shareBackup, readBackup, applyBackup } from './store.js';
import { encrypt, decrypt, askPassword } from './privacy.js';
import { $, $$, html, raw, toast, sheet, fmtDate, keyToDate } from './util.js';

const DAY = 864e5;
export const EVERY = [[7, '7 Tage'], [14, '14 Tage'], [30, '30 Tage'], [0, 'Aus']];
const real = (s = state) => (s.workouts || []).filter((w) => !w.baseline);
const n = (v, one, many) => `${v} ${v === 1 ? one : many}`;

// ---------- Erinnerung (reine Logik) ----------
// Was ist seit dem letzten Backup dazugekommen, und ist es Zeit für ein neues?
export function backupStatus(now = Date.now()) {
  const b = state.backup || {}, last = b.last || 0;
  const W = real().filter((w) => (w.end || w.start) > last);
  const food = Object.keys(state.food.log).filter((k) => state.food.log[k].length && keyToDate(k).getTime() + DAY > last);
  const runs = (state.activities || []).filter((a) => a.start > last), days2 = Object.keys(state.day || {}).filter((k) => keyToDate(k).getTime() + DAY > last);
  const news = W.length + food.length + runs.length + days2.length;
  const firsts = [...W.map((w) => w.start), ...runs.map((a) => a.start), ...days2.map((k) => keyToDate(k).getTime()), ...food.map((k) => keyToDate(k).getTime())];
  const ref = last || (firsts.length ? Math.min(...firsts) : now); // noch nie gesichert: ab dem ersten Eintrag zählen
  const days = Math.floor((now - ref) / DAY);
  const every = b.every ?? 7;
  // Nach den ersten drei Trainings lohnt sich das erste Backup schon vor Ablauf der Frist
  const due = every > 0 && news > 0 && (b.snooze || 0) <= now && (days >= every || (!last && W.length + runs.length >= 3));
  return { last, days, news, workouts: W.length, foodDays: food.length, runs: runs.length, every, due };
}
export function backupLabel(now = Date.now()) {
  const s = backupStatus(now);
  if (!s.last) return s.news ? 'Noch nie gesichert' : 'Noch nichts zu sichern';
  const d = Math.floor((now - s.last) / DAY);
  return `Zuletzt ${d === 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`}${s.workouts ? `, seitdem ${n(s.workouts, 'Training', 'Trainings')}` : ''}`;
}

export function backupCard() {
  const s = backupStatus();
  if (!s.due) return '';
  const parts = [s.workouts ? n(s.workouts, 'Training', 'Trainings') : '', s.runs ? n(s.runs, 'Lauf', 'Läufe') : '', s.foodDays ? n(s.foodDays, 'Tag Ernährung', 'Tage Ernährung') : ''].filter(Boolean);
  const what = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}` : parts[0] || n(s.news, 'neuer Eintrag', 'neue Einträge');
  return html`<div class="card bk-card" id="bk-card"><b>Zeit für ein Backup</b>
    <p class="muted small">${what} ${s.news === 1 ? 'liegt' : 'liegen'} nur auf diesem iPhone. ${s.last ? `Dein letztes Backup ist ${n(s.days, 'Tag', 'Tage')} alt.` : 'Du hast noch nie gesichert.'}</p>
    <div class="row gap"><button class="btn primary small grow" id="bk-now">Jetzt sichern</button><button class="btn small" id="bk-later">Später</button></div></div>`;
}
export function bindBackupCard(root, after) {
  const now = $('#bk-now', root); if (!now) return;
  now.onclick = () => backupSheet(after);
  $('#bk-later', root).onclick = () => { state.backup = { ...state.backup, snooze: Date.now() + 2 * DAY }; save(); $('#bk-card', root).remove(); toast('Ich erinnere dich in 2 Tagen wieder'); };
}

// ---------- Sichern ----------
// iOS öffnet das Teilen-Menü nur direkt nach einem Tipp. Deshalb wird die Datei erst fertig gebaut
// und danach mit einem eigenen Tipp geteilt.
export function backupSheet(after) {
  let mode = (state.backup || {}).enc === false ? 'plain' : 'enc', file = null, run = 0;
  const s = sheet(html`<div class="pad"><h3>Backup sichern</h3>
    <p class="muted small">Enthält alles: Trainings, Läufe, Pläne, Ernährung, Alltag, Gewicht und Fotos.</p>
    <div class="seg" id="bx-mode"><button data-v="enc">Mit Passwort</button><button data-v="plain">Ohne Passwort</button></div>
    <div id="bx-body" class="mt"></div></div>`, { onClose: () => { run++; after && after(); } });
  const body = $('#bx-body', s);
  const size = () => (file.size > 1e6 ? `${(file.size / 1e6).toFixed(1).replace('.', SEP())} MB` : `${Math.max(1, Math.round(file.size / 1e3))} KB`);

  const ready = () => {
    body.innerHTML = String(html`<div class="tip up" style="margin:0 0 14px"><span><b>Datei ist fertig</b> (${size()}). Tipp auf Sichern, dann auf <b>In Dateien sichern</b> und wähl einen Ordner in <b>iCloud Drive</b>.</span></div>
      <button class="btn primary block" id="bx-go">Sichern</button>
      <p class="dim tiny mt" id="bx-msg" role="status">${mode === 'enc' ? 'Ohne dein Passwort kann niemand die Datei öffnen, auch Zenit nicht. Merk es dir gut.' : 'Ohne Passwort kann jeder die Datei lesen, der an sie herankommt, auch deine Fotos.'}</p>`);
    $('#bx-go', body).onclick = async () => {
      let r;
      try { r = await shareBackup(file); } catch { $('#bx-msg', body).textContent = 'Das hat nicht geklappt. Bitte probier es noch einmal.'; return; }
      if (r === 'abort') { $('#bx-msg', body).textContent = 'Abgebrochen, noch nicht gesichert.'; return; }
      state.backup = { ...state.backup, last: Date.now(), snooze: 0, enc: mode === 'enc' };
      save();
      s.close();
      toast(r === 'shared' ? 'Backup gesichert' : 'Backup heruntergeladen. Leg es in iCloud Drive ab.', 3000);
    };
  };
  const draw = async () => {
    const my = ++run; file = null;
    $$('#bx-mode button', s).forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    if (mode === 'plain') {
      body.innerHTML = '<div class="empty small">Datei wird vorbereitet …</div>';
      const f = await buildBackup();
      if (my !== run) return;
      file = f; ready(); return;
    }
    body.innerHTML = String(html`<div class="field"><input class="inp" type="password" id="bx-1" placeholder="Passwort, mindestens 8 Zeichen" autocomplete="new-password"></div>
      <div class="field"><input class="inp" type="password" id="bx-2" placeholder="Passwort wiederholen" autocomplete="new-password"></div>
      <button class="btn primary block" id="bx-enc">Verschlüsseln</button>
      <p class="dim tiny mt">Verschlüsselt mit AES-256 auf deinem iPhone. Das Passwort wird nirgends gespeichert.</p>`);
    $('#bx-enc', body).onclick = async (ev) => {
      const a = $('#bx-1', body).value;
      if (a.length < 8) { toast('Mindestens 8 Zeichen'); return; }
      if (a !== $('#bx-2', body).value) { toast('Passwörter stimmen nicht überein'); return; }
      ev.currentTarget.disabled = true; ev.currentTarget.textContent = 'Verschlüssle …';
      try {
        const f = await buildBackup(async (t) => JSON.stringify(await encrypt(t, a)));
        if (my !== run) return;
        file = f; ready();
      } catch { if (my === run) { toast('Verschlüsseln hat nicht geklappt'); draw(); } }
    };
  };
  $$('#bx-mode button', s).forEach((b) => b.onclick = () => { if (b.dataset.v !== mode) { mode = b.dataset.v; draw(); } });
  draw();
}

// ---------- Einspielen ----------
// Zeigt erst, was drin ist und was verloren ginge. Ersetzt wird nur nach Bestätigung.
export async function restoreFlow(file, after) {
  let bk;
  try {
    bk = await readBackup(file, async (obj) => {
      const pw = await askPassword('Backup-Passwort', { hint: 'Dieses Backup ist verschlüsselt.' });
      if (!pw) throw new Error('Abgebrochen');
      return decrypt(obj, pw);
    });
  } catch (e) { toast(e.message, 3500); return; }
  const i = bk.info, ids = new Set(bk.state.workouts.map((w) => w.id));
  const lost = real().filter((w) => !ids.has(w.id)), rids = new Set((bk.state.activities || []).map((a) => a.id)), lostR = state.activities.filter((a) => !rids.has(a.id));
  const s = sheet(html`<div class="pad"><h3>Backup einspielen?</h3>
    <p class="muted small">${i.exported ? `Gesichert am ${fmtDate(i.exported)}, ${new Date(i.exported).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' })} Uhr.` : 'Ohne Datum.'}</p>
    <div class="stats" style="background:var(--graphite)"><div><b>${i.workouts}</b><span>${i.workouts === 1 ? 'Training' : 'Trainings'}</span></div><div><b>${i.runs}</b><span>${i.runs === 1 ? 'Lauf' : 'Läufe'}</span></div><div><b>${i.foodDays}</b><span>${i.foodDays === 1 ? 'Tag Ernährung' : 'Tage Ernährung'}</span></div></div>
    ${lost.length ? html`<div class="tip down" style="margin:14px 0 0"><span><b>Achtung:</b> ${n(lost.length, 'Training auf diesem iPhone fehlt', 'Trainings auf diesem iPhone fehlen')} im Backup, zuletzt vom ${fmtDate(lost.at(-1).start)}.</span></div>` : ''}
    ${lostR.length ? html`<div class="tip down" style="margin:14px 0 0"><span><b>Achtung:</b> ${n(lostR.length, 'Lauf auf diesem iPhone fehlt', 'Läufe auf diesem iPhone fehlen')} im Backup.</span></div>` : ''}
    <p class="dim small mt">Das Backup ersetzt die Daten auf diesem iPhone. Dein jetziger Stand bleibt unter „Frühere Stände“ erhalten.</p>
    <button class="btn primary block mt" id="rs-ok">Daten ersetzen</button>
    <button class="btn ghost block" data-close>Abbrechen</button></div>`);
  $('#rs-ok', s).onclick = async (ev) => {
    ev.currentTarget.disabled = true;
    try { await applyBackup(bk); } catch (e) { s.close(); toast(`Nichts geändert: ${e.message}`, 4000); return; }
    s.close(); await after(); toast('Backup eingespielt');
  };
}

export const everySeg = () => raw(EVERY.map(([v, l]) => `<button data-v="${v}" class="${((state.backup || {}).every ?? 7) === v ? 'on' : ''}">${l}</button>`).join(''));
