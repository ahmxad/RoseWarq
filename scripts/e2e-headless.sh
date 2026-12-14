#!/bin/sh
# The E2E tests on a virtual X display (Xvfb), so the test windows never show on the desktop or take
# its keyboard. Linux only, as on CI. Extra arguments go to Playwright.
# Not Chromium's own headless platform: Electron crashes there on a window with a title bar overlay.
set -e
if ! command -v xvfb-run >/dev/null 2>&1; then
  echo "test:e2e:headless needs xvfb-run. Install Xvfb, e.g. Fedora: sudo dnf install xorg-x11-server-Xvfb;" >&2
  echo "Debian/Ubuntu: sudo apt-get install xvfb. Or run npm run test:e2e (windows on the desktop)." >&2
  exit 1
fi
# In a Wayland session Electron opens its windows on the desktop's compositor even under xvfb-run;
# without one to reach and with an X11 session type, it can only use the virtual X display.
unset WAYLAND_DISPLAY
export XDG_SESSION_TYPE=x11
npx electron-vite build
exec xvfb-run -a -s '-screen 0 2560x1600x24' npx playwright test --project=e2e "$@"
