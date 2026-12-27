// Englisch: Jeder Text im Code hat eine Übersetzung, Platzhalter stimmen, eigene Texte bleiben unberührt
import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collect } from '../tools/i18n.mjs';
import { EN, BITS, EX } from '../js/lang/en.js';
import * as I from '../js/i18n.js';
const en = (s) => { I.useLang('en'); const r = I.tr(s); I.useLang('de'); return r; }; I.setDict({ EN, BITS, EX });

test('Jeder sichtbare Text im Code ist übersetzt (sonst: node tools/i18n.mjs)', () => assert.deepEqual([...collect().keys()].filter((k) => !(k in EN)), []));
test('Alle Platzhalter kommen in der Übersetzung vor', () => { const P = (s) => [...new Set(s.match(/\{\d+\}/g) || [])].sort().join(); assert.deepEqual(Object.entries(EN).filter(([k, v]) => P(k) !== P(v)).map(([k]) => k), []); });
test('Kein deutsches Wort in den Übersetzungen', () => assert.deepEqual(Object.values(EN).filter((v) => /[äöüß]/i.test(v.replace(/IndexedDB nicht.*|Schnappschuss fehl.*/, ''))), []));
test('Auf Deutsch ändert sich nichts', () => { I.useLang('de'); assert.equal(I.tr('Noch 73 g Protein'), 'Noch 73 g Protein'); });
test('Zusammengesetzte Texte', () => {
  for (const [a, b] of [['Noch 73 g Protein', '73 g protein to go'], ['Woche 1 von 18 · Grundlage', 'Week 1 of 18 · Base'], ['Quadrizeps und Beinbeuger: genug zum Halten', 'Quads and hamstrings: enough to maintain'], ['Zählt für deine Quest: Quadrizeps aufholen', 'Counts towards your quest: Catch up quads'], ['Platin II', 'Platinum II'], ['6:27 schneller', '6:27 faster'], ['Locker, neunzig Sekunden.', 'Easy, ninety seconds.'], ['3 × 6–8 Wdh., je Seite, schwer', '3 × 6–8 reps, per side, heavy'], ['  Heute\n', '  Today\n']]) assert.equal(en(a), b);
});
test('Eigene Texte bleiben, wie sie sind', () => { for (const t of ['Haferflocken und Skyr', 'Mein geheimer Shake', 'Push neu', 'Skyr mit Omas Marmelade', 'Mara']) assert.equal(en(t), t); });
test('Übungsnamen werden aus Bausteinen übersetzt', () => { const E = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')); const miss = E.filter((e) => e.n !== e.en).flatMap((e) => e.n.split(' – ')).filter((p) => !(p in EX)); assert.deepEqual([...new Set(miss)], []); assert.equal(I.exName('Bankdrücken – Schrägbank – Kurzhantel'), 'Bench press – Incline – Dumbbell'); });
test('Widget-Stand: Texte ja, Kennungen und Farben nein', () => { I.useLang('en'); const o = I.trDeep({ day: '2026-12-27', accent: '#ffbe6b', days: [{ d: '2026-12-27', label: 'Heute', units: [{ icon: 'gym', t: 'Ganzkörper A', s: '7 Übungen', done: false }] }] }); I.useLang('de'); assert.deepEqual(o, { day: '2026-12-27', accent: '#ffbe6b', days: [{ d: '2026-12-27', label: 'Today', units: [{ icon: 'gym', t: 'Full body A', s: '7 exercises', done: false }] }] }); });
test('Jede Laufeinheit ist auf Englisch vollständig, mit und ohne Zieltempo', async () => {
  const { describe, quality } = await import('../js/runplan.js'), { state } = await import('../js/store.js'), bad = [], old = state.run.goal;
  for (const time of [6900, null]) { state.run.goal = { dist: 21097.5, time }; for (const fit of [{ vdot: 38 }, null]) for (const q of ['strides', 'fartlek', 'hill', 'i4x4', 'i6x800', 'i5x1000', 't20', 't2x15', 't3x10', 'rp3x2', 'rp2x4']) { assert.ok(quality(q), q); const d = describe({ id: 'x', q, type: quality(q).type, km: 8 }, fit); for (const t of [...d.steps, d.pace, d.hr, d.why, quality(q).n].filter(Boolean)) if (I.german(en(t))) bad.push(`${q}: ${en(t)}`); } }
  state.run.goal = old; assert.deepEqual(bad, []);
});
