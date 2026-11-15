#!/bin/sh
# Runs every Maestro flow on the "Oncesaid iPhone 17 Pro" simulator against Metro on 8163 and
# the API on 8162 (`pnpm api`), which has the seeded test accounts.
# Screenshots land in $QA_OUT (default .scratchpad/qa/latest), flat, one per screen.
set -eu
cd "$(dirname "$0")"
DEVICE="Oncesaid iPhone 17 Pro"
OUT="${QA_OUT:-../../../.scratchpad/qa/latest}"

UDID=$(xcrun simctl list devices available | grep "$DEVICE (" | head -1 | grep -oE '[0-9A-F-]{36}' || true)
if [ -z "$UDID" ]; then
    echo "No simulator called \"$DEVICE\". Create it with xcrun simctl create." >&2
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

RUN="$OUT/run"
rm -rf "$RUN"
mkdir -p "$RUN"
status=0
maestro --device "$UDID" test --test-output-dir "$RUN" "${@:-.}" || status=$?
find "$RUN" -path "*takeScreenshot*" -name "*.png" -exec cp {} "$OUT/" \;
exit "$status"
