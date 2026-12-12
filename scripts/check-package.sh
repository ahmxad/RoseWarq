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
for license in NotoNastaliqUrdu-OFL.txt Lora-OFL.txt RoseWarq-Apache-2.0.txt; do
  [ -s "$app/resources/licenses/$license" ] || { echo "missing license $license" >&2; exit 1; }
done
echo "fonts and licenses packaged"
IDLE="${IDLE:-15}" scripts/measure.sh
