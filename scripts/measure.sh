#!/usr/bin/env bash
# Linux only. Run after `npm run build:linux`: installer sizes, then RAM (PSS) of all processes.
# Usage: [RUNS=3] [IDLE=60] scripts/measure.sh [book folder]
# Each run starts the app with a fresh profile, waits IDLE seconds, then sums the PSS of every
# process in its session. With RUNS > 1 it also prints the median (use an odd number).
set -euo pipefail
shopt -s inherit_errexit
book=()
if [ -n "${1:-}" ]; then
  [ -f "$1/book.json" ] || { echo "no book.json in $1" >&2; exit 1; }
  book=("--book=$(realpath "$1")")
fi
cd "$(dirname "$0")/.."

find dist -maxdepth 1 -name '*.AppImage' -printf '%s %p\n' | awk '{printf "size %.1f MiB  %s\n", $1/1048576, $2}'

# Prints "<MiB> <processes>". A subshell, so its trap cleans up after each run.
once() (
  profile=$(mktemp -d)
  setsid dist/linux-unpacked/rosewarq --user-data-dir="$profile" "${book[@]}" >/dev/null 2>&1 &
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
  echo "$((total / 1024)) $count"
)

runs=${RUNS:-1}
results=()
for ((run = 1; run <= runs; run++)); do
  line=$(once)
  read -r mib count <<<"$line"
  results+=("$mib")
  echo "${1:-no book}: RAM $mib MiB PSS across $count processes"
done
if [ "$runs" -gt 1 ]; then
  median=$(printf '%s\n' "${results[@]}" | sort -n | awk '{a[NR] = $1} END {print a[int((NR + 1) / 2)]}')
  echo "${1:-no book}: median RAM $median MiB PSS of $runs runs (${results[*]})"
fi
