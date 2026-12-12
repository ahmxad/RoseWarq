import { extensions, getSchema } from '@tiptap/core'
import { EditorState } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { bookExtensions } from './extensions'
import { findKey, findPlugin, findMatches, findState, matchAfter, replaceMatches } from './find'

const schema = getSchema([
  ...bookExtensions('ur'),
  extensions.TextDirection.configure({ direction: 'rtl' })
])
const plain = { caseSensitive: false, wholeWord: false }

const text = (value: string, ...marks: string[]): object => ({
  type: 'text',
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {})
})
const para = (attrs: object, ...content: object[]): object => ({
  type: 'paragraph',
  attrs: { lang: 'ur', dir: 'rtl', dirSet: 'auto', ...attrs },
  content
})
const docOf = (...content: object[]): ReturnType<typeof schema.nodeFromJSON> =>
  schema.nodeFromJSON({ type: 'doc', content })
const found = (doc: ReturnType<typeof docOf>, matches: { from: number; to: number }[]): string[] =>
  matches.map(({ from, to }) => doc.textBetween(from, to))

describe('findMatches', () => {
  it('finds literal text in every paragraph, heading, list item and quote', () => {
    const doc = docOf(
      para({}, text('a cat')),
      { type: 'heading', attrs: { level: 2 }, content: [text('Cat')] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [para({}, text('cat.'))] }] },
      { type: 'blockquote', content: [para({}, text('(cat)'))] }
    )
    expect(found(doc, findMatches(doc, 'cat', plain))).toEqual(['cat', 'Cat', 'cat', 'cat'])
    expect(findMatches(doc, 'cat', { ...plain, caseSensitive: true })).toHaveLength(3)
    expect(findMatches(doc, '', plain)).toEqual([])
    // Regular-expression characters are only text.
    expect(found(doc, findMatches(doc, '(cat)', plain))).toEqual(['(cat)'])
    expect(findMatches(doc, 'c.t', plain)).toEqual([])
  })

  it('matches whole words only when asked, with Urdu marks and ZWNJ inside words', () => {
    const doc = docOf(
      para({}, text('کتاب کتابیں')),
      para({}, text('کتابِ دل')),
      para({}, text('cat category')),
      para({}, text('کتاب‌خانہ'))
    )
    const whole = { ...plain, wholeWord: true }
    expect(findMatches(doc, 'کتاب', plain)).toHaveLength(4)
    expect(found(doc, findMatches(doc, 'کتاب', whole))).toEqual(['کتاب'])
    expect(found(doc, findMatches(doc, 'cat', whole))).toEqual(['cat'])
  })

  it('never folds Arabic-script letters: ی and ي stay different', () => {
    const doc = docOf(para({}, text('یہ')), para({}, text('يہ')))
    expect(findMatches(doc, 'یہ', plain)).toEqual([{ from: 1, to: 3 }])
  })

  it('finds a match that crosses bold and plain text, and keeps positions after a line break', () => {
    const doc = docOf(
      para({}, text('the bo', 'bold'), text('ok'), { type: 'hardBreak' }, text('book'))
    )
    expect(found(doc, findMatches(doc, 'book', plain))).toEqual(['book', 'book'])
  })

  it('searches only inside a range', () => {
    const doc = docOf(para({}, text('ab ab ab')))
    expect(findMatches(doc, 'ab', plain, { from: 3, to: 9 })).toEqual([
      { from: 4, to: 6 },
      { from: 7, to: 9 }
    ])
  })
})

describe('replaceMatches', () => {
  const apply = (doc: ReturnType<typeof docOf>, query: string, by: string): object => {
    const state = EditorState.create({ doc })
    return replaceMatches(state.tr, findMatches(doc, query, plain), by).doc.toJSON()
  }

  it('keeps marks, language, direction and ZWNJ around the replaced text', () => {
    const doc = docOf(
      para(
        { lang: 'en', dir: 'ltr', dirSet: 'manual' },
        text('old ', 'bold'),
        text('old', 'italic'),
        text(' کتاب‌خانہ')
      )
    )
    expect(apply(doc, 'old', 'newer')).toEqual(
      docOf(
        para(
          { lang: 'en', dir: 'ltr', dirSet: 'manual' },
          text('newer ', 'bold'),
          text('newer', 'italic'),
          text(' کتاب‌خانہ')
        )
      ).toJSON()
    )
  })

  it('gives a match across formats the marks of its first character', () => {
    const doc = docOf(para({}, text('a bo', 'bold'), text('ok b')))
    expect(apply(doc, 'book', 'tome')).toEqual(
      docOf(para({}, text('a tome', 'bold'), text(' b'))).toJSON()
    )
  })

  it('deletes matches when the replacement is empty, and replaces Urdu exactly', () => {
    const doc = docOf(para({}, text('کتاب اور کتاب')))
    expect(apply(doc, 'کتاب ', '')).toEqual(docOf(para({}, text('اور کتاب'))).toJSON())
    expect(apply(doc, 'کتاب', 'قلم')).toEqual(docOf(para({}, text('قلم اور قلم'))).toJSON())
  })
})

describe('matchAfter', () => {
  it('gives the first match at or after a position, wrapping around', () => {
    const matches = [
      { from: 2, to: 4 },
      { from: 8, to: 10 }
    ]
    expect(matchAfter(matches, 0)).toBe(0)
    expect(matchAfter(matches, 5)).toBe(1)
    expect(matchAfter(matches, 9)).toBe(0)
    expect(matchAfter([], 1)).toBe(-1)
  })
})

describe('the find plugin', () => {
  it('follows edits, keeps the current match in range and maps the search range', () => {
    let state = EditorState.create({
      doc: docOf(para({}, text('ab ab ab'))),
      plugins: [findPlugin()]
    })
    const set = (meta: object): void => {
      state = state.apply(state.tr.setMeta(findKey, meta))
    }
    set({ query: 'ab', current: 2 })
    expect(findState(state).matches).toHaveLength(3)
    expect(findState(state).current).toBe(2)
    expect(findState(state).decorations.find()).toHaveLength(3)
    // Deleting the last match moves the current one back.
    state = state.apply(state.tr.delete(6, 9))
    expect(findState(state)).toMatchObject({ current: 1, matches: [{}, {}] })
    // A range follows text typed before it.
    set({ within: { from: 4, to: 6 } })
    state = state.apply(state.tr.insertText('xx', 1))
    expect(findState(state).within).toEqual({ from: 6, to: 8 })
    expect(findState(state).matches).toEqual([{ from: 6, to: 8 }])
    // Unrelated transactions change nothing.
    const before = findState(state)
    state = state.apply(state.tr.setMeta('other', 1))
    expect(findState(state)).toBe(before)
    set({ query: 'zz' })
    expect(findState(state)).toMatchObject({ matches: [], current: -1 })
  })

  it('has an empty state in an editor without it', () => {
    expect(findState(EditorState.create({ schema })).query).toBe('')
  })
})
