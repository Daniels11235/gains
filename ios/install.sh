#!/bin/sh
# Baut die fertige App und installiert sie auf dem angeschlossenen iPhone.
# Vorher einmalig: Apple-ID in Xcode eintragen (Einstellungen, Accounts), iPhone verbinden, Entwicklermodus einschalten.
set -eu
cd "$(dirname "$0")"; export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
J=$(mktemp); trap 'rm -f "$J"' EXIT; xcrun devicectl list devices --json-output "$J" >/dev/null 2>&1 || true
DEV=$(python3 -I -c '
import json,sys
try: L=json.load(open(sys.argv[1]))["result"]["devices"]
except Exception: L=[]
for d in L:
    h=d.get("hardwareProperties",{})
    if h.get("reality")=="physical" and h.get("deviceType")=="iPhone": print(h.get("udid","")); break
' "$J")
[ -n "$DEV" ] || { echo "Kein iPhone gefunden. Mit Kabel anschließen, entsperren und auf „Vertrauen“ tippen."; exit 1; }
# Das Team steht nur in Xcode, nie im Projekt: Das Repository ist öffentlich.
TEAM=${TEAM:-$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | sed -n 's/.*teamID = "\{0,1\}\([A-Z0-9]\{10\}\)"\{0,1\};.*/\1/p' | head -1)}
[ -n "$TEAM" ] || { echo "Keine Apple-ID in Xcode gefunden. Xcode, Einstellungen, Accounts, Plus, Apple-ID."; exit 1; }
echo "Baue für dein iPhone …"; LOG=build/install.log; mkdir -p build
if ! xcodebuild -project Zenit.xcodeproj -scheme Zenit -configuration Release -destination "id=$DEV" -derivedDataPath build -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" build > "$LOG" 2>&1; then grep -E 'error:' "$LOG" | sort -u | head -12; echo "Der Bau hat nicht geklappt. Alles steht in ios/$LOG"; exit 1; fi
echo "Installiere …"; xcrun devicectl device install app --device "$DEV" build/Build/Products/Release-iphoneos/Zenit.app >> "$LOG" 2>&1 || { tail -5 "$LOG"; exit 1; }
echo "Fertig. Beim ersten Mal auf dem iPhone: Einstellungen, Allgemein, VPN und Geräteverwaltung, deiner Apple-ID vertrauen. Danach die App öffnen."
