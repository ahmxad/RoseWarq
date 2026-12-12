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
})
