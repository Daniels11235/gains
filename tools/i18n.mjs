// Sammelt alle sichtbaren deutschen Texte aus dem Code. Grundlage für js/lang/en.js und den Test, der fehlende Übersetzungen meldet.
// Aufruf: node tools/i18n.mjs          zeigt, was noch keine Übersetzung hat
//         node tools/i18n.mjs --all    zeigt alle Texte
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url), NAME = JSON.parse(readFileSync(new URL('tools/name.json', root), 'utf8')).name, SKIP = new Set(['friends.js', 'plantext.js', 'exdata.js', 'formats.js', 'exfig.js', 'i18n.js']);

// Kleiner Zerleger: findet Zeichenketten und Vorlagen, auch verschachtelt. Platzhalter werden zu \u0001
export function literals(src) {
  const out = []; let i = 0, prev = '';
  const str = (q) => { let s = ''; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') { const c = src[i + 1]; if (c === 'u') { s += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16)); i += 6; continue; } s += c === 'n' ? '\n' : c === 't' ? '\t' : c; i += 2; } else s += src[i++]; } i++; return s; };
  const tpl = () => { let s = ''; i++; while (i < src.length && src[i] !== '`') { if (src[i] === '\\') { const c = src[i + 1]; s += c === 'n' ? '\n' : c === 'u' ? String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16)) : c; i += c === 'u' ? 6 : 2; } else if (src[i] === '$' && src[i + 1] === '{') { i += 2; code('}'); s += '\u0001'; } else s += src[i++]; } i++; out.push(s); };
  const code = (end) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i], d = src[i + 1];
      if (end && c === end && !depth) { i++; return; }
      if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && d === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if (c === "'" || c === '"') { const s = str(c); out.push(s); prev = 'x'; continue; }
      if (c === '`') { tpl(); prev = 'x'; continue; }
      if (c === '/' && !/[\w)\]x]/.test(prev)) { i++; let cls = false; while (i < src.length && (cls || src[i] !== '/')) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; } i++; while (/[a-z]/.test(src[i])) i++; prev = 'x'; continue; }
      if (c === '{') depth++; if (c === '}') depth--;
      if (/\s/.test(c)) { if (/\b(return|typeof|case|in|of)$/.test(src.slice(Math.max(0, i - 8), i))) prev = '('; } else prev = c;
      i++;
    }
  };
  code(); return out;
}
// Vorlage → einzelne Textstücke, so wie sie später als Text im Fenster stehen
export function runs(s) {
  const R = [];
  for (const m of s.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]*)"/g)) R.push(m[1]);
  const t = s.replace(/<svg[\s\S]*?<\/svg>/g, '<>').replace(/<style[\s\S]*?<\/style>/g, '<>');
  R.push(...(/<[a-z/!>]/i.test(t) || /="/.test(t) ? t.replace(/^[^<]*?>/, (x) => (/[="]/.test(x) ? '' : x)).split(/<[^>]*>|<[^<]*$/) : [t]).flatMap((x) => x.split('\n')));
  return R.map((x) => x.replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter(Boolean).map((x) => { let n = 0; return x.replace(/\u0001/g, () => `{${n++}}`); });
}
const CODE = /^[a-z0-9_\-./:#[\]=,()>+*~@%{}"'|?&;!^$\\ ]*$/, letters = (s) => s.replace(/\{\d+\}/g, '').replace(/[^A-Za-zÄÖÜäöüß]/g, '');
const GER = /\b(und|oder|der|die|das|den|dem|ein|eine|einen|ist|sind|mit|für|auf|von|bis|nicht|noch|kein|keine|dein|deine|dir|dich|du|zu|zum|zur|im|in|am|an|pro|mehr|heute|gestern|woche|tag|tage|geschafft|übrig|erledigt|gelaufen|geplant)\b/;
export const wanted = (s) => { const L = letters(s); if (L.length < 2 || s === NAME) return false; if (/^[A-ZÄÖÜ ]{5,}$/.test(s.replaceAll(NAME, '')) && / /.test(s.trim())) return true; if (/[äöüÄÖÜß]/.test(s)) return !/^[\w-]+\.(png|js)/.test(s); if (/^(M|m)\d|^\{?\d*\}?(px|em|ms|vh)|rgba?\(|var\(--|translate|^[.#][\w-]+|querySelector|^https?:|^[\w-]+\/[\w-]+$|^image|^data:|font|system-ui|sans-serif/.test(s)) return false; if (CODE.test(s)) return GER.test(s) && / /.test(s); return /[A-ZÄÖÜ][a-zäöüß]/.test(s) && !/^[A-Z][a-z]+([A-Z][a-z]+)+$/.test(s) && !/^[A-Za-z]+(_[A-Za-z-]+)+$/.test(s); };
export function collect() {
  const M = new Map();
  for (const f of readdirSync(new URL('js/', root)).filter((x) => x.endsWith('.js') && !SKIP.has(x))) for (const l of literals(readFileSync(new URL('js/' + f, root), 'utf8'))) for (const r of runs(l)) if (wanted(r)) { if (!M.has(r)) M.set(r, new Set()); M.get(r).add(f); }
  return M;
}
if (process.argv[1] && process.argv[1].endsWith('i18n.mjs')) {
  const M = collect(); let have = {}; try { have = (await import('../js/lang/en.js')).EN; } catch { /* noch keine Übersetzung */ }
  const L = [...M].filter(([k]) => process.argv.includes('--all') || !(k in have)); for (const [k, f] of L) console.log(`${[...f][0].replace('.js', '')}\t${k}`); console.error(`${M.size} Texte, ${L.length} ${process.argv.includes('--all') ? 'gezeigt' : 'ohne Übersetzung'}`);
}
