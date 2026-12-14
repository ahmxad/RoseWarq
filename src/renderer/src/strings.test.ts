import { describe, expect, it } from 'vitest'
import { groups } from '../../shared/commands'
import { strings } from './strings'

describe('strings', () => {
  it('names each menu in Urdu apart from the others and from a scene', () => {
    const menus = Object.values(groups).map((group) => group.ur)
    expect(new Set(menus).size).toBe(menus.length)
    expect(menus).not.toContain(strings.ur.sceneWord)
  })

  it('mentions links in a delete question only when there are some', () => {
    const { en, ur } = strings
    expect(en.deleteSceneExplain(1, 0)).toBe('The scene and its 1 word leave the chapter.')
    expect(en.deleteSceneExplain(5, 2)).toBe(
      'The scene and its 5 words leave the chapter, with its links to 2 references.'
    )
    expect(en.deleteRefExplain(0)).toBe('Its notes are deleted. This cannot be undone.')
    expect(en.deleteRefExplain(1)).toContain('unlinked from 1 chapter or scene.')
    for (const text of [ur.deleteSceneExplain(3, 0), ur.deleteRefExplain(0)]) {
      expect(text).not.toMatch(/ربط|الگ/)
    }
    expect(ur.deleteSceneExplain(3, 1)).toContain('1 حوالے سے اس کے ربط سمیت')
  })

  // Every label at any depth (the Studio's labels are grouped), by its path.
  const labels = (value: unknown, path = ''): [string, unknown][] =>
    typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, each]) => labels(each, path ? `${path}.${key}` : key))
      : [[path, value]]

  it('has every label in Urdu that it has in English, of the same kind', () => {
    const en = new Map(labels(strings.en))
    const ur = new Map(labels(strings.ur))
    expect([...ur.keys()].sort()).toEqual([...en.keys()].sort())
    for (const [path, value] of en) {
      expect(typeof ur.get(path), path).toBe(typeof value)
      if (typeof value === 'string') expect(ur.get(path), path).not.toBe('')
    }
  })

  it('puts every value a label is given into its text, in both languages', () => {
    for (const lang of ['en', 'ur'] as const) {
      for (const [key, value] of labels(strings[lang])) {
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
