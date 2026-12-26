// Trainingsziele und Erfahrung: eine Stelle, die Kalorien, Wiederholungen, Pausen und Quests steuert.
// Reine Daten und Rechnungen, keine Oberfläche.

// adj: kcal gegenüber dem Bedarf · p: g Protein je kg · comp/iso: Wdh. für Grund- und Isolationsübungen · rest: Pause in s
export const GOALS = {
  recomp: { name: 'Fett runter, Muskeln rauf', adj: -200, p: 2.2, comp: [6, 10], iso: [10, 15], rest: 150,
    note: 'Leichtes Defizit, viel Protein, schwer trainieren', hint: 'Klappt am besten, wenn du neu dabei bist, wieder einsteigst oder etwas mehr Körperfett hast. Die Waage ändert sich dabei nur langsam.' },
  cut: { name: 'Abnehmen', adj: -500, p: 2.2, comp: [6, 8], iso: [8, 12], rest: 150,
    note: 'Etwa 0,5 kg weniger pro Woche', hint: 'Im Defizit zählt vor allem, deine Gewichte zu halten.' },
  def: { name: 'Definieren', adj: -300, p: 2.2, comp: [6, 8], iso: [8, 12], rest: 150,
    note: 'Langsam Fett runter, Muskeln halten', hint: 'Im Defizit zählt vor allem, deine Gewichte zu halten.' },
  bulk: { name: 'Muskeln aufbauen', adj: 300, p: 2.0, comp: [6, 10], iso: [10, 15], rest: 150,
    note: 'Leichter Überschuss, viel Volumen', hint: 'Mehr Sätze und etwas mehr Essen bringen dich hier voran.' },
  strength: { name: 'Stärker werden', adj: 150, p: 2.0, comp: [3, 6], iso: [6, 10], rest: 180,
    note: 'Schwere Grundübungen, lange Pausen', hint: 'Wenige Wiederholungen, dafür schwer. Nimm dir Zeit zwischen den Sätzen.' },
  keep: { name: 'Halten', adj: 0, p: 2.0, comp: [6, 8], iso: [8, 12], rest: 150,
    note: 'Gewicht halten, Kraft ausbauen', hint: 'Dein Gewicht bleibt, deine Kraft wächst weiter.' },
  fit: { name: 'Allgemein fit', adj: 0, p: 1.8, comp: [8, 12], iso: [12, 15], rest: 120,
    note: 'Ausgewogen, kürzere Pausen', hint: 'Ein rundes Programm für den ganzen Körper.' },
};
export const goalOf = (k) => GOALS[k] || GOALS.keep;

export const EXPS = [
  ['new', 'Unter einem Jahr', 'Noch am Lernen der Technik'],
  ['back', 'Wiedereinstieg', 'Früher trainiert, jetzt zurück nach einer Pause'],
  ['mid', 'Ein bis drei Jahre', 'Solide Basis, will gezielt stärker werden'],
  ['pro', 'Mehr als drei Jahre', 'Erfahren, Fortschritt wird kleinteiliger'],
];

// Ohne gewähltes Ziel gilt die einfache 8er-Regel
const BASE = [6, 8];
const SMALL = ['abs', 'calves', 'forearms', 'abductors', 'adductors', 'neck'];

// Wiederholungsbereich einer Übung, passend zu Ziel und Erfahrung
export function repsFor(e, goal, exp) {
  const G = GOALS[goal];
  if (!G || !['str', 'oly', 'strong'].includes(e.c || 'str')) return BASE;
  const m = (e.p || [])[0];
  if (SMALL.includes(m)) return [Math.max(10, G.iso[0]), 15];
  // Körpergewicht: die Last ist fest, also regeln die Wiederholungen die Schwere
  if (e.eq === 'body') return m === 'lats' ? [5, 10] : [8, 15];
  if (e.m === 'i') return G.iso;
  // Am Anfang lieber etwas leichter und mehr Wiederholungen, bis die Technik sitzt
  if (exp === 'new') return goal === 'strength' ? [5, 8] : [Math.max(8, G.comp[0]), 12];
  // Ganz schwer nur mit Langhantel und Maschine, mit Kurzhanteln und Kabel ist das unpraktisch
  if (goal === 'strength' && !['bar', 'machine'].includes(e.eq)) return [5, 8];
  return G.comp;
}

// Sätze pro Übung. Der erste Satz ist immer der Aufwärmsatz und zählt hier mit.
export function setsFor(e, goal, exp) {
  if (exp === 'new' || exp === 'back') return 3;
  const comp = e.m !== 'i' && e.eq !== 'body';
  if (goal === 'strength') return comp ? 5 : 3;
  if (exp === 'pro') return 4;
  return comp ? 4 : 3;
}
