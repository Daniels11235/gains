// Trainingsdateien lesen: FIT, GPX, TCX, CSV (Garmin, Strava, Zepp und andere), Apple Health, dazu ZIP und GZ.
// Reine Logik ohne Oberfläche und ohne Bibliotheken. Alles läuft auf dem Gerät, nichts wird hochgeladen.
// Ergebnis ist je Training ein Rohsatz: { sport, start, name, indoor, src, points, laps, sum }
//   points: { t (ms), lat, lon, ele, hr, cad, d (Meter seit Start) } · sum: { dist, dur, el, up, hr, hrMax, cad, kcal }

const td = new TextDecoder();
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };

// ---------- Sportart ----------
// 'gym' wird beim Import übersprungen, weil Krafttraining in der App selbst eingetragen wird
export function sportOf(s) {
  const t = String(s ?? '').toLowerCase();
  if (!t) return null;
  if (/strength|kraft|weight|gym|functional|core|crossfit|hiit/.test(t)) return 'gym';
  if (/run|lauf|jog|treadmill|trail/.test(t)) return 'run';
  if (/hik|wander|mountaineer/.test(t)) return 'hike';
  if (/walk|gehen|spazier|geh/.test(t)) return 'walk';
  if (/cycl|bik|ride|rad|fahr|velo|mtb|gravel/.test(t)) return 'ride';
  if (/swim|schwimm/.test(t)) return 'swim';
  return 'other';
}
const isIndoor = (s) => /treadmill|indoor|laufband|virtual|heimtrainer/i.test(String(s ?? ''));

// ---------- Kleiner XML-Leser ----------
const unx = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(?:lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m) => {
  const k = m.slice(1, -1).toLowerCase();
  if (k[0] === '#') return String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1));
  return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[k];
});
const attrs = (s) => { const o = {}; for (const m of s.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = unx(m[2] ?? m[3]); return o; };
const reCache = {};
const tag = (xml, name) => {
  const re = (reCache[name] ||= new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>((?:<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|[^<])*)<`, 'i'));
  const m = xml.match(re);
  return m ? unx(m[1]).trim() || null : null;
};
const tagN = (xml, name) => n(tag(xml, name));
const time = (s) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : null; };

// ---------- GPX ----------
export function parseGPX(xml) {
  const out = [];
  const head = xml.slice(0, 1500);
  const src = /strava/i.test(head) ? 'Strava' : /garmin/i.test(head) ? 'Garmin' : /komoot/i.test(head) ? 'komoot' : /zepp|amazfit|huami/i.test(head) ? 'Zepp' : 'GPX';
  for (const [, trk] of xml.matchAll(/<trk(?:\s[^>]*)?>([\s\S]*?)<\/trk>/gi)) {
    const points = [];
    for (const m of trk.matchAll(/<trkpt\s([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/gi)) {
      const a = attrs(m[1]), b = m[2] || '', t = time(tag(b, 'time'));
      if (t == null) continue;
      points.push({ t, lat: n(a.lat), lon: n(a.lon), ele: tagN(b, 'ele'), hr: tagN(b, 'hr') ?? tagN(b, 'heartrate'), cad: tagN(b, 'cad') ?? tagN(b, 'cadence'), d: null });
    }
    if (points.length < 2) continue;
    const before = trk.split(/<trkseg/i)[0], type = tag(before, 'type');
    // Strava schreibt teils Zahlen: 9 = Lauf, 1 = Rad, 4 = Wandern, 10 = Gehen
    const sport = { 9: 'run', 1: 'ride', 4: 'hike', 10: 'walk' }[type] || sportOf(type) || sportOf((tag(before, 'name') || '').match(/lauf|run|jog|ride|radfahr|walk|hike|wander/i)?.[0]);
    out.push({ sport, start: points[0].t, name: tag(before, 'name'), indoor: isIndoor(type), src, points, laps: [], sum: {} });
  }
  if (!out.length) throw new Error(/<rte|<trkpt|<wpt/i.test(xml) ? 'Nur eine geplante Route ohne Zeiten, kein Training' : 'Kein Training in der GPX-Datei');
  return out;
}

// ---------- TCX ----------
export function parseTCX(xml) {
  const out = [];
  for (const m of xml.matchAll(/<Activity\s([^>]*)>([\s\S]*?)<\/Activity>/gi)) {
    const sp = attrs(m[1]).Sport, body = m[2], points = [], laps = [];
    for (const l of body.matchAll(/<Lap\s?([^>]*)>([\s\S]*?)<\/Lap>/gi)) {
      const h = l[2].split(/<Track[\s>]/i)[0], hrOf = (k) => n((h.match(new RegExp(`<${k}[^>]*>\\s*<Value>([\\d.]+)`, 'i')) || [])[1]);
      laps.push({ t: time(attrs(l[1]).StartTime), dur: tagN(h, 'TotalTimeSeconds'), dist: tagN(h, 'DistanceMeters'), kcal: tagN(h, 'Calories'), hr: hrOf('AverageHeartRateBpm'), hrMax: hrOf('MaximumHeartRateBpm'), rest: /<Intensity>Resting/i.test(h) });
      for (const p of l[2].matchAll(/<Trackpoint[^>]*>([\s\S]*?)<\/Trackpoint>/gi)) {
        const b = p[1], t = time(tag(b, 'Time'));
        if (t == null) continue;
        points.push({ t, lat: tagN(b, 'LatitudeDegrees'), lon: tagN(b, 'LongitudeDegrees'), ele: tagN(b, 'AltitudeMeters'), hr: n((b.match(/<HeartRateBpm[^>]*>\s*<Value>([\d.]+)/i) || [])[1]), cad: tagN(b, 'RunCadence') ?? tagN(b, 'Cadence'), d: tagN(b, 'DistanceMeters') });
      }
    }
    const add = (k) => laps.reduce((a, l) => a + (l[k] || 0), 0) || null;
    const start = time(tag(body, 'Id')) ?? (laps[0] || {}).t ?? (points[0] || {}).t;
    if (start == null || (!points.length && !add('dur'))) continue;
    out.push({ sport: sportOf(sp) === 'other' ? null : sportOf(sp), start, name: null, indoor: points.length > 0 && !points.some((p) => p.lat != null), src: 'TCX', points, laps, sum: { dist: add('dist'), dur: add('dur'), kcal: add('kcal') } });
  }
  if (!out.length) throw new Error('Kein Training in der TCX-Datei');
  return out;
}

// ---------- FIT (Garmin, Zepp, Coros, Suunto, Wahoo, Polar) ----------
const FIT_EPOCH = 631065600;
const FIT_TYPES = {
  0x00: ['Uint8', 1, 0xff], 0x01: ['Int8', 1, 0x7f], 0x02: ['Uint8', 1, 0xff], 0x83: ['Int16', 2, 0x7fff], 0x84: ['Uint16', 2, 0xffff],
  0x85: ['Int32', 4, 0x7fffffff], 0x86: ['Uint32', 4, 0xffffffff], 0x88: ['Float32', 4, null], 0x89: ['Float64', 8, null],
  0x0a: ['Uint8', 1, 0], 0x8b: ['Uint16', 2, 0], 0x8c: ['Uint32', 4, 0], 0x0d: ['Uint8', 1, 0xff],
};
const FIT_SPORT = { 1: 'run', 2: 'ride', 5: 'swim', 10: 'gym', 11: 'walk', 17: 'hike' };
const FIT_MSG = new Set([18, 19, 20]); // Einheit, Runde, Messpunkt
export function parseFIT(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const sessions = [], laps = [], recs = [];
  let p = 0, ok = false;
  while (p + 12 <= buf.length && td.decode(buf.subarray(p + 8, p + 12)) === '.FIT') { // mehrere FIT-Teile hintereinander sind erlaubt
    ok = true;
    const end = Math.min(p + buf[p] + dv.getUint32(p + 4, true), buf.length);
    const defs = {};
    let i = p + buf[p], last = 0;
    try {
      while (i < end) {
        const h = buf[i++];
        if (!(h & 0x80) && (h & 0x40)) { // Definition
          const le = buf[i + 1] === 0, gm = dv.getUint16(i + 2, le), cnt = buf[i + 4], f = [];
          i += 5;
          let size = 0;
          for (let k = 0; k < cnt; k++, i += 3) { f.push([buf[i], buf[i + 1], buf[i + 2], size]); size += buf[i + 1]; }
          if (h & 0x20) { const dn = buf[i++]; for (let k = 0; k < dn; k++, i += 3) size += buf[i + 1]; }
          defs[h & 0x0f] = { le, gm, f, size };
          continue;
        }
        const def = defs[h & 0x80 ? (h >> 5) & 3 : h & 0x0f];
        if (!def) throw new Error('FIT-Datei beschädigt');
        const o = {};
        if (h & 0x80) { const off = h & 0x1f; last += (off - (last & 0x1f) + 32) % 32; o[253] = last; }
        if (FIT_MSG.has(def.gm) || def.f.some((x) => x[0] === 253)) {
          for (const [num, size, type, at] of def.f) {
            const T = FIT_TYPES[type];
            if (!T || size < T[1] || i + at + T[1] > buf.length) continue;
            const v = dv['get' + T[0]](i + at, def.le);
            if (T[2] !== null ? v !== T[2] : Number.isFinite(v)) o[num] = v;
          }
          if (o[253] != null) last = o[253];
          if (def.gm === 18) sessions.push(o); else if (def.gm === 19) laps.push(o); else if (def.gm === 20) recs.push(o);
        }
        i += def.size;
      }
    } catch (e) { if (!recs.length && !sessions.length) throw new Error('FIT-Datei beschädigt'); } // abgebrochene Aufnahme: nehmen, was da ist
    p = end + 2;
  }
  if (!ok) throw new Error('Keine FIT-Datei');
  const ts = (v) => (v == null ? null : (v + FIT_EPOCH) * 1000), div = (v, d) => (v == null ? null : v / d);
  const semi = (v) => (v == null ? null : v * (180 / 2 ** 31));
  const alt = (o, big, small) => (o[big] != null ? o[big] / 5 - 500 : o[small] != null ? o[small] / 5 - 500 : null);
  const points = recs.filter((r) => r[253] != null).map((r) => ({ t: ts(r[253]), lat: semi(r[0]), lon: semi(r[1]), ele: alt(r, 78, 2), hr: r[3] || null, cad: r[4] ?? null, d: div(r[5], 100) }));
  const L = laps.map((l) => ({ t: ts(l[2]), dur: div(l[8] ?? l[7], 1000), dist: div(l[9], 100), kcal: l[11] ?? null, hr: l[15] ?? null, hrMax: l[16] ?? null, rest: l[23] === 1 }));
  if (!sessions.length) {
    if (points.length < 2) throw new Error('Kein Training in der FIT-Datei');
    return [{ sport: null, start: points[0].t, name: null, indoor: false, src: 'FIT', points, laps: L, sum: {} }];
  }
  return sessions.map((s) => {
    const start = ts(s[2]) ?? ts(s[253]), el = div(s[7], 1000), to = start + (el || 0) * 1000 + 5000;
    const mine = (x) => sessions.length === 1 || (x.t >= start - 1000 && x.t <= to);
    return {
      sport: FIT_SPORT[s[5]] || (s[5] === 4 ? (s[6] === 1 ? 'run' : 'gym') : s[5] == null || s[5] === 0 ? null : 'other'),
      start, name: null, indoor: s[6] === 1 || s[6] === 45, src: 'FIT', points: points.filter(mine), laps: L.filter(mine),
      sum: { dist: div(s[9], 100), dur: div(s[8] ?? s[7], 1000), el, up: s[22] ?? null, hr: s[16] ?? null, hrMax: s[17] ?? null, cad: s[18] ?? null, kcal: s[11] ?? null },
    };
  });
}

// ---------- CSV ----------
export function csvRows(text) {
  const t = text.replace(/^\uFEFF/, ''), first = t.slice(0, t.search(/\r?\n|$/));
  const cnt = (c) => first.split(c).length, sep = [',', ';', '\t'].sort((a, b) => cnt(b) - cnt(a))[0];
  const rows = [[]];
  let cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { rows.at(-1).push(cur); cur = ''; }
    else if (c === '\n') { rows.at(-1).push(cur.replace(/\r$/, '')); cur = ''; rows.push([]); }
    else cur += c;
  }
  if (cur || rows.at(-1).length) rows.at(-1).push(cur);
  return { sep, rows: rows.filter((r) => r.length > 1) };
}
const COLS = {
  date: ['activitydate', 'datumderaktivität', 'aktivitätsdatum', 'starttime', 'startzeit', 'startdate', 'startdatum', 'date', 'datum', 'beginn', 'start'],
  type: ['activitytype', 'aktivitätstyp', 'aktivitätsart', 'sporttype', 'sportart', 'sport', 'type', 'typ'],
  name: ['activityname', 'namederaktivität', 'aktivitätsname', 'title', 'titel', 'name', 'bezeichnung'],
  dist: ['distance', 'distanz', 'strecke', 'entfernung', 'distancekm', 'distanzkm', 'streckekm', 'distancem', 'distanzm', 'totaldistance'],
  move: ['movingtime', 'bewegungszeit', 'inbewegungszeit', 'zeitinbewegung'],
  dur: ['time', 'zeit', 'dauer', 'duration', 'totaltime', 'gesamtzeit', 'sporttimes', 'elapsedtime', 'verstrichenezeit'],
  el: ['elapsedtime', 'verstrichenezeit'],
  hr: ['avghr', 'averageheartrate', 'avgheartrate', 'averagehr', 'durchschnittlicheherzfrequenz', 'øherzfrequenz', 'øhf', 'durchschnittlichehf', 'durchschnherzfrequenz', 'heartrate', 'puls', 'herzfrequenz'],
  hrMax: ['maxhr', 'maxheartrate', 'maximaleherzfrequenz', 'maxherzfrequenz', 'maxhf', 'maximalehf'],
  kcal: ['calories', 'kalorien', 'calorieskcal', 'kalorienkcal', 'kcal'],
  up: ['totalascent', 'elevationgain', 'elevgain', 'anstieggesamt', 'gesamtanstieg', 'gesamterhöhengewinn', 'höhenzunahme', 'höhengewinn', 'höhenmeter', 'positiverhöhenunterschied', 'ascent', 'anstieg'],
  cad: ['avgruncadence', 'averagecadence', 'øschrittfrequenzlaufen', 'øschrittfrequenz', 'durchschnittlicheschrittfrequenz', 'durchschnittlicheschrittfrequenzlaufen'],
};
const norm = (h) => h.toLowerCase().replace(/[^a-zäöüßø]/g, '');
// "1:02:03", "32:10,5", "1 h 2 min 3 s" oder reine Sekunden
export function parseDur(s) {
  const t = String(s ?? '').trim();
  if (!t || /^-+$/.test(t)) return null;
  if (t.includes(':')) return t.replace(',', '.').split(':').reduce((a, x) => a * 60 + (parseFloat(x) || 0), 0) || null;
  const u = [...t.matchAll(/([\d.,]+)\s*(h|std|min|m|s|sek)/gi)];
  if (u.length) return u.reduce((a, m) => a + parseFloat(m[1].replace(',', '.')) * (/^h|^std/i.test(m[2]) ? 3600 : /^m/i.test(m[2]) ? 60 : 1), 0);
  return n(t.replace(',', '.'));
}
export function parseNum(s, de) {
  const t = String(s ?? '').replace(/[^\d.,-]/g, '');
  if (!/\d/.test(t)) return null;
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) return n(c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  if (c >= 0) return n(!de && /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'));
  if (d >= 0 && de && /^-?\d{1,3}(\.\d{3})+$/.test(t)) return n(t.replace(/\./g, ''));
  return n(t);
}
const MONTHS = { jan: 0, feb: 1, mär: 2, mar: 2, mrz: 2, apr: 3, mai: 4, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, dez: 11, dec: 11 };
export function parseDate(s, utc = false) {
  const t = String(s ?? '').trim();
  if (/^\d{13}$/.test(t)) return +t;
  if (/^\d{10}$/.test(t)) return +t * 1000;
  let Y, M, D, m;
  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [Y, M, D] = [+m[1], +m[2] - 1, +m[3]];
  else if ((m = t.match(/^(\d{1,2})\.\s?(\d{1,2})\.(\d{4})/))) [Y, M, D] = [+m[3], +m[2] - 1, +m[1]];
  else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) [Y, M, D] = +m[1] > 12 ? [+m[3], +m[2] - 1, +m[1]] : [+m[3], +m[1] - 1, +m[2]];
  else if ((m = t.match(/^([a-zä]{3})[a-zä]*\.?\s(\d{1,2}),?\s(\d{4})/i)) && MONTHS[m[1].toLowerCase()] != null) [Y, M, D] = [+m[3], MONTHS[m[1].toLowerCase()], +m[2]];
  else if ((m = t.match(/^(\d{1,2})\.?\s([a-zä]{3})[a-zä]*\.?\s(\d{4})/i)) && MONTHS[m[2].toLowerCase()] != null) [Y, M, D] = [+m[3], MONTHS[m[2].toLowerCase()], +m[1]];
  else return null;
  const rest = t.slice(m[0].length), c = rest.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?m?/i);
  let h = c ? +c[1] : 12;
  if (c && c[4]) h = (h % 12) + (/p/i.test(c[4]) ? 12 : 0);
  const z = rest.match(/(?:([+-])(\d{2}):?(\d{2})|Z)\s*$/), v = [Y, M, D, h, c ? +c[2] : 0, c && c[3] ? +c[3] : 0];
  if (z) return Date.UTC(...v) - (z[1] ? (z[1] === '-' ? -1 : 1) * (+z[2] * 60 + +z[3]) * 60000 : 0);
  return utc ? Date.UTC(...v) : new Date(...v).getTime();
}
const ZEPP = { 1: 'run', 6: 'walk', 7: 'run', 8: 'run', 9: 'ride', 10: 'ride', 14: 'swim', 15: 'hike', 52: 'gym' };
export function parseCSV(text) {
  const { sep, rows } = csvRows(text);
  if (rows.length < 2) throw new Error('Die CSV-Datei ist leer');
  const head = rows[0].map(norm), at = {};
  for (const [k, names] of Object.entries(COLS)) for (const x of names) { const i = head.indexOf(x); if (i >= 0) { at[k] = i; break; } }
  if (at.date == null || (at.dist == null && at.dur == null && at.move == null)) throw new Error('Spalten nicht erkannt. Gebraucht werden Datum und Distanz oder Zeit.');
  const de = sep === ';' || head.some((h) => /datum|distanz|strecke|kalorien|zeit/.test(h));
  const strava = head.includes('activityid') || head.includes('aktivitätsid'), zepp = head.includes('sporttimes');
  const unit = (rows[0][at.dist] || '').match(/\((km|mi|m)\)|\b(km|mi)\b/i), u = unit ? (unit[1] || unit[2]).toLowerCase() : null;
  const out = [];
  for (const r of rows.slice(1)) {
    const g = (k) => (at[k] == null ? null : r[at[k]]), start = parseDate(g('date'), strava);
    if (start == null) continue;
    const type = g('type');
    let dist = parseNum(g('dist'), de);
    if (dist != null) dist *= u === 'm' ? 1 : u === 'mi' ? 1609.344 : u === 'km' ? 1000 : dist >= 300 ? 1 : 1000;
    const dur = parseDur(g('move')) ?? parseDur(g('dur'));
    if (!dist && !dur) continue;
    out.push({
      sport: zepp ? ZEPP[+type] || 'other' : type ? sportOf(type) : null, start, name: g('name') || null, indoor: isIndoor(type) || (zepp && +type === 8),
      src: strava ? 'Strava' : zepp ? 'Zepp' : 'CSV', points: [], laps: [],
      sum: { dist, dur, el: parseDur(g('el')), hr: parseNum(g('hr'), de), hrMax: parseNum(g('hrMax'), de), kcal: parseNum(g('kcal'), de), up: parseNum(g('up'), de), cad: parseNum(g('cad'), de) },
    });
  }
  if (!out.length) throw new Error('Keine Trainings in der CSV-Datei');
  return out;
}

// ---------- Apple Health ----------
// Die export.xml kann mehrere GB groß sein. Deshalb wird sie im Strom gelesen und nie ganz im Speicher gehalten.
const appleDate = (s) => (s ? time(s.replace(/^(\S+) (\S+) ([+-]\d{2})(\d{2})$/, '$1T$2$3:$4')) : null);
const dayOf = (ts) => { const d = new Date(ts), z = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
export function appleReader() {
  const workouts = [], weight = {}, rest = {}, vo2 = {}, sleep = [];
  let buf = '';
  const REC = /<Record type="HK(?:QuantityTypeIdentifier(BodyMass|RestingHeartRate|VO2Max)|CategoryTypeIdentifier(SleepAnalysis))"([^>]*)>/g;
  const scan = (part) => {
    for (const m of part.matchAll(REC)) {
      const a = attrs(m[3]), end = appleDate(a.endDate || a.startDate), v = n(a.value);
      if (end == null) continue;
      if (m[2]) { if (/Asleep/.test(a.value || '')) sleep.push([appleDate(a.startDate), end]); }
      else if (v != null) {
        const k = dayOf(end);
        if (m[1] === 'BodyMass') weight[k] = /lb/i.test(a.unit || '') ? v * 0.45359237 : v; else if (m[1] === 'RestingHeartRate') rest[k] = Math.round(v); else vo2[k] = v;
      }
    }
  };
  const workout = (x) => {
    const open = x.slice(0, x.indexOf('>')), a = attrs(open), start = appleDate(a.startDate);
    if (start == null) return;
    const KM = { km: 1000, mi: 1609.344, m: 1, yd: 0.9144 }, stat = {};
    for (const m of x.matchAll(/<WorkoutStatistics ([^>]*)>/g)) { const s = attrs(m[1]); stat[(s.type || '').replace('HKQuantityTypeIdentifier', '')] = s; }
    const ds = Object.entries(stat).find(([k]) => /^Distance/.test(k))?.[1], hr = stat.HeartRate || {}, en = stat.ActiveEnergyBurned || {};
    const meta = Object.fromEntries([...x.matchAll(/<MetadataEntry ([^>]*)>/g)].map((m) => { const s = attrs(m[1]); return [s.key, s.value]; }));
    const type = (a.workoutActivityType || '').replace('HKWorkoutActivityType', ''), dur = n(a.duration);
    workouts.push({
      sport: sportOf(type), start, name: null, indoor: meta.HKIndoorWorkout === '1', src: 'Apple Health', points: [], laps: [], route: (x.match(/<FileReference path="([^"]+)"/) || [])[1] || null,
      sum: {
        dist: a.totalDistance ? n(a.totalDistance) * (KM[a.totalDistanceUnit] || 1000) : ds ? n(ds.sum) * (KM[ds.unit] || 1000) : null,
        dur: dur == null ? null : dur * ({ min: 60, s: 1, hr: 3600 }[a.durationUnit || 'min'] || 60), el: (appleDate(a.endDate) - start) / 1000 || null,
        kcal: n(a.totalEnergyBurned) ?? n(en.sum), hr: n(hr.average), hrMax: n(hr.maximum), up: meta.HKElevationAscended ? n(meta.HKElevationAscended) / (/cm/.test(meta.HKElevationAscended) ? 100 : 1) : null,
      },
    });
  };
  return {
    push(chunk) {
      buf += chunk;
      let from = 0;
      for (;;) {
        const s = buf.indexOf('<Workout ', from);
        if (s < 0) { const cut = buf.lastIndexOf('>') + 1; if (cut > from) { scan(buf.slice(from, cut)); from = cut; } break; }
        scan(buf.slice(from, s)); from = s;
        const gt = buf.indexOf('>', s); if (gt < 0) break;
        if (buf[gt - 1] === '/') { workout(buf.slice(s, gt + 1)); from = gt + 1; continue; }
        const e = buf.indexOf('</Workout>', gt); if (e < 0) break;
        workout(buf.slice(s, e)); from = e + 10;
      }
      buf = buf.slice(from);
    },
    end() {
      // Schlaf: überlappende Abschnitte (Uhr und iPhone) zusammenlegen, dann je Aufwachtag summieren
      const nights = {};
      let cur = null;
      const add = () => { if (cur) { const k = dayOf(cur[1]); nights[k] = (nights[k] || 0) + (cur[1] - cur[0]) / 36e5; } };
      for (const [a, b] of sleep.filter((x) => x[0] != null).sort((x, y) => x[0] - y[0])) { if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b); else { add(); cur = [a, b]; } }
      add();
      return { workouts, health: { weight, rest, vo2, sleep: nights } };
    },
  };
}

// ---------- ZIP und GZ ----------
const blobOf = (x) => (x instanceof Blob ? x : new Blob([x]));
const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
const inflate = (blob, kind) => blob.stream().pipeThrough(new DecompressionStream(kind));
export async function openZip(blob) {
  const len = blob.size, tailAt = Math.max(0, len - 65600), tail = await bytes(blob.slice(tailAt)), dv = new DataView(tail.buffer);
  let e = tail.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP-Datei beschädigt');
  let size = dv.getUint32(e + 12, true), off = dv.getUint32(e + 16, true);
  if ((off === 0xffffffff || size === 0xffffffff) && e >= 20 && dv.getUint32(e - 20, true) === 0x07064b50) { // ZIP64
    const z = new DataView((await bytes(blob.slice(Number(dv.getBigUint64(e - 12, true)), Number(dv.getBigUint64(e - 12, true)) + 56))).buffer);
    size = Number(z.getBigUint64(40, true)); off = Number(z.getBigUint64(48, true));
  }
  const cd = await bytes(blob.slice(off, off + size)), v = new DataView(cd.buffer), out = [];
  for (let i = 0; i + 46 <= cd.length && v.getUint32(i, true) === 0x02014b50;) {
    const nl = v.getUint16(i + 28, true), xl = v.getUint16(i + 30, true), cl = v.getUint16(i + 32, true);
    let csize = v.getUint32(i + 20, true), usize = v.getUint32(i + 24, true), at = v.getUint32(i + 42, true);
    for (let x = i + 46 + nl; x + 4 <= i + 46 + nl + xl;) {
      const id = v.getUint16(x, true), l = v.getUint16(x + 2, true);
      if (id === 1) { let q = x + 4; const big = () => { const r = Number(v.getBigUint64(q, true)); q += 8; return r; }; if (usize === 0xffffffff) usize = big(); if (csize === 0xffffffff) csize = big(); if (at === 0xffffffff) at = big(); }
      x += 4 + l;
    }
    const method = v.getUint16(i + 10, true), name = td.decode(cd.subarray(i + 46, i + 46 + nl));
    out.push({
      name, size: usize,
      async stream() {
        const h = new DataView((await bytes(blob.slice(at, at + 30))).buffer), s = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = blob.slice(s, s + csize);
        if (method === 0) return part.stream();
        if (method !== 8) throw new Error('ZIP-Verfahren nicht unterstützt');
        return inflate(part, 'deflate-raw');
      },
      async blob() { return new Response(await this.stream()).blob(); },
    });
    i += 46 + nl + xl + cl;
  }
  return out;
}

// ---------- Alles zusammen ----------
const base = (p) => p.split('/').pop();
// files: [{ name, blob }] · emit(raw) bekommt jedes Training sofort, damit große Archive nicht den Speicher füllen
export async function readFiles(files, emit, onStep = () => {}) {
  const res = { found: 0, gym: 0, health: null, errors: [] };
  const give = async (raw) => { if (raw.sport === 'gym') { res.gym++; return; } res.found++; await emit(raw); };
  const apple = async (stream, routes) => {
    const r = appleReader(), rd = stream.pipeThrough(new TextDecoderStream()).getReader();
    let mb = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; r.push(value); mb += value.length / 1e6; onStep(`Apple Health: ${Math.round(mb)} MB gelesen`); }
    const { workouts, health } = r.end();
    res.health = health;
    let i = 0;
    for (const w of workouts) {
      const gpx = w.route && routes && routes.get(base(w.route));
      if (gpx && w.sport !== 'gym') { try { w.points = parseGPX(await (await gpx.blob()).text())[0].points; } catch { /* ohne Strecke übernehmen */ } }
      onStep(`Training ${++i} von ${workouts.length}`);
      await give(w);
    }
  };
  const one = async (name, blob, depth) => {
    const b = await bytes(blob.slice(0, 2048));
    if (b[0] === 0x50 && b[1] === 0x4b) {
      if (depth > 1) return;
      const ents = (await openZip(blob)).filter((e) => e.size && !/(^|\/)(__MACOSX|\.)/.test(e.name));
      const health = ents.find((e) => /(^|\/)(export|exportieren)\.xml$/i.test(e.name));
      if (health) { await apple(await health.stream(), new Map(ents.filter((e) => /\.gpx$/i.test(e.name)).map((e) => [base(e.name), e]))); return; }
      const use = ents.filter((e) => /\.(fit|gpx|tcx|zip)(\.gz)?$/i.test(e.name) || /(activit|aktivit|sport|training|workout|lauf|run)[^/]*\.csv$/i.test(e.name));
      if (!use.length) throw new Error('Keine Trainings im ZIP gefunden');
      let i = 0;
      for (const e of use) { onStep(`Datei ${++i} von ${use.length}`); try { await one(base(e.name), await e.blob(), depth + 1); } catch (x) { res.errors.push({ name: base(e.name), msg: x.message }); } }
      return;
    }
    if (b[0] === 0x1f && b[1] === 0x8b) { await one(name.replace(/\.gz$/i, ''), await new Response(inflate(blob, 'gzip')).blob(), depth); return; }
    if (b.length > 12 && td.decode(b.subarray(8, 12)) === '.FIT') { for (const r of parseFIT(await bytes(blob))) await give(r); return; }
    const head = td.decode(b);
    if (/<HealthData/i.test(head) || (/<!DOCTYPE HealthData/i.test(head))) { await apple(blob.stream(), null); return; }
    const list = /<gpx/i.test(head) ? parseGPX(await blob.text()) : /<TrainingCenterDatabase/i.test(head) ? parseTCX(await blob.text())
      : /\.csv$/i.test(name) || (!/^\s*[<{[]/.test(head) && /[,;\t]/.test(head.split('\n')[0])) ? parseCSV(await blob.text()) : null;
    if (!list) throw new Error('Format nicht erkannt');
    for (const r of list) await give(r);
  };
  for (const f of files) {
    onStep(f.name);
    try { await one(f.name, blobOf(f.blob || f), 0); } catch (e) { res.errors.push({ name: f.name, msg: e.message || 'Lesen fehlgeschlagen' }); }
  }
  return res;
}

// Geplante Strecke (z. B. vom Wettkampf) ohne Zeiten: nur Verlauf und Höhe
export function parseRoute(xml) {
  const pts = [...xml.matchAll(/<(?:trkpt|rtept)\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:trkpt|rtept)>)/gi)].map((m) => { const a = attrs(m[1]); return { lat: n(a.lat), lon: n(a.lon), ele: tagN(m[2] || '', 'ele') }; }).filter((p) => p.lat != null && p.lon != null);
  if (pts.length < 2) throw new Error('Keine Strecke in der GPX-Datei');
  return { name: tag((xml.split(/<trk>|<rte>|<trk\s|<rte\s/i)[1] || '').split(/<trkseg|<rtept/i)[0], 'name') || tag(xml.split(/<trkpt|<rtept/i)[0], 'name'), pts };
}
