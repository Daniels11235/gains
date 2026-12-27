// Zeichnet Logo, App-Symbole und Startbilder neu. Aufruf: node tools/icons.mjs
// Das Zeichen: Eine Hantelscheibe geht als Sonne über der Laufbahn auf. Es enthält keinen Namen.
import { writeFileSync, mkdirSync } from 'node:fs';
import { open } from '../tests/ui/drive.mjs';
const root = new URL('../', import.meta.url).pathname;

const COLORS = {
  klar: { s: ['#0b0e15', '#1f2738'], rim: '#ffffff', p: '#e3e8f3', cut: '#161c2a', t: ['#1a2130', '#131824', '#0c1018'], l: '#9db8ff' },
  navy: { s: ['#0a1433', '#23418f'], rim: '#ffcb82', p: '#ffa93f', cut: '#19316f', t: ['#13245a', '#0e1b45', '#0a1435'], l: '#ffffff' },
  dunkel: { s: ['#060b1c', '#142858'], rim: '#ffc779', p: '#f79f36', cut: '#0f2150', t: ['#0e1b45', '#0a1434', '#070e26'], l: '#dfe6fb' },
  schlicht: { s: ['#08080a', '#1b1b20'], rim: '#ffffff', p: '#d9d9de', cut: '#141418', t: ['#1d1d22', '#141418', '#0c0c0f'], l: '#ffffff' },
  hell: { s: ['#fdfaf3', '#f1e7d5'], rim: '#ff8a5c', p: '#ff6533', cut: '#f6eee0', t: ['#1a2d69', '#142252', '#0e193f'], l: '#fdfaf3' },
  grau: { s: ['#000000', '#000000'], rim: '#ffffff', p: '#c4c4c4', cut: '#000000', t: ['#2b2b2b', '#1c1c1c', '#101010'], l: '#ffffff' }, // iOS färbt dieses selbst ein
};
export function mark(c, id = 'sky') {
  const cx = 570, cy = 460, r = 340, R = 860, tops = [690, 816, 942], C = (k, f) => `<circle cx="${cx}" cy="${cy}" r="${(r * k).toFixed(1)}" fill="${f}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.s[0]}"/><stop offset="1" stop-color="${c.s[1]}"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#${id})"/>${C(1, c.rim)}${C(0.85, c.p)}${C(0.33, c.rim)}${C(0.15, c.cut)}<g transform="rotate(-26 512 690)">${tops.map((y, i) => `<circle cx="512" cy="${y + R}" r="${R}" fill="${c.t[i]}" stroke="${c.l}" stroke-width="24"/>`).join('')}</g></svg>`;
}

const a = await open({ width: 1024, height: 1024 });
const png = async (html, w, h, scale, path, alpha = false) => {
  await a.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  await a.ev(`document.open();document.write(${JSON.stringify(`<body style="margin:0;overflow:hidden">${html}</body>`)});document.close();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
  const r = await a.send('Page.captureScreenshot', { format: 'png' }); mkdirSync(path.replace(/\/[^/]*$/, ''), { recursive: true }); writeFileSync(path, Buffer.from(r.data, 'base64'));
};
const icon = (name, px, path) => png(mark(COLORS[name]).replace('<svg ', `<svg style="display:block;width:${px}px;height:${px}px" `), px, px, 1, path);

writeFileSync(root + 'icons/logo.svg', mark(COLORS.klar));
for (const [f, px] of [['icon-512', 512], ['icon-192', 192], ['icon-maskable', 512], ['apple-touch-icon', 180]]) await icon('klar', px, `${root}icons/${f}.png`);
for (const n of ['klar', 'navy', 'schlicht', 'hell']) await icon(n, 192, `${root}icons/wahl-${n}.png`);
const assets = root + 'ios/App/Assets.xcassets/', info = { author: 'xcode', version: 1 };
for (const [set, n] of [['AppIcon', 'klar'], ['Sonne', 'navy'], ['Schlicht', 'schlicht'], ['Hell', 'hell']]) {
  const dir = `${assets}${set}.appiconset/`, base = { idiom: 'universal', platform: 'ios', size: '1024x1024' }, L = [{ ...base, filename: 'icon-1024.png' }];
  await icon(n, 1024, dir + 'icon-1024.png');
  if (n === 'klar') { await icon('klar', 1024, dir + 'dunkel-1024.png'); L.push({ ...base, filename: 'dunkel-1024.png', appearances: [{ appearance: 'luminosity', value: 'dark' }] }); }
  await icon('grau', 1024, dir + 'grau-1024.png'); L.push({ ...base, filename: 'grau-1024.png', appearances: [{ appearance: 'luminosity', value: 'tinted' }] });
  writeFileSync(dir + 'Contents.json', JSON.stringify({ images: L, info }, null, 1));
}
// Startbilder: ruhiges Fastschwarz, damit beim Öffnen nichts aufblitzt. Danach übernimmt der Sonnenaufgang der App.
for (const [w, h, s] of [[320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [420, 912, 3], [440, 956, 3]]) await png('<div style="position:fixed;inset:0;background:#0b0e15"></div>', w, h, s, `${root}icons/start/${w}x${h}@${s}.png`);
await a.close(); console.log('Icons fertig');
