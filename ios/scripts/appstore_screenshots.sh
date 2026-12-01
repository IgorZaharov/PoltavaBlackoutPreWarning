#!/usr/bin/env bash
# App Store screenshots (docs/ios/IOS_PORT_PLAN.md, milestone M7) on one booted simulator, Ukrainian and English.
# Usage: appstore_screenshots.sh <simulator-udid> <output-dir>
# The simulator decides the size: an iPhone 17 Pro Max (or 16 Pro Max) gives the 6.9" set (1320x2868),
# an iPhone 14 Plus (or 13 Pro Max) the 6.5" set (1284x2778). The status bar is set to 9:41 by the caller.
#
# UI only: plain simulator captures, uploaded as they are. No captions, frames, marketing text or edited
# pixels (App Review guideline 2.3.3 and 5.6): every screen is one a reviewer can open in the build.
# The schedule screens show the built-in demo (ios/App/DemoSchedule.swift, labelled «ДЕМО»), which is what
# a fresh install shows anywhere, also on CI runners outside Ukraine where www.poe.pl.ua does not answer.
#
# Uses the CI launch arguments of a Debug build (ios/App/LaunchArgs.swift; the App Store build ignores them).
# The app must be freshly installed: the demo is shown while no queue or address is saved, so the shots with
# saved addresses come last.
set -uo pipefail

UDID="$1"
OUT="$2"
BUNDLE=ua.blackout.prewarning.poltava
mkdir -p "$OUT"
FAILED=0

shot() {
  local name="$1"; shift
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  if ! xcrun simctl launch "$UDID" "$BUNDLE" "$@" >/dev/null; then
    echo "launch failed: $name"; FAILED=$((FAILED + 1)); return 1
  fi
  sleep "${WAIT:-6}"
  if xcrun simctl io "$UDID" screenshot "$OUT/$name.png" >/dev/null; then echo "  $name.png"; else echo "screenshot failed: $name"; FAILED=$((FAILED + 1)); fi
}

# Empty store: the demo on the main page, the address and workplace search, Help.
for lang in uk en; do
  WAIT=10 shot "$lang-01-main" -ZTLang "$lang" -ZTPage 0
  WAIT=8 shot "$lang-02-schedule" -ZTLang "$lang" -ZTPage 0 -ZTScroll main-hero
  WAIT=8 shot "$lang-03-day" -ZTLang "$lang" -ZTPage 0 -ZTScroll main-schedule
  WAIT=12 shot "$lang-04-lookup" -ZTLang "$lang" -ZTLookup 1
  WAIT=18 shot "$lang-05-streets" -ZTLang "$lang" -ZTLookup 1 -ZTPicker street
  WAIT=18 shot "$lang-06-company" -ZTLang "$lang" -ZTLookup 1 -ZTPicker company
  WAIT=8 shot "$lang-07-help" -ZTLang "$lang" -ZTPage 2
done

# Two queue-only addresses seeded into the empty store: the address list with its alert switches.
for lang in uk en; do
  WAIT=10 shot "$lang-08-addresses" -ZTLang "$lang" -ZTSeedQueues 5.2,3.1 -ZTPage 1
done

xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true

# App Store Connect accepts only exact sizes; print what this simulator produced.
for f in "$OUT"/*.png; do
  [ -e "$f" ] || continue
  w=$(sips -g pixelWidth "$f" | awk '/pixelWidth/ {print $2}')
  h=$(sips -g pixelHeight "$f" | awk '/pixelHeight/ {print $2}')
  echo "$(basename "$f") ${w}x${h}"
done
echo "$(ls "$OUT" | wc -l | tr -d ' ') App Store screenshots in $OUT"
if [ "$FAILED" -gt 0 ]; then echo "::error::$FAILED App Store screenshots failed"; exit 1; fi
