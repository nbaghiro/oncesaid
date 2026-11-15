#!/bin/sh
# Captures every screen with flow/gallery.yaml on the "Oncesaid iPhone 17 Pro" simulator against
# Metro on 8163 and the API on 8162 (`pnpm api`), then builds shots/ and index.html. Needs Maestro,
# cwebp and Node. The flow starts from a fresh install and leaves the seeded account's journal
# restored on the phone, with backup off.
set -eu
cd "$(dirname "$0")"
DEVICE="Oncesaid iPhone 17 Pro"
UDID=$(xcrun simctl list devices available | grep "$DEVICE (" | head -1 | grep -oE '[0-9A-F-]{36}' || true)
if [ -z "$UDID" ]; then
    echo "No simulator called \"$DEVICE\"." >&2
    exit 1
fi
xcrun simctl boot "$UDID" 2>/dev/null || true
if ! curl -s http://localhost:8163/status | grep -q running; then
    echo "Metro isn't running on 8163. Start it with pnpm --filter app start." >&2
    exit 1
fi
if ! curl -s http://localhost:8162/health | grep -q '"ok":true'; then
    echo "The API isn't running on 8162. Start it with pnpm api." >&2
    exit 1
fi
xcrun simctl status_bar "$UDID" override --time "9:41" --dataNetwork wifi --wifiMode active \
    --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState discharging --batteryLevel 100
run="$(mktemp -d)"
(cd flow && maestro --device "$UDID" test gallery.yaml --test-output-dir "$run")
node make-gallery.mjs "$(find "$run" -type d -name takeScreenshot | head -1)"
npx prettier --write index.html >/dev/null
rm -rf "$run"
