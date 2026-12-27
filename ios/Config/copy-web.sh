#!/bin/sh
# Legt die Web-App ins App-Paket. Quelle ist immer der Projektordner, es gibt also nur einen Stand.
set -eu
FROM="$SRCROOT/.."; TO="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/web"
mkdir -p "$TO"
for d in css js data fonts icons img models vendor; do /usr/bin/rsync -a --delete --exclude '.*' --exclude friends.js --exclude start "$FROM/$d/" "$TO/$d/"; done
cp "$FROM/index.html" "$FROM/manifest.webmanifest" "$TO/"
