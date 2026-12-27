// Plan-Generator: baut aus Ziel, Tagen, Erfahrung, Geräten und Lieblingsübungen passende Pläne.
// Reine Logik, keine Oberfläche.
import { tr } from './i18n.js';
import { state } from './store.js';
import { getEx, allExercises } from './data.js';
import { setsFor } from './goals.js';
import { uid } from './util.js';

// ---------- Geräte ----------
export const GEAR = [
  ['bar', 'Langhantel und Rack'], ['db', 'Kurzhanteln'], ['bench', 'Hantelbank'], ['cable', 'Kabelzug'], ['machine', 'Maschinen'],
  ['ez', 'SZ-Stange'], ['pull', 'Klimmzugstange'], ['dip', 'Dip-Barren'], ['kb', 'Kettlebells'], ['band', 'Bänder'],
];
export const ALL_GEAR = GEAR.map(([k]) => k);
export const PRESETS = [
  ['gym', 'Fitnessstudio', 'Alles da', ALL_GEAR],
  ['home', 'Homegym', 'Langhantel, Kurzhanteln, Bank, Klimmzugstange', ['bar', 'db', 'bench', 'pull']],
  ['db', 'Kurzhanteln', 'Mit Bank, zum Beispiel zu Hause', ['db', 'bench']],
  ['body', 'Körpergewicht', 'Ganz ohne Geräte', []],
];
export const presetOf = (gear) => {
  const key = [...(gear || ALL_GEAR)].sort().join();
  const p = PRESETS.find((x) => [...x[3]].sort().join() === key);
  return p ? p[0] : null;
};
export const gearLabel = (gear) => {
  const p = PRESETS.find((x) => x[0] === presetOf(gear));
  return p ? p[1] : GEAR.filter(([k]) => gear.includes(k)).map(([, n]) => n).join(', ');
};

// Was eine Übung wirklich braucht. „other“ in der Datenbank ist ungenau, deshalb hier von Hand.
const NEED = {
  Pullups: ['pull'], 'Chin-Up': ['pull'], 'V-Bar_Pullup': ['pull'], 'Wide-Grip_Rear_Pull-Up': ['pull'], Hanging_Leg_Raise: ['pull'], Hanging_Pike: ['pull'],
  Weighted_Pull_Ups: ['pull'], 'Band_Assisted_Pull-Up': ['pull', 'band'], Inverted_Row: ['bar'],
  'Dips_-_Chest_Version': ['dip'], 'Dips_-_Triceps_Version': ['dip'], Parallel_Bar_Dip: ['dip'], Knee_Hip_Raise_On_Parallel_Bars: ['dip'],
  Bench_Dips: ['bench'], Decline_Crunch: ['bench'], Flat_Bench_Lying_Leg_Raise: ['bench'],
  Bodyweight_Walking_Lunge: [], Svend_Press: ['bar'], Front_Plate_Raise: ['bar'],
  Hyperextensions_Back_Extensions: ['machine'], Reverse_Flyes: ['db'], 'T-Bar_Row_with_Handle': ['bar'],
};
const BENCHY = /Bench|Incline|Decline|Flyes|Preacher|Skullcrusher|Lying|Hip_Thrust|Seated|Concentration|Step_Ups|Pullover|Split_Squat_with|Spider/;
export function needs(e) {
  if (NEED[e.id]) return NEED[e.id];
  if (e.eq === 'body') return [];
  if (ALL_GEAR.includes(e.eq)) return ['bar', 'db', 'ez', 'kb'].includes(e.eq) && BENCHY.test(e.id) ? [e.eq, 'bench'] : [e.eq];
  return ['cable', 'machine', 'bar']; // Spezialgeräte: nur im voll ausgestatteten Studio
}
export const canDo = (e, gear = state.profile.gear) => !gear || !!e.custom || needs(e).every((n) => gear.includes(n));

// ---------- Lieblingsübungen ----------
export const isFav = (id) => (state.profile.fav || []).includes(id);
export function toggleFav(id) {
  const f = (state.profile.fav ||= []);
  const i = f.indexOf(id);
  if (i >= 0) f.splice(i, 1); else f.push(id);
  return i < 0;
}

// ---------- Bewegungen ----------
// c: Kandidaten in Reihenfolge · mus/m: passt eine Lieblingsübung mit diesem Hauptmuskel und Typ, darf sie den Platz nehmen
const SLOTS = {
  squat: { mus: ['quads'], m: 'c', c: ['Barbell_Squat', 'Leg_Press', 'Hack_Squat', 'Smith_Machine_Squat', 'Goblet_Squat', 'Dumbbell_Squat', 'Squats_-_With_Bands', 'Bodyweight_Squat'] },
  squat2: { mus: ['quads'], m: 'c', c: ['Leg_Press', 'Hack_Squat', 'Split_Squat_with_Dumbbells', 'Dumbbell_Lunges', 'Barbell_Lunge', 'Goblet_Squat', 'Bodyweight_Walking_Lunge'] },
  lunge: { mus: ['quads'], m: 'c', c: ['Split_Squat_with_Dumbbells', 'Dumbbell_Lunges', 'Barbell_Lunge', 'Bodyweight_Walking_Lunge', 'Leg_Press'] },
  hinge: { mus: ['hamstrings', 'glutes', 'lowerback'], m: 'c', c: ['Romanian_Deadlift', 'Stiff-Legged_Dumbbell_Deadlift', 'Pull_Through', 'One-Arm_Kettlebell_Swings', 'Band_Good_Morning', 'Single_Leg_Glute_Bridge'] },
  hpush: { mus: ['chest'], m: 'c', c: ['Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Machine_Bench_Press', 'Cable_Chest_Press', 'Pushups'] },
  ipush: { mus: ['chest'], m: 'c', c: ['Incline_Dumbbell_Press', 'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Leverage_Incline_Chest_Press', 'Smith_Machine_Incline_Bench_Press', 'Dips_-_Chest_Version', 'Push-Ups_With_Feet_Elevated', 'Push-Up_Wide'] },
  fly: { mus: ['chest'], m: 'i', c: ['Cable_Crossover', 'Butterfly', 'Dumbbell_Flyes', 'Cross_Over_-_With_Bands'] },
  vpull: { mus: ['lats'], m: 'c', c: ['Wide-Grip_Lat_Pulldown', 'Pullups', 'Chin-Up', 'Leverage_Iso_Row', 'Dumbbell_Incline_Row'] },
  hpull: { mus: ['midback'], m: 'c', c: ['Seated_Cable_Rows', 'Bent_Over_Barbell_Row', 'One-Arm_Dumbbell_Row', 'Leverage_Iso_Row', 'Two-Arm_Kettlebell_Row', 'Bent_Over_Two-Dumbbell_Row', 'Inverted_Row'] },
  hpull2: { mus: ['midback', 'lats'], m: 'c', c: ['One-Arm_Dumbbell_Row', 'Leverage_Iso_Row', 'Bent_Over_Two-Dumbbell_Row', 'Bent_Over_Barbell_Row', 'Chin-Up', 'Inverted_Row'] },
  vpress: { mus: ['shoulders'], m: 'c', c: ['Dumbbell_Shoulder_Press', 'Machine_Shoulder_Military_Press', 'Seated_Barbell_Military_Press', 'Standing_Military_Press', 'Leverage_Shoulder_Press', 'Two-Arm_Kettlebell_Military_Press', 'Shoulder_Press_-_With_Bands'] },
  side: { mus: ['shoulders'], m: 'i', c: ['Side_Lateral_Raise', 'Standing_Low-Pulley_Deltoid_Raise', 'Lateral_Raise_-_With_Bands'] },
  rear: { mus: ['shoulders'], m: 'i', c: ['Reverse_Flyes', 'Face_Pull', 'Reverse_Machine_Flyes', 'Band_Pull_Apart'] },
  ham: { mus: ['hamstrings'], m: 'i', c: ['Lying_Leg_Curls', 'Seated_Leg_Curl', 'Stiff-Legged_Dumbbell_Deadlift', 'Barbell_Glute_Bridge', 'Single_Leg_Glute_Bridge'] },
  quad: { mus: ['quads'], m: 'i', c: ['Leg_Extensions', 'Dumbbell_Lunges', 'Bodyweight_Walking_Lunge'] },
  calf: { mus: ['calves'], m: 'i', c: ['Standing_Calf_Raises', 'Seated_Calf_Raise', 'Standing_Dumbbell_Calf_Raise', 'Standing_Barbell_Calf_Raise', 'Calf_Raises_-_With_Bands'] },
  bi: { mus: ['biceps'], m: 'i', c: ['Dumbbell_Bicep_Curl', 'EZ-Bar_Curl', 'Standing_Biceps_Cable_Curl', 'Barbell_Curl', 'Chin-Up'] },
  bi2: { mus: ['biceps'], m: 'i', c: ['Hammer_Curls', 'Cable_Hammer_Curls_-_Rope_Attachment', 'EZ-Bar_Curl', 'Barbell_Curl'] },
  tri: { mus: ['triceps'], m: 'i', c: ['Triceps_Pushdown_-_Rope_Attachment', 'EZ-Bar_Skullcrusher', 'Standing_Dumbbell_Triceps_Extension', 'Bench_Dips', 'Close-Grip_Barbell_Bench_Press', 'Push-Ups_-_Close_Triceps_Position'] },
  abs: { mus: ['abs'], m: 'i', c: ['Cable_Crunch', 'Hanging_Leg_Raise', 'Reverse_Crunch', 'Crunches', 'Dead_Bug'] },
};
export const SPLITS = {
  full: { name: 'Ganzkörper A und B', short: 'Ganzkörper', days: [['Ganzkörper A', ['squat', 'hpush', 'hpull', 'vpress', 'ham', 'bi', 'tri']], ['Ganzkörper B', ['hinge', 'ipush', 'vpull', 'squat2', 'side', 'bi2', 'abs']]] },
  split: { name: 'Oberkörper und Unterkörper', short: 'Ober/Unter', days: [['Oberkörper', ['vpull', 'hpush', 'hpull', 'ipush', 'side', 'rear', 'tri', 'bi']], ['Unterkörper', ['squat', 'hinge', 'squat2', 'ham', 'quad', 'calf', 'abs']]] },
  ppl: { name: 'Push, Pull und Beine', short: 'Push/Pull/Beine', days: [['Push', ['hpush', 'ipush', 'vpress', 'fly', 'side', 'tri']], ['Pull', ['vpull', 'hpull', 'hpull2', 'rear', 'bi', 'bi2']], ['Beine', ['squat', 'hinge', 'squat2', 'ham', 'quad', 'calf']]] },
};
export const splitFor = (days) => (days <= 3 ? 'full' : days === 4 ? 'split' : 'ppl');

// Technisch anspruchsvoll: für den Einstieg nur, wenn es nichts Einfacheres gibt
const HARD = ['Barbell_Squat', 'Romanian_Deadlift', 'Barbell_Deadlift', 'Standing_Military_Press', 'Seated_Barbell_Military_Press', 'Bent_Over_Barbell_Row', 'Pullups', 'Hanging_Leg_Raise', 'One-Arm_Kettlebell_Swings', 'Barbell_Lunge'];
// Hauptübungen: beim Ziel Kraft bevorzugt mit der Langhantel
const MAIN = ['squat', 'hinge', 'hpush', 'ipush', 'hpull', 'vpress'];
const LABEL = { back: 'Rücken', chest: 'Brust', shoulders: 'Schultern', biceps: 'Bizeps', triceps: 'Trizeps', quads: 'Beine', calves: 'Waden' };
const GROUP_OF = { lats: 'back', midback: 'back' };

export function buildPlans({ goal, exp = 'mid', days = 4, gear = null, fav = [], split = null } = {}) {
  const kind = SPLITS[split] ? split : splitFor(days);
  const strong = goal === 'strength';
  const usedAll = new Set();
  const favs = fav.map((id) => getEx(id)).filter((e) => canDo(e, gear) && (e.p || []).length && (e.c || 'str') === 'str');
  const got = new Set(), wanted = new Set();

  const plans = SPLITS[kind].days.map(([name, keys]) => {
    let slots = keys.slice();
    if (strong) slots = slots.filter((k) => !['fly', 'bi2', 'quad'].includes(k)); // mehr Zeit für die schweren Übungen
    if (goal === 'fit' && !slots.includes('abs') && slots.length < 8) slots.push('abs');
    const pick = new Array(slots.length).fill(null);
    const taken = new Set();
    const put = (i, id) => { pick[i] = id; taken.add(id); usedAll.add(id); };
    // 1. Lieblingsübungen: erst genau passende Plätze, dann Plätze mit gleichem Muskel und Typ
    for (const fits of [(S, e) => S.c.includes(e.id), (S, e) => S.mus.includes(e.p[0]) && S.m === (e.m || 'c')]) {
      for (const e of favs) {
        if (usedAll.has(e.id)) continue;
        const i = slots.findIndex((k, n) => !pick[n] && fits(SLOTS[k], e));
        if (i >= 0) put(i, e.id);
      }
    }
    // 2. Rest mit den Standardübungen füllen, die mit deinen Geräten gehen
    slots.forEach((k, i) => {
      const S = SLOTS[k];
      for (const m of S.mus.slice(0, 1)) wanted.add(GROUP_OF[m] || m);
      if (!pick[i]) {
        let list = S.c.map((id) => getEx(id)).filter((e) => (e.p || []).length && canDo(e, gear) && !taken.has(e.id));
        if (strong && exp !== 'new') {
          if (k === 'hinge' && kind !== 'full' && canDo(getEx('Barbell_Deadlift'), gear)) list.unshift(getEx('Barbell_Deadlift'));
          if (MAIN.includes(k)) list = [...list.filter((e) => e.eq === 'bar'), ...list.filter((e) => e.eq !== 'bar')];
        }
        if (exp === 'new') list = [...list.filter((e) => !HARD.includes(e.id)), ...list.filter((e) => HARD.includes(e.id))];
        const e = list.find((x) => !usedAll.has(x.id)) || list[0];
        if (e) put(i, e.id);
      }
      if (pick[i]) for (const m of getEx(pick[i]).p) got.add(GROUP_OF[m] || m);
    });
    const mus = new Set(slots.flatMap((k) => SLOTS[k].mus));
    return { name, ids: pick.filter(Boolean), mus };
  });

  // 3. Lieblingsübungen ohne Platz hinten anhängen, höchstens zwei je Plan
  const extra = new Map();
  for (const e of favs) {
    if (usedAll.has(e.id)) continue;
    const p = plans.filter((x) => x.mus.has(e.p[0]) && (extra.get(x) || 0) < 2).sort((a, b) => a.ids.length - b.ids.length)[0];
    if (!p) continue;
    p.ids.push(e.id); usedAll.add(e.id); extra.set(p, (extra.get(p) || 0) + 1);
  }
  return {
    split: kind,
    plans: plans.filter((p) => p.ids.length).map((p) => ({ name: p.name, items: withSets(p.ids, goal, exp) })),
    missing: [...wanted].filter((m) => !got.has(m) && LABEL[m]).map((m) => LABEL[m]),
    left: favs.filter((e) => !usedAll.has(e.id)).map((e) => e.id),
  };
}
// Beim Ziel Kraft bekommen nur die ersten drei schweren Übungen viele Sätze, sonst wird es zu lang
function withSets(ids, goal, exp) {
  let heavy = 0;
  return ids.map((exId) => {
    const n = setsFor(getEx(exId), goal, exp);
    return { exId, sets: n === 5 && ++heavy > 3 ? 3 : n };
  });
}
export const minutesFor = (items) => Math.max(20, Math.round((items.reduce((a, it) => a + it.sets, 0) * 2.3) / 5) * 5);

// ---------- Übernehmen ----------
// Fingerabdruck eines automatisch erstellten Plans: passt er noch, hast du nichts daran geändert
const sig = (p) => p.name + '|' + p.items.map((it) => `${it.exId}:${it.sets}:${it.note || ''}`).join();
export const untouched = (p) => !!p.auto && p.auto === sig(p);

// Neue Pläne speichern. Ersetzt werden nur automatische Pläne, die du nicht verändert hast.
export function applyPlans(built) {
  const kept = state.plans.filter((p) => !untouched(p));
  const replaced = state.plans.length - kept.length;
  const names = new Set(kept.map((p) => p.name));
  const made = built.plans.map((b) => {
    const base = tr(b.name); let name = base;
    for (let n = 2; names.has(name); n++) name = `${base} (${n})`;
    names.add(name);
    const p = { id: uid('p'), name, items: b.items.map((it) => ({ id: uid('i'), exId: it.exId, sets: it.sets })) };
    p.auto = sig(p);
    return p;
  });
  state.plans = [...made, ...kept];
  return { made, replaced, kept: kept.length };
}

// Beliebte Übungen, die mit den Geräten gehen (für die Auswahl der Lieblingsübungen)
export const popular = (muscles, gear) => allExercises().filter((e) => (e.pop || e.custom) && (e.p || []).some((m) => muscles.includes(m)) && canDo(e, gear));
