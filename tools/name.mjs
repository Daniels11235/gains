// Gibt der App einen neuen Namen. Aufruf: node tools/name.mjs "Neuer Name"
// Geändert wird nur, was man sieht. Speichernamen, Adresse und Kennungen bleiben, damit Daten und Backups weiter funktionieren.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const neu = (process.argv[2] || '').trim(), root = new URL('../', import.meta.url), P = (f) => new URL(f, root);
if (!/^[\p{L}\p{N}][\p{L}\p{N} &+.-]{1,23}$/u.test(neu)) { console.error('Bitte einen Namen mit 2 bis 24 Zeichen angeben, zum Beispiel: node tools/name.mjs "Ironlap"'); process.exit(1); }
const conf = P('tools/name.json'), alt = JSON.parse(readFileSync(conf, 'utf8')).name; if (alt === neu) { console.log(`Heißt schon ${neu}.`); process.exit(0); }
const esc = alt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Nicht anfassen: window.FORM, FORM_NATIVE, FORM.app, FORM.xcodeproj und Klassen- oder Zielnamen
const re = new RegExp(`(?<![\\w.$/])${esc}(?![\\w]|\\.(?:app|xcodeproj|state|save)\\b)`, 'g');
const files = [...readdirSync(P('js/')).filter((f) => f.endsWith('.js') && f !== 'friends.js').map((f) => 'js/' + f), 'js/lang/en.js', 'index.html', 'manifest.webmanifest', 'README.md', 'ios/Widgets/HomeWidgets.swift', 'tests/ui/run.mjs'];
let n = 0; for (const f of files) { const s = readFileSync(P(f), 'utf8'), t = s.replace(re, () => { n++; return neu; }); if (t !== s) writeFileSync(P(f), t); }
const x = P('ios/FORM.xcodeproj/project.pbxproj'), s = readFileSync(x, 'utf8'), t = s.replace(/APP_NAME = (?:"[^"]*"|[^;]+);/g, `APP_NAME = ${JSON.stringify(neu)};`); writeFileSync(x, t);
writeFileSync(conf, JSON.stringify({ name: neu }) + '\n'); console.log(`${alt} heißt jetzt ${neu}, ${n} Stellen geändert. Danach: node --test tests/`);
