// Findet zwei Fehler, die erst beim Antippen auffallen würden: importierte Namen, die es im Modul nicht gibt,
// und Funktionen aus eigenen Modulen, die benutzt, aber nicht importiert werden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../js/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'friends.js');
const src = Object.fromEntries(files.map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));
const exportsOf = (s) => {
  const out = new Set([...s.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([\w$]+)/g)].map((m) => m[1]));
  for (const m of s.matchAll(/export\s+(?:const|let)\s+([^;]*?);/g)) for (const n of m[1].matchAll(/(?:^|,)\s*([\w$]+)\s*=/g)) out.add(n[1]);
  for (const m of s.matchAll(/export\s*\{([^}]*)\}/g)) for (const p of m[1].split(',')) { const n = p.trim().split(/\s+as\s+/).pop(); if (n) out.add(n); }
  return out;
};
const exp = Object.fromEntries(files.map((f) => [f, exportsOf(src[f])]));
const importsOf = (s) => [...s.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+\.js)'/g)].flatMap((m) => m[1].split(',').map((p) => p.trim()).filter(Boolean).map((p) => { const [name, as] = p.split(/\s+as\s+/); return { name, as: as || name, from: m[2] }; }));

test('Jeder importierte Name wird vom Modul auch exportiert', () => {
  const bad = files.flatMap((f) => importsOf(src[f]).filter((i) => exp[i.from] && !exp[i.from].has(i.name)).map((i) => `${f}: ${i.name} aus ${i.from}`));
  assert.deepEqual(bad, []);
});

test('Keine Funktion aus einem anderen Modul wird ohne Import aufgerufen', () => {
  const all = new Map(); for (const f of files) for (const n of exp[f]) if (n.length > 2) all.set(n, f);
  const bad = [];
  for (const f of files) {
    const s = src[f].replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(,])\/\/.*$/gm, '$1');
    const known = new Set(importsOf(s).map((i) => i.as));
    for (const [n, from] of all) {
      if (from === f || known.has(n) || exp[f].has(n)) continue;
      if (f === 'exfig.js' && n === 'normalize') continue; // Befehl der Grafiksprache im Shader
      const esc = n.replace(/\$/g, '\\$');
      if (!new RegExp(`(?<![\\w$.'"\`-])${esc}\\(`).test(s)) continue;
      if (new RegExp(`(?:function\\*?|const|let|var|class)\\s+${esc}\\b|[,{(]\\s*${esc}\\s*[,=})]|(?:const|let)\\s[^;]*\\b${esc}\\s*=|^\\s*(?:async\\s+)?${esc}\\([^)]*\\)\\s*\\{`, 'm').test(s)) continue;
      bad.push(`${f}: ${n}() aus ${from}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('Startbild in index.html und Logo in der App sind gleich', () => {
  const inline = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<svg class="sunart"[^>]*>(.*?)<\/svg>/)[1];
  assert.ok(src['icons.js'].includes(inline));
});
