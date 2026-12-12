import { describe, expect, it } from 'vitest'
import { bookSchema } from './extensions'
import { activeHeading, depthOf, hasChildren, headingsOf, visibleHeadings } from './outline'

const schema = bookSchema('ur', 'rtl')
const h = (level: number, text: string, lang = 'ur', dir = 'rtl'): object => ({
  type: 'heading',
  attrs: { level, lang, dir },
  content: [{ type: 'text', text }]
})
const p = (text: string): object => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = schema.nodeFromJSON({
  type: 'doc',
  content: [
    p('intro'),
    h(1, 'پہلا حصہ'),
    p('text'),
    h(2, 'Rain', 'en', 'ltr'),
    h(3, 'بارش'),
    h(2, 'دھوپ'),
    { type: 'blockquote', content: [h(3, 'Quoted')] },
    h(1, 'دوسرا حصہ'),
    h(3, 'Deep')
  ]
})
const headings = headingsOf(doc)

describe('headingsOf', () => {
  it('lists the headings with their level, language, direction and parent', () => {
    expect(headings.map((x) => [x.level, x.text, x.parent])).toEqual([
      [1, 'پہلا حصہ', -1],
      [2, 'Rain', 0],
      [3, 'بارش', 1],
      [2, 'دھوپ', 0],
      [3, 'Quoted', 3],
      [1, 'دوسرا حصہ', -1],
      [3, 'Deep', 5]
    ])
    expect(headings[1]).toMatchObject({ lang: 'en', dir: 'ltr' })
    expect(headings[0]).toMatchObject({ lang: 'ur', dir: 'rtl' })
    expect(doc.nodeAt(headings[2].pos)?.textContent).toBe('بارش')
    expect(headings.map((_, i) => depthOf(headings, i))).toEqual([0, 1, 2, 1, 2, 0, 1])
    expect(headings.map((_, i) => hasChildren(headings, i))).toEqual([
      true,
      true,
      false,
      true,
      false,
      true,
      false
    ])
  })

  it('has no headings in a chapter of paragraphs', () => {
    expect(headingsOf(schema.nodeFromJSON({ type: 'doc', content: [p('a')] }))).toEqual([])
  })
})

describe('activeHeading', () => {
  it('is the last heading at or before the caret', () => {
    expect(activeHeading(headings, 0)).toBe(-1)
    expect(activeHeading(headings, headings[0].pos)).toBe(0)
    expect(activeHeading(headings, headings[2].pos + 2)).toBe(2)
    expect(activeHeading(headings, doc.content.size)).toBe(6)
  })
})

describe('visibleHeadings', () => {
  it('hides headings under a collapsed one', () => {
    expect(visibleHeadings(headings, '', new Set())).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(visibleHeadings(headings, '', new Set([1]))).toEqual([0, 1, 3, 4, 5, 6])
    expect(visibleHeadings(headings, '', new Set([0]))).toEqual([0, 5, 6])
  })

  it('keeps matching headings and the headings they are under, ignoring case', () => {
    expect(visibleHeadings(headings, 'بارش', new Set([0]))).toEqual([0, 1, 2])
    expect(visibleHeadings(headings, ' rain ', new Set())).toEqual([0, 1])
    expect(visibleHeadings(headings, 'حصہ', new Set())).toEqual([0, 5])
    expect(visibleHeadings(headings, 'none', new Set())).toEqual([])
  })
})
