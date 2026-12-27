# Zenit – Kraft, Laufen, Alltag

![Logo](icons/icon-192.png)

Persönlicher Fitness-Tracker fürs iPhone, als Web-App (PWA) und als iOS-App aus demselben Code. Verbindet Krafttraining, Laufen, Ernährung und Erholung. Auf Deutsch und Englisch. Kein Konto, keine Cloud, kein Tracking: Die Daten bleiben auf dem Gerät.

*Personal fitness tracker for iPhone combining strength, running, food and recovery. German and English, no account, no cloud, your data stays on your device.*

## Als Web-App installieren
1. Seite in **Safari** öffnen
2. Teilen-Symbol → **„Zum Home-Bildschirm“**
3. Zenit vom Home-Bildschirm starten: läuft im Vollbild und offline

## Als iOS-App bauen
Die iOS-App im Ordner `ios/` zeigt dieselbe Oberfläche und ergänzt, was nur eine echte App kann: Dynamic Island, Widgets, Mitteilungen, Kontrollzentrum, Apple Health und geführte Intervalle mit Ansage bei gesperrtem Bildschirm.

1. In Xcode unter *Einstellungen → Accounts* die eigene Apple-ID eintragen (eine kostenlose reicht)
2. iPhone per Kabel anschließen, entsperren, „Vertrauen“ tippen und unter *Einstellungen → Datenschutz & Sicherheit* den *Entwicklermodus* einschalten
3. `ios/install.sh` ausführen: baut und installiert die App
4. Einmalig auf dem iPhone unter *Einstellungen → Allgemein → VPN & Geräteverwaltung* der eigenen Apple-ID vertrauen

Mit kostenloser Apple-ID läuft die App 7 Tage, dann `ios/install.sh` erneut ausführen. Die Daten bleiben erhalten. Meldet Xcode eine vergebene Kennung, `BUNDLE_BASE` im Projekt sowie die App-Gruppe in `ios/Config/*.entitlements` und `ios/Shared/Model.swift` anpassen. Das Projekt heißt aus technischen Gründen weiter `FORM.xcodeproj`.

Für den Simulator genügt `ios/build.sh`. Die Web-Dateien wandern beim Bauen von selbst ins App-Paket.

## Features

**Coach**
- Plan-Check für Kraft, Laufen und Erholung nach festen, nachvollziehbaren Regeln, Vorschläge zum Antippen
- Eigene Pläne aus Text einfügen, zum Beispiel aus Notizen oder von einer KI
- Freie Fragen beantwortet Apples KI direkt auf dem iPhone, oder man kopiert einen fertigen Text für ChatGPT und Co.

**Gesundheit** (iOS-App)
- Schlaf, Schritte, Ruhepuls, HRV und Läufe aus Apple Health, nur lesend
- Auffälligkeiten im Vergleich zu den eigenen Werten, Vorschlag für die Schlafenszeit

**Heute**
- Zuerst, was heute dran ist, mit einem Knopf zum Starten. Darunter Tagesform, Essen, Woche auf einen Blick
- Tages-Check mit Schlaf, Energie, Muskelkater und Ruhepuls, dazu Gewohnheiten
- Pausen für Krankheit, Verletzung und Urlaub, ohne die Serie zu verlieren

**Laufen**
- Import von FIT, GPX, TCX und CSV, auch als ZIP oder GZ (Garmin, Strava, Zepp, Apple Health, Polar, Suunto, Coros, komoot, adidas), mit Erkennung von Doppelten
- Kilometerzeiten, Pulszonen, Bestzeiten, Strecke und Höhenprofil
- Einschätzung: Leistungsstand, Prognosen von 5 km bis Marathon, Umfang, Intensität, Tempo bei gleichem Puls
- Laufplan bis zum Wettkampf, der auf Krafttage Rücksicht nimmt, sich anpasst und in den Kalender kann
- Ziel-Check und Renneinteilung mit Steigungen
- Intervall-Timer mit Ansage, zum Beispiel für das norwegische 4 × 4

**Kraft**
- ~880 Übungen mit Bildern, deutsche Namen für die gängigen Übungen, eigene Übungen mit Foto
- Pläne passend zu Ziel, Trainingstagen, Erfahrung, Geräten und Lieblingsübungen
- Live-Training mit Satz-Tracking, Pausentimer, Rekorden und Vorschlägen zur Steigerung
- Kraft-Balance, Trainingsvolumen und Vergleiche pro Muskel

**Ernährung**
- Open-Food-Facts-Suche, Barcode-Scanner, Favoriten, eigene Mahlzeiten, Wochenansicht
- Trainings- und Ruhetage, Läufe anrechnen, Vorschläge fürs Kalorienziel

**Motivation und Daten**
- Level, Muskel-Ränge, Wochen-Quests passend zum Ziel, Erfolge in Stufen, Monatsrückblick
- Gemeinsame Belastung aus Kraft und Laufen, Fortschrittsfotos, Körpergewicht
- Verschlüsseltes Backup über das Teilen-Menü (z. B. iCloud Drive) mit Erinnerung

Alle Prognosen und Bewertungen sind Schätzungen aus üblichen Formeln (Daniels, Karvonen, Banister, Minetti) und kein ärztlicher Rat.

## Aufbau
Reines HTML, CSS und JavaScript ohne Framework und ohne Build-Schritt.

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `js/app.js` | Start, Seitenwechsel, Profil und Einstellungen |
| `js/today.js`, `js/recovery.js` | Startseite, Tages-Check, Gewohnheiten, Pausen |
| `js/formats.js`, `js/activity.js` | Dateien lesen, Kennzahlen je Einheit, Doppelte |
| `js/run.js`, `js/runplan.js`, `js/runui.js` | Lauf-Auswertung, Laufplan, Oberfläche |
| `js/train.js`, `js/strength.js` | Krafttraining, Vorschläge, Kraft-Balance |
| `js/onboarding.js`, `js/goals.js`, `js/planner.js` | Einrichtung, Ziele, Kraftpläne |
| `js/food.js`, `js/meals.js`, `js/nutrition.js` | Ernährung: Oberfläche, Ideen, Rechnung |
| `js/game.js`, `js/month.js`, `js/rewards.js` | Level, Ränge, Quests, Erfolge, Monatsrückblick |
| `js/store.js`, `js/backup.js` | Daten in IndexedDB, Backup, Erinnerung, Schnappschüsse |
| `js/coach.js`, `js/plancheck.js`, `js/plantext.js` | Coach, Plan-Check, Pläne aus Text |
| `js/health.js`, `js/guide.js` | Apple Health, geführte Intervalle |
| `js/i18n.js`, `js/lang/en.js` | Sprache: Deutsch steht im Code, Englisch im Wörterbuch |
| `js/native.js`, `ios/` | Brücke zur iOS-App und die App selbst |
| `sw.js` | Offline-Cache |

Die App hieß früher GAINS. Speichernamen und die Adresse `/gains/` sind geblieben, damit Daten und alte Backups weiter funktionieren.

## Lokal starten
```bash
python3 -m http.server 8123
```
Danach http://localhost:8123 öffnen.

## Tests
Laufen direkt in Node (ab Version 22), ohne zusätzliche Pakete:
```bash
node --test tests/
```
Der Bedientest klickt sich in einem unsichtbaren Chrome durch jede Funktion, auf Deutsch und Englisch:
```bash
node tests/ui/run.mjs
```

## Werkzeuge
- `node tools/i18n.mjs` zeigt Texte ohne englische Übersetzung
- `node tools/icons.mjs` zeichnet Logo, App-Symbole und Startbilder neu
- `node tools/name.mjs "Neuer Name"` benennt die App um, Daten und Backups bleiben gültig

## Update ausrollen
Bei jeder Veröffentlichung `VERSION` in `sw.js` und `APP_BUILD` in `js/app.js` hochzählen, damit iPhones die neue Version laden.

## Quellen
- Übungen & Bilder: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Public Domain)
- Lebensmittel: [Open Food Facts](https://world.openfoodfacts.org) (ODbL)
- Barcode: [ZXing](https://github.com/zxing-js/library) (Apache 2.0)
