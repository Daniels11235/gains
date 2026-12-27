// Das Plus in der Mitte: alles, was man eintragen kann, an einer Stelle
import { state } from './store.js';
import { $$, html, sheet, toast, fmt } from './util.js';
import { rw, IC } from './ui.js';
import { nextPlan, startWorkout } from './train.js';
import { importSheet, manualSheet } from './runui.js';
import { checkSheet, habitSheet, pauseSheet } from './today.js';
import { quickAdd } from './food.js';
import { currentBW } from './store.js';
import { mod } from './privacy.js';
import { askBodyweight, go } from './app.js';

export function addMenu(again) {
  const p = mod('train') ? nextPlan() : null, active = state.active;
  const A = [
    mod('train') && ['gym', active ? 'Training fortsetzen' : 'Training starten', active ? active.name : p ? p.name : 'Ohne Plan, Übungen spontan wählen', () => (active ? go('/workout') : startWorkout(p ? p.id : null)), IC.gym],
    mod('train') && !active && p && ['free', 'Freies Training', 'Ohne Plan', () => startWorkout(null), IC.plus],
    mod('food') && ['food', 'Essen', 'Suchen, scannen oder Favoriten', () => quickAdd(again), IC.food],
    mod('run') && ['imp', 'Läufe importieren', 'Aus Uhr oder App', () => importSheet(again), IC.imp],
    mod('run') && ['man', 'Lauf oder andere Einheit', 'Von Hand eintragen', () => manualSheet(null, again), IC.run],
    ['bw', 'Gewicht', currentBW() ? `Zuletzt ${fmt(currentBW(), 1)} kg` : 'Noch nicht eingetragen', () => askBodyweight(again), IC.scale],
    mod('day') && ['chk', 'Tages-Check', 'Schlaf, Energie, Muskelkater', () => checkSheet(again), IC.pulse],
    mod('day') && ['hab', 'Gewohnheiten', 'Auswählen und bearbeiten', () => habitSheet(again), IC.check],
    ['pse', 'Pause', 'Krank, verletzt oder im Urlaub', () => pauseSheet(again), IC.pause],
  ].filter(Boolean);
  const s = sheet(html`<div class="pad add-s">${A.map(([k, t, d, , i]) => rw({ i, t, s: d, a: `data-k="${k}"` }))}</div>`);
  $$('[data-k]', s).forEach((b) => b.onclick = () => { const f = A.find((x) => x[0] === b.dataset.k)[3]; s.close(); setTimeout(() => { try { f(); } catch (e) { toast('Das hat nicht geklappt'); throw e; } }, 230); });
}
