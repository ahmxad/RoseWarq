#!/usr/bin/env bash
# Linux only. Run after electron-builder: checks the unpacked app has its fonts and licenses, then
# starts it and fails if it does not stay up (measure.sh). Needs a display: use xvfb-run in CI.
set -euo pipefail
cd "$(dirname "$0")/.."
app=dist/linux-unpacked
files=$(npx --no-install @electron/asar list "$app/resources/app.asar")
for font in NotoNastaliqUrdu- lora-latin-wght-normal- lora-latin-wght-italic-; do
  grep -q "/out/renderer/assets/$font" <<<"$files" || { echo "missing font $font" >&2; exit 1; }
done
for license in NotoNastaliqUrdu-OFL.txt Lora-OFL.txt RoseWarq-Apache-2.0.txt THIRD-PARTY-NOTICES.md; do
  [ -s "$app/resources/licenses/$license" ] || { echo "missing license $license" >&2; exit 1; }
done
echo "fonts and licenses packaged"

# The page reaches main over IPC: opening a book from the command line adds it to recent books.
work=$(mktemp -d)
node scripts/make-test-book.mjs "$work/book" 200 1 >/dev/null
setsid "$app/rosewarq" --user-data-dir="$work/profile" --book="$work/book" >/dev/null 2>&1 &
pid=$!
for _ in $(seq 30); do
  grep -qF "$work/book" "$work/profile/settings.json" 2>/dev/null && break
  sleep 1
done
# Quietly: bash would report the app being killed.
{ kill -- -"$pid" && wait "$pid"; } 2>/dev/null || true
grep -qF "$work/book" "$work/profile/settings.json" || { echo "the packaged page could not open a book over IPC" >&2; rm -rf "$work"; exit 1; }
rm -rf "$work"
echo "packaged page opened a book over IPC"
IDLE="${IDLE:-15}" scripts/measure.sh
