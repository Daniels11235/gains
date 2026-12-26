# GAINS – Gym Tracker

Persönlicher Gym-Tracker als Web-App (PWA) fürs iPhone. Läuft komplett im Browser, die Daten bleiben auf dem Gerät.

## Ursprung
GAINS basiert auf [REPS](https://github.com/nameistzulang/reps) von Basti ([@nameistzulang](https://github.com/nameistzulang)).
Der Code wurde mit seiner Erlaubnis übernommen (Stand v28, Commit `344f20b`) und wird hier eigenständig weiterentwickelt. Danke, Basti!

## Installieren
1. Seite in **Safari** öffnen
2. Teilen-Symbol → **„Zum Home-Bildschirm“**
3. GAINS vom Home-Bildschirm starten: läuft im Vollbild und offline

## Features
- ~880 Übungen mit Bildern (Start- und Endposition als Animation), deutsche Namen für die gängigen Übungen
- Eigene Übungen mit Foto
- Trainingspläne, Live-Training mit Satz-Tracking, Pausentimer, Rekorden
- Progressions-Vorschläge (erst Wiederholungen, dann Gewicht)
- Kraft-Balance: Körperkarte zeigt, welche Muskeln im Verhältnis hinterherhängen
- Trainingsvolumen pro Muskel und Vergleiche (Brust/Rücken, Bizeps/Trizeps, Oberkörper/Beine …)
- Level, Muskel-Ränge, Wochen-Quests und Erfolge
- Ernährung: Open-Food-Facts-Suche, Barcode-Scanner, eigene Lebensmittel, Tagesziele mit Rechner
- Fortschrittsfotos, Körpergewicht, Backup-Export und -Import

## Aufbau
Reines HTML, CSS und JavaScript ohne Framework und ohne Build-Schritt.

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `js/app.js` | Start, Seitenwechsel, Profil und Einstellungen |
| `js/store.js` | Daten in IndexedDB, Backup, Schnappschüsse |
| `js/train.js`, `js/strength.js` | Training, Vorschläge, Kraft-Balance |
| `js/food.js`, `js/meals.js` | Ernährung |
| `js/game.js`, `js/rewards.js` | Level, Ränge, Quests, Erfolge |
| `sw.js` | Offline-Cache |

## Lokal starten
```bash
python3 -m http.server 8123
```
Danach http://localhost:8123 öffnen.

## Update ausrollen
Bei jeder Veröffentlichung `VERSION` in `sw.js` und `APP_BUILD` in `js/app.js` hochzählen, damit iPhones die neue Version laden.

## Quellen
- Übungen & Bilder: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Public Domain)
- Lebensmittel: [Open Food Facts](https://world.openfoodfacts.org) (ODbL)
- Barcode: [ZXing](https://github.com/zxing-js/library) (Apache 2.0)
