#!/bin/sh
# Compiles TranscriptWords with its check for macOS and runs it. Needs Xcode 26 on macOS 26.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos26.0" \
    "$here/ios/TranscriptWords.swift" "$here/ios/TranscriptWordsCheck.swift" \
    -o "$out/check"
"$out/check"
