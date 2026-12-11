#!/usr/bin/env bash
# Linux only. Run after `npm run build:linux`: installer sizes, then RAM (PSS) of all processes.
set -euo pipefail
cd "$(dirname "$0")/.."

find dist -maxdepth 1 -name '*.AppImage' -printf '%s %p\n' | awk '{printf "size %.1f MiB  %s\n", $1/1048576, $2}'

profile=$(mktemp -d)
setsid dist/linux-unpacked/rosewarq --user-data-dir="$profile" >/dev/null 2>&1 &
app=$!
trap 'kill -- -"$app" 2>/dev/null || true; sleep 1; rm -rf "$profile"' EXIT
sleep "${IDLE:-60}"

kill -0 "$app" # fail loudly if the app died
total=0
count=0
for pid in $(pgrep -s "$app"); do
  kb=$(awk '/^Pss:/ {print $2}' "/proc/$pid/smaps_rollup")
  total=$((total + kb))
  count=$((count + 1))
done
echo "RAM $((total / 1024)) MiB PSS across $count processes"
