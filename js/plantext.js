// Trainingspläne aus Text lesen: aus Notizen, einer Nachricht oder der Antwort einer KI. Und Pläne als Text ausgeben.
// Reine Logik, keine Oberfläche. Läuft komplett auf dem Gerät.
import { allExercises, getEx, exCfg } from './data.js';

const norm = (s) => s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9/]+/g, ' ').trim();

// ---------- Merkmale: Gerät, Griff, Haltung ----------
const TAGS = [
  ['cable', /kabel|cable|\bturm\b|seilzug/], ['smith', /smith|multipresse/], ['db', /kurzhantel|\bkh\b|dumbbell|\bdb\b|hanteln\b/], ['bar', /langhantel|\blh\b|barbell|\bbb\b/], ['ez', /\bsz\b|\bez\b/],
  ['machine', /maschine|machine|\bgerat/], ['kb', /kettlebell/], ['band', /\bband|bander/], ['bw', /korpergewicht|bodyweight/], ['uni', /unilateral|einarm|einbein|one arm|single|je seite|je arm|je bein/],
  ['wide', /breit|weit|wide/], ['close', /\beng|close|narrow/], ['incline', /schrag|incline/], ['decline', /negativ|decline/], ['seat', /sitzend|seated/], ['stand', /stehend|standing/], ['lying', /liegend|lying/],
  ['chest', /brust ?(ge|ab|unter)|chest supported/], ['over', /uber ?kopf|overhead/], ['rope', /\bseil\b|\brope/], ['under', /untergriff|underhand|supinated|reverse grip/], ['bent', /vorgebeugt|bent over/], ['neutral', /neutral|hammer/], ['v', /\bv griff|\bv bar/], ['walk', /gehend|walking/],
];
const EQ = new Set(['cable', 'smith', 'db', 'bar', 'ez', 'machine', 'kb', 'band', 'bw']);
const tagsOf = (t) => new Set(TAGS.filter(([, re]) => re.test(t)).map(([k]) => k));

// ---------- Bewegungen: Umgangssprache → Übungen. Die erste passt, wenn nichts Genaueres dasteht. ----------
const C = [
  [/(reverse?|umgekehrte?|rear|hintere?) (butterfl|fly|flie|delt|schulter)|reverse(butterfl|fly)|vorgebeugtes seitheben|seitheben vorgebeugt/, 'Reverse_Machine_Flyes:machine Cable_Rear_Delt_Fly:cable Reverse_Flyes:db Seated_Bent-Over_Rear_Delt_Raise:db,seat Bent_Over_Low-Pulley_Side_Lateral:cable,bent'],
  [/butterfl|fliegende|\bfly(e?s)?\b|\bflies\b|pec ?dec|crossover|cable cross/, 'Butterfly:machine Cable_Crossover:cable,stand Dumbbell_Flyes:db Incline_Dumbbell_Flyes:db,incline Incline_Cable_Flye:cable,incline Flat_Bench_Cable_Flyes:cable,lying'],
  [/seitheb|seitenheb|lateral ?raise|side raise|\blaterals\b/, 'Side_Lateral_Raise:db Standing_Low-Pulley_Deltoid_Raise:cable,uni,stand Cable_Seated_Lateral_Raise:cable,seat Seated_Side_Lateral_Raise:db,seat One-Arm_Side_Laterals:db,uni'],
  [/frontheb|front raise/, 'Front_Dumbbell_Raise:db Front_Cable_Raise:cable Front_Plate_Raise:'],
  [/face ?pull/, 'Face_Pull:cable'],
  [/arnold/, 'Arnold_Dumbbell_Press:db'],
  [/military|(schulter|shoulder|overhead|uberkopf) ?(druck|press)|\bohp\b/, 'Dumbbell_Shoulder_Press:db Barbell_Shoulder_Press:bar Seated_Dumbbell_Press:db,seat Machine_Shoulder_Military_Press:machine Smith_Machine_Overhead_Shoulder_Press:smith Cable_Shoulder_Press:cable Standing_Military_Press:bar,stand Seated_Barbell_Military_Press:bar,seat'],
  [/aufrecht\w* rud|upright row/, 'Upright_Barbell_Row:bar Upright_Cable_Row:cable Standing_Dumbbell_Upright_Row:db'],
  [/(enges?|close ?grip) (bankdruck|bench)/, 'Close-Grip_Barbell_Bench_Press:bar,close Close-Grip_EZ-Bar_Press:ez,close'],
  [/brustpresse|chest ?press/, 'Machine_Bench_Press:machine Leverage_Incline_Chest_Press:machine,incline Cable_Chest_Press:cable'],
  [/bankdruck|bench ?press|schragbank ?(druck|press)|flachbank|incline press/, 'Barbell_Bench_Press_-_Medium_Grip:bar Dumbbell_Bench_Press:db Barbell_Incline_Bench_Press_-_Medium_Grip:bar,incline Incline_Dumbbell_Press:db,incline Smith_Machine_Incline_Bench_Press:smith,incline Smith_Machine_Bench_Press:smith Decline_Barbell_Bench_Press:bar,decline Decline_Dumbbell_Bench_Press:db,decline Machine_Bench_Press:machine Leverage_Incline_Chest_Press:machine,incline Dumbbell_Bench_Press_with_Neutral_Grip:db,neutral Hammer_Grip_Incline_DB_Bench_Press:db,incline,neutral Wide-Grip_Barbell_Bench_Press:bar,wide'],
  [/liegestutz|push ?ups?\b/, 'Pushups:bw Push-Up_Wide:bw,wide Push-Ups_-_Close_Triceps_Position:bw,close'],
  [/bank ?dips|bench dips/, 'Bench_Dips:bw'],
  [/\bdips?\b/, 'Dips_-_Chest_Version:bw Dips_-_Triceps_Version:bw Dip_Machine:machine'],
  [/uberzug|pull ?over|straight ?arm/, 'Straight-Arm_Pulldown:cable Rope_Straight-Arm_Pulldown:cable,rope Bent-Arm_Dumbbell_Pullover:db'],
  [/trizeps ?(kick|kickback)|tricep\w* kick/, 'Tricep_Dumbbell_Kickback:db'],
  [/skull|french press|stirndruck/, 'EZ-Bar_Skullcrusher:ez Lying_Triceps_Press:ez,lying'],
  [/push ?down|trizeps ?druck|trizeps am (kabel|seil)/, 'Triceps_Pushdown:cable Triceps_Pushdown_-_Rope_Attachment:cable,rope Cable_One_Arm_Tricep_Extension:cable,uni Triceps_Pushdown_-_V-Bar_Attachment:cable,v Reverse_Grip_Triceps_Pushdown:cable,under'],
  [/tri(z|c)eps/, 'Triceps_Pushdown:cable Machine_Triceps_Extension:machine Triceps_Overhead_Extension_with_Rope:cable,over Standing_Dumbbell_Triceps_Extension:db,over Dumbbell_One-Arm_Triceps_Extension:db,over,uni Triceps_Pushdown_-_Rope_Attachment:cable,rope'],
  [/lat ?(zug|zieh|pull)|\bpull ?downs?\b/, 'Wide-Grip_Lat_Pulldown:cable,wide Close-Grip_Front_Lat_Pulldown:cable,close V-Bar_Pulldown:cable,v Underhand_Cable_Pulldowns:cable,under One_Arm_Lat_Pulldown:cable,uni'],
  [/klimmz|chin ?ups?\b|pull ?ups?\b/, 'Pullups:bw,wide Chin-Up:bw,under Band_Assisted_Pull-Up:band Weighted_Pull_Ups:'],
  [/t ?bar/, 'T-Bar_Row_with_Handle:bar Lying_T-Bar_Row:machine,lying,chest'],
  [/high row/, 'Leverage_High_Row:machine'],
  [/ruder|\brows?\b/, 'Seated_Cable_Rows:cable,seat,close Leverage_Iso_Row:machine,chest,wide Bent_Over_Barbell_Row:bar,bent One-Arm_Dumbbell_Row:db,uni Seated_One-arm_Cable_Pulley_Rows:cable,uni Bent_Over_Two-Dumbbell_Row:db,bent Dumbbell_Incline_Row:db,incline,chest Reverse_Grip_Bent-Over_Rows:bar,bent,under Smith_Machine_Bent_Over_Row:smith,bent Inverted_Row:bw'],
  [/shrug|schulterheb/, 'Dumbbell_Shrug:db Barbell_Shrug:bar'],
  [/(rumanisch|romanian|gestreckt|stiff)|\brdl\b/, 'Romanian_Deadlift:bar Stiff-Legged_Dumbbell_Deadlift:db'],
  [/kreuzheb|deadlift/, 'Barbell_Deadlift:bar Sumo_Deadlift:bar,wide Trap_Bar_Deadlift:'],
  [/ruckenstreck|hyperext|back extension/, 'Hyperextensions_Back_Extensions:'],
  [/good ?morning/, 'Good_Morning:bar'],
  [/handgelenk|unterarm ?curl|wrist/, 'Palms-Up_Barbell_Wrist_Curl_Over_A_Bench:bar Seated_Dumbbell_Palms-Up_Wrist_Curl:db'],
  [/(preacher|scott|larry)/, 'Preacher_Curl:bar One_Arm_Dumbbell_Preacher_Curl:db,uni Machine_Preacher_Curls:machine Cable_Preacher_Curl:cable'],
  [/hammer ?curl/, 'Hammer_Curls:db Cable_Hammer_Curls_-_Rope_Attachment:cable,rope'],
  [/konzentration/, 'Concentration_Curls:db'],
  [/beinbeug|leg ?curl|hamstring curl/, 'Seated_Leg_Curl:machine,seat Lying_Leg_Curls:machine,lying Standing_Leg_Curl:machine,stand'],
  [/curl|bizeps|biceps/, 'Dumbbell_Bicep_Curl:db Barbell_Curl:bar EZ-Bar_Curl:ez Standing_Biceps_Cable_Curl:cable Incline_Dumbbell_Curl:db,incline Machine_Bicep_Curl:machine Overhead_Cable_Curl:cable,over Reverse_Barbell_Curl:bar,under'],
  [/waden|calf|calves/, 'Standing_Calf_Raises:machine,stand Seated_Calf_Raise:machine,seat Calf_Press_On_The_Leg_Press_Machine:machine,lying Standing_Dumbbell_Calf_Raise:db,uni Smith_Machine_Calf_Raise:smith'],
  [/beinpress|leg ?press/, 'Leg_Press:machine Narrow_Stance_Leg_Press:machine,close'],
  [/beinstreck|leg ?extension/, 'Leg_Extensions:machine'],
  [/hack/, 'Hack_Squat:machine Barbell_Hack_Squat:bar'],
  [/split ?squat|bulgar/, 'Split_Squat_with_Dumbbells:db'],
  [/frontkniebeug|front squat/, 'Front_Barbell_Squat:bar'],
  [/kniebeug|squat/, 'Barbell_Squat:bar Smith_Machine_Squat:smith Dumbbell_Squat:db Bodyweight_Squat:bw Goblet_Squat:kb'],
  [/ausfallschritt|lunge/, 'Dumbbell_Lunges:db Barbell_Lunge:bar Barbell_Walking_Lunge:bar,walk Bodyweight_Walking_Lunge:bw,walk'],
  [/step ?ups?/, 'Dumbbell_Step_Ups:db'],
  [/hip ?thrust|huftheb/, 'Barbell_Hip_Thrust:bar'],
  [/glute bridge|beckenheb/, 'Barbell_Glute_Bridge:bar Single_Leg_Glute_Bridge:bw,uni'],
  [/abdukt|abduct/, 'Thigh_Abductor:machine'], [/addukt|adduct/, 'Thigh_Adductor:machine'],
  [/beinheb|leg raise/, 'Hanging_Leg_Raise:bw Flat_Bench_Lying_Leg_Raise:bw,lying'], [/knieheb/, 'Knee_Hip_Raise_On_Parallel_Bars:bw'],
  [/bauch ?(maschine|presse|gerat)|ab ?machine/, 'Ab_Crunch_Machine:machine'], [/bauchroll|ab ?(roller|wheel)/, 'Ab_Roller:'],
  [/seitstutz|side plank/, 'Side_Bridge:bw'], [/plank|unterarmstutz/, 'Plank:bw'], [/russian/, 'Cable_Russian_Twists:cable'], [/sit ?ups?/, 'Sit-Up:bw'],
  [/crunch|\bbauch\b/, 'Cable_Crunch:cable Ab_Crunch_Machine:machine Crunches:bw Reverse_Crunch:bw'],
].map(([re, l]) => [re, l.split(' ').map((x) => { const i = x.lastIndexOf(':'); return { id: x.slice(0, i), t: x.slice(i + 1).split(',').filter(Boolean) }; })]);

// ---------- Tippfehler ----------
const dist = (a, b) => { // Buchstabendreher zählt als ein Fehler
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
  return d[a.length][b.length];
};
const VOC = 'reverse butterfly fliegende seitheben frontheben schulterdrucken bankdrucken schragbankdrucken schragbank brustpresse liegestutze trizeps trizepsdrucken pushdown overhead latzug latziehen klimmzuge rudern kabelrudern kreuzheben rumanisches rumanischer preacher scott hammer curls bizeps wadenheben beinpresse beinstrecker beinbeuger kniebeuge kniebeugen ausfallschritte hyperextensions kabelturm kabelzug kurzhantel langhantel multipresse maschine unilateral einarmig sitzend stehend crunches beinheben bauchmaschine adduktoren abduktoren lateral raise triceps biceps barbell dumbbell squat deadlift shoulder incline machine'.split(' ');
const fix = (w) => { if (w.length < 5 || VOC.includes(w)) return w; let best = null, bd = w.length >= 9 ? 3 : 2; for (const v of VOC) { if (Math.abs(v.length - w.length) > 2) continue; const d = dist(w, v); if (d < bd) { bd = d; best = v; } } return best || w; };

// Übung zu einem Text finden. Ergebnis: { id, sure, alt } oder null
export function findExercise(text) {
  const n = norm(text).split(' ').map(fix).join(' '); if (n.length < 3) return null;
  const all = allExercises(), exact = all.find((e) => norm(e.n) === norm(text) || norm(e.en || '') === norm(text)); if (exact) return { id: exact.id, sure: true, alt: [] };
  const own = all.find((e) => e.custom && (n.includes(norm(e.n)) || norm(e.n).includes(n))); if (own) return { id: own.id, sure: true, alt: [] };
  const [main] = n.split('/'), T = tagsOf(n);
  for (const src of n.includes('/') ? [main, n] : [n]) for (const [re, list] of C) {
    if (!re.test(src)) continue;
    const score = (c, i) => { let s = -i * 0.05; for (const t of T) s += c.t.includes(t) ? (EQ.has(t) ? 3 : 2) : EQ.has(t) ? -2 : -0.3; for (const t of c.t) if (!T.has(t)) s -= EQ.has(t) ? 0.1 : 0.4; return s; };
    const L = list.filter((c) => all.some((e) => e.id === c.id)).map((c, i) => [c.id, score(c, i)]).sort((a, b) => b[1] - a[1]); if (!L.length) continue;
    const eq = [...T].filter((t) => EQ.has(t)), hit = list.find((c) => c.id === L[0][0]);
    return { id: L[0][0], sure: !eq.length || eq.some((t) => hit.t.includes(t)), alt: L.slice(1, 4).map((x) => x[0]) };
  }
  // Sonst nach gemeinsamen Wörtern in allen Namen suchen, deutsch und englisch
  const W = n.split(/[ /]+/).filter((w) => w.length > 2); if (!W.length) return null;
  const R = all.map((e) => { const N = new Set(norm(`${e.n} ${e.en || ''}`).split(/[ /]+/)), h = W.filter((w) => N.has(w)).length; return [e.id, h / W.length - (N.size - h) * 0.01 + (e.pop ? 0.08 : 0)]; }).sort((a, b) => b[1] - a[1]);
  return R[0] && R[0][1] >= 0.6 ? { id: R[0][0], sure: false, alt: R.slice(1, 4).map((x) => x[0]) } : null;
}

// ---------- Zeilen lesen ----------
const X = '(?:x|×|\\*)', SET = '(?:sätze?|saetze?|sets?)', N1 = '(\\d{1,2})', REP = '(\\d{1,3})(?:\\s*(?:-|–|—|bis|to)\\s*(\\d{1,3}))?', UNIT = '(?:\\s*(?:wdh\\.?|wdhl\\.?|wiederholungen|reps?|mal)\\b\\.?)?';
const FORMS = [
  new RegExp(`${N1}\\s*(?:${X}|${SET}(?:\\s*(?:à|a|mit|zu|of|${X}))?)\\s*${REP}\\s*(s|sek\\.?|sekunden|sec|min)?\\b${UNIT}`, 'i'),
  new RegExp(`${N1}\\s*(?:${X}|${SET})(?=\\s|:|$|[a-zäöü])`, 'i'),
];
const HEAD = /\b(push|pull|legs?|beine|ober ?korper|unter ?korper|ganz ?korper|full ?body|upper|lower|brust|rucken|schultern?|arme|bizeps|trizeps|\w*tag|\w*day|einheit|workout|training|\w*plan|mittwoch|[a-e])\b/;

export function parsePlan(text) {
  const plans = [], skipped = []; let cur = null;
  const lines = String(text || '').slice(0, 20000).split(/\r?\n/).map((l) => l.replace(/\*\*|__|`/g, '').replace(/^\s*(?:#+|>)\s*/, '').trim());
  for (const raw of lines) {
    if (!raw || /^[-=_*|:\s]+$/.test(raw)) continue;
    const line = raw.replace(/^[-–—•*·▪◦]+\s*/, '').replace(/^\d{1,2}[.)]\s+/, '').trim(); if (!line) continue;
    let m = null, rest = line; for (const re of FORMS) { m = line.match(re); if (m) { rest = `${line.slice(0, m.index)} ${line.slice(m.index + m[0].length)}`; break; } }
    const bullet = line !== raw, kg = rest.match(/@?\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*kg\b/i); if (kg) rest = rest.replace(kg[0], ' ');
    const par = rest.match(/\(([^)]{2,60})\)/); let name = rest.replace(/\([^)]*\)/g, ' ').replace(/\b(je seite|pro seite)\b/i, ' ').replace(/^[\s:,.–-]+|[\s:,.–-]+$/g, '').replace(/\s{2,}/g, ' ');
    const colon = /:$/.test(line), found = name ? findExercise(name + (par ? ' ' + par[1] : '')) : null;
    // Überschrift: endet auf Doppelpunkt, oder ohne Sätze mit typischem Namen
    const isHead = !bullet && (!found || (HEAD.test(norm(line)) && (!found.sure || /\b(und|and)\b|[&+]/.test(line))));
    if (!m && (colon || isHead)) { cur = { name: line.replace(/[:\s]+$/, '').slice(0, 40), items: [] }; plans.push(cur); continue; }
    if (!m && !found) { skipped.push(line); continue; }
    if (!name) { skipped.push(line); continue; }
    if (!cur) { cur = { name: 'Mein Plan', items: [] }; plans.push(cur); }
    const sets = Math.max(1, Math.min(12, m ? +m[1] : 3)), timed = !!(m && m[4]), lo = m && m[2] ? +m[2] : null, hi = m && m[3] ? +m[3] : lo;
    const [, second] = name.split('/').map((x) => x.trim()), note = [timed ? `${m[2]}${m[3] ? ' bis ' + m[3] : ''} ${/min/i.test(m[4]) ? 'Minuten' : 'Sekunden'}` : '', second ? `Wahlweise: ${second}` : '', par && !found?.id.includes('Smith') ? par[1] : ''].filter(Boolean).join(', ').slice(0, 80);
    cur.items.push({ raw: line, name: name.slice(0, 60), exId: found ? found.id : null, sure: !!(found && found.sure), alt: found ? found.alt : [], sets, r: lo && !timed ? [Math.min(lo, hi), Math.max(lo, hi)] : null, w: kg ? +kg[1].replace(',', '.') : null, note });
  }
  return { plans: plans.filter((p) => p.items.length), skipped };
}

// Plan als Text, im selben Format, das parsePlan wieder lesen kann
export const planText = (plans) => plans.map((p) => `${p.name}:\n${p.items.map((it) => { const c = exCfg(it.exId), n = Array.isArray(it.sets) ? it.sets.length : it.sets; return `- ${n}x${c.rmin}-${c.rmax} ${getEx(it.exId).n}${it.note ? ` (${it.note})` : ''}`; }).join('\n')}`).join('\n\n');
