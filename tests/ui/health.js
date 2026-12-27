// Nachbau der Werte, wie sie die iOS-App aus Apple Health liefert
export function fakeHealth({ days = 90, bad = false, now = Date.now() } = {}) {
  let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; }, key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, D = {}, W = {};
  for (let i = days; i >= 0; i--) {
    const d = new Date(now - i * 864e5), we = [0, 6].includes(d.getDay()), late = bad && i < 8, to = new Date(d); to.setHours(we ? 8 : 6, 30 + Math.round(rnd() * 20), 0, 0);
    const h = Math.round((7.3 + rnd() * 1.4 + (we ? 0.5 : 0) - (late ? 1.6 : 0)) * 100) / 100, aw = 0.35, from = to.getTime() - (h + aw) * 36e5;
    D[key(d)] = { steps: Math.round(8200 + rnd() * 6000), act: Math.round(520 + rnd() * 300), rhr: Math.round(51 + rnd() * 3 + (late ? 6 : 0)), hrv: Math.round((62 + rnd() * 14 - (late ? 16 : 0)) * 10) / 10, br: 14.2 + Math.round(rnd() * 6) / 10, ...(i % 9 === 0 ? { vo2: Math.round((43 + (days - i) / 45) * 10) / 10 } : {}), sl: { h, from, to: to.getTime(), deep: Math.round(h * 18) / 100, rem: Math.round(h * 22) / 100, core: Math.round(h * 60) / 100, awake: aw } };
    if (i % 7 === 0) W[key(d)] = 89 - (days - i) / 60;
  }
  const s = new Date(now - 3 * 864e5); s.setHours(7, 0, 0, 0); const t0 = s.getTime(), points = []; for (let i = 0; i <= 420; i++) points.push([t0 + i * 5000, 140 + Math.round(8 * Math.sin(i / 30)), i * 13.2, null, null, null]);
  return { days: D, weight: W, workouts: [{ sport: 'run', start: t0, dur: 2100, el: 2110, dist: 5540, kcal: 420, hr: 142, hrMax: 161, indoor: false, app: 'Zepp', points }, { sport: 'walk', start: t0 + 9 * 36e5, dur: 1500, el: 1500, dist: 2100, indoor: false, app: 'Zepp' }] };
}
