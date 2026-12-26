// Ernährungs-Rechnung: Bedarf, Tagesziele und was sich daraus ableitet.
// Reine Logik, keine Oberfläche.
import { goalOf } from './goals.js';

export const ACT = [
  [1.2, 'Wenig Bewegung', 'Bürojob, kaum Sport'],
  [1.375, 'Leicht aktiv', 'Bürojob und 1 bis 3 Trainings pro Woche'],
  [1.55, 'Aktiv', '3 bis 5 Trainings pro Woche'],
  [1.725, 'Sehr aktiv', '6 bis 7 Trainings oder körperlicher Job'],
];

// Grundumsatz nach Mifflin-St Jeor
export const bmrOf = ({ w, h, a, sex }) => (w && h && a ? 10 * w + 6.25 * h - 5 * a + (sex === 'w' ? -161 : 5) : null);
// Darunter schlägt GAINS nie etwas vor
export const kcalFloor = (d) => Math.max(bmrOf(d) || 0, d.sex === 'w' ? 1200 : 1500);

// Kalorien auf Makros verteilen: Protein nach Ziel, Fett 0,9 g je kg, der Rest sind Kohlenhydrate
export function macrosFor(kcal, w, goal) {
  const p = Math.round(w * goalOf(goal).p), f = Math.round(w * 0.9);
  return { kcal, p, c: Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4)), f };
}

export function calcNeeds({ w, h, a, sex, act, goal }) {
  const bmr = bmrOf({ w, h, a, sex });
  if (!bmr) return null;
  const tdee = bmr * act;
  const floor = kcalFloor({ w, h, a, sex });
  let kcal = Math.round((tdee + goalOf(goal).adj) / 10) * 10;
  const clamped = kcal < floor;
  if (clamped) kcal = Math.round(floor / 10) * 10;
  const weekly = ((kcal - tdee) * 7) / 7700; // kg pro Woche
  return { bmr: Math.round(bmr), tdee: Math.round(tdee / 10) * 10, ...macrosFor(kcal, w, goal), weekly, clamped };
}
