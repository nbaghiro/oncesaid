#!/bin/sh
# Generates the sample journal's audio and peaks from sample-journal.json with macOS speech, then
# transcribes each file with SpeechTranscriber, using the app's own word timing code. The seed
# (src/seed.ts) puts the result in a test account's backup. Needs macOS 26 with Xcode 26, and Node.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$here/audio" "$here/peaks" "$here/transcripts"

node -e '
const journal = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
for (const entry of journal.entries) console.log(entry.name + "\t" + entry.text);
' "$here/sample-journal.json" | while IFS="$(printf '\t')" read -r name text; do
    say -v Samantha -r 170 -o "$work/$name.aiff" "$text"
    afconvert -f m4af -d aac@44100 -c 1 -b 64000 "$work/$name.aiff" "$here/audio/$name.m4a"
    afconvert -f WAVE -d LEI16@44100 -c 1 "$work/$name.aiff" "$work/$name.wav"
    node "$here/make-peaks.mjs" "$work/$name.wav" "$here/peaks/$name.bin"
    echo "made $name"
done

xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos26.0" \
    "$here/../../app/modules/transcribe/ios/TranscriptWords.swift" "$here/transcribe-fixtures.swift" \
    -o "$work/transcribe"
"$work/transcribe" "$here/audio" "$here/transcripts"
