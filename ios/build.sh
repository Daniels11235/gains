#!/bin/sh
# Baut die iOS-App für den Simulator und zeigt nur Fehler, Warnungen und das Ergebnis. Aufruf: ios/build.sh [Geräte-ID]
cd "$(dirname "$0")"; export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
xcodebuild -project Zenit.xcodeproj -scheme Zenit -configuration Debug -destination "platform=iOS Simulator,$( [ -n "${1:-}" ] && echo "id=$1" || echo "name=iPhone 17" )" -derivedDataPath build CODE_SIGN_IDENTITY=- build 2>&1 | grep -E '(error|warning): |\*\* BUILD' | grep -v 'not stripping' | sort -u
