// The window's frame: the app draws its own title bar and keeps the system's window buttons.
import type { BrowserWindowConstructorOptions } from 'electron'
import type { Theme } from '../shared/settings'

// CSS pixels. The window buttons stop 1px short, above the bar's bottom border; the page reads
// their height from env(titlebar-area-height).
export const TITLEBAR_HEIGHT = 36

// The page background of each theme (--canvas in main.css), painted before the page loads.
export const backgrounds: Record<Theme, string> = {
  light: '#ecebe5',
  dark: '#171b1a',
  sepia: '#e9e0d0',
  blush: '#f3eaee'
}

// The title bar's ground (--sidebar, --surface in focus mode) and --ink, from main.css, so the
// window buttons sit on the same color as the bar around them.
const bar: Record<Theme, { sidebar: string; surface: string; ink: string }> = {
  light: { sidebar: '#f2f1eb', surface: '#faf9f5', ink: '#252822' },
  dark: { sidebar: '#1b211f', surface: '#202624', ink: '#e9eee9' },
  sepia: { sidebar: '#f0e7d7', surface: '#f8f1e3', ink: '#302a21' },
  blush: { sidebar: '#f7f0f3', surface: '#fcf8f9', ink: '#3a2c33' }
}

export const overlayColors = (
  theme: Theme,
  focus: boolean
): { color: string; symbolColor: string } => ({
  color: focus ? bar[theme].surface : bar[theme].sidebar,
  symbolColor: bar[theme].ink
})

// macOS keeps its traffic lights, centered in the bar; Windows and Linux draw their buttons over
// the page's top right corner (Window Controls Overlay).
export function chromeOptions(
  platform: NodeJS.Platform,
  theme: Theme
): BrowserWindowConstructorOptions {
  if (platform === 'darwin') {
    return {
      titleBarStyle: 'hidden',
      titleBarOverlay: true,
      trafficLightPosition: { x: 12, y: (TITLEBAR_HEIGHT - 16) / 2 }
    }
  }
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...overlayColors(theme, false), height: TITLEBAR_HEIGHT - 1 }
  }
}
