import { describe, expect, it } from 'vitest'
import { defaults, validSettings } from './settings'

describe('validSettings', () => {
  it('gives the defaults for anything that is not an object', () => {
    for (const raw of [null, undefined, 3, 'x', []]) expect(validSettings(raw)).toEqual(defaults)
  })

  it('keeps valid values', () => {
    const valid = {
      theme: 'sepia',
      uiLang: 'ur',
      fontSize: 24,
      lineHeight: 2.5,
      recent: ['/a', '/b']
    }
    expect(validSettings(valid)).toEqual(valid)
  })

  it('replaces each bad value with its default', () => {
    const raw = { theme: 'neon', uiLang: 'fr', fontSize: 400, lineHeight: '2', recent: 'x' }
    expect(validSettings(raw)).toEqual(defaults)
    expect(validSettings({ theme: 'dark', fontSize: Number.NaN }).fontSize).toBe(defaults.fontSize)
  })

  it('keeps five distinct recent paths', () => {
    const raw = { recent: ['/1', '/1', 2, '', '/2', '/3', '/4', '/5', '/6'] }
    expect(validSettings(raw).recent).toEqual(['/1', '/2', '/3', '/4', '/5'])
  })

  it('accepts the limits themselves and drops unknown keys', () => {
    // As read from settings.json, where "__proto__" is an ordinary key.
    const raw = JSON.parse('{"fontSize":14,"lineHeight":3,"extra":1,"__proto__":{"theme":"dark"}}')
    expect(validSettings(raw)).toEqual({ ...defaults, fontSize: 14, lineHeight: 3 })
    expect(validSettings({ fontSize: 40, lineHeight: 1.6 })).toMatchObject({
      fontSize: 40,
      lineHeight: 1.6
    })
    for (const fontSize of [13.9, 40.1, Infinity, -20]) {
      expect(validSettings({ fontSize }).fontSize, String(fontSize)).toBe(defaults.fontSize)
    }
  })
})
