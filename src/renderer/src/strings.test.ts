import { describe, expect, it } from 'vitest'
import { groups } from '../../shared/commands'
import { strings } from './strings'

describe('strings', () => {
  it('names each menu in Urdu apart from the others and from a scene', () => {
    const menus = Object.values(groups).map((group) => group.ur)
    expect(new Set(menus).size).toBe(menus.length)
    expect(menus).not.toContain(strings.ur.sceneWord)
  })

  it('has every label in Urdu that it has in English, of the same kind', () => {
    const { en, ur } = strings
    expect(Object.keys(ur).sort()).toEqual(Object.keys(en).sort())
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(typeof ur[key], key).toBe(typeof en[key])
      if (typeof en[key] === 'string') expect(ur[key], key).not.toBe('')
    }
  })

  it('puts every value a label is given into its text, in both languages', () => {
    for (const lang of ['en', 'ur'] as const) {
      for (const [key, value] of Object.entries(strings[lang])) {
        if (typeof value !== 'function') continue
        // Numbers 7 and 1 (one and many), or two names.
        for (const args of value.length === 2
          ? [
              [7, 3],
              ['NAME', 'OTHER']
            ]
          : [[7], [1], ['NAME']]) {
          const text = (value as (...a: unknown[]) => string)(...args)
          for (const arg of args) {
            // `words` gets the number already written out as its first value.
            if (key === 'words' && arg === args[1]) continue
            expect(text, `${lang}.${key}(${args})`).toContain(String(arg))
          }
        }
      }
    }
  })
})
