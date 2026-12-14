import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { themes } from '../shared/settings'
import { backgrounds, chromeOptions, overlayColors, TITLEBAR_HEIGHT } from './window'

// The value of `token` in the block of main.css that sets `theme`.
const css = readFileSync(join(__dirname, '../renderer/src/assets/main.css'), 'utf8')
const selectors = {
  light: ':root,',
  sepia: ":root[data-theme='sepia']",
  dark: ":root[data-theme='dark']",
  blush: ":root[data-theme='blush']"
}
const token = (theme: (typeof themes)[number], name: string): string => {
  const block = css.slice(css.indexOf(selectors[theme]))
  return block.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))![1]
}

describe('window chrome', () => {
  it('keeps the traffic lights on macOS, centered in the bar', () => {
    expect(chromeOptions('darwin', 'dark')).toEqual({
      titleBarStyle: 'hidden',
      titleBarOverlay: true,
      trafficLightPosition: { x: 12, y: 10 }
    })
  })

  it('draws the system buttons over the bar on Windows and Linux, above its border', () => {
    for (const platform of ['win32', 'linux'] as const) {
      expect(chromeOptions(platform, 'sepia')).toEqual({
        titleBarStyle: 'hidden',
        titleBarOverlay: { ...overlayColors('sepia', false), height: TITLEBAR_HEIGHT - 1 }
      })
    }
  })

  it('uses the colors main.css gives the bar, its text and the page', () => {
    for (const theme of themes) {
      expect(overlayColors(theme, false)).toEqual({
        color: token(theme, 'sidebar'),
        symbolColor: token(theme, 'ink')
      })
      expect(overlayColors(theme, true).color).toBe(token(theme, 'surface'))
      expect(backgrounds[theme]).toBe(token(theme, 'canvas'))
    }
  })
})
