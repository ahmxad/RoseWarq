import type { JSONContent } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { type ChapterMeta, fromMarkdown, toMarkdown } from './markdown'

const chapter: ChapterMeta = { title: 'باب: "اول"', lang: 'ur', dir: 'rtl' }
const ur = { lang: 'ur', dir: 'rtl' }
const en = { lang: 'en', dir: 'ltr' }

const text = (value: string, ...marks: string[]): JSONContent =>
  marks.length
    ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
    : { type: 'text', text: value }
const block = (type: string, attrs: object, content: JSONContent[]): JSONContent =>
  content.length
    ? { type, attrs: { ...attrs, dirSet: 'auto' }, content }
    : { type, attrs: { ...attrs, dirSet: null } }
const p = (attrs: object, ...content: JSONContent[]): JSONContent =>
  block('paragraph', attrs, content)
const h = (level: number, attrs: object, ...content: JSONContent[]): JSONContent =>
  block('heading', { level, ...attrs }, content)
const wrap = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content })
const li = (...content: JSONContent[]): JSONContent => wrap('listItem', ...content)

const roundTrip = (...content: JSONContent[]): void => {
  const markdown = toMarkdown({ type: 'doc', content }, chapter)
  const loaded = fromMarkdown(markdown, { lang: 'en', dir: 'ltr' })
  expect(loaded.meta).toEqual(chapter)
  // Compare through JSON, and ignore list attributes the editor fills with defaults.
  const plain = JSON.parse(
    JSON.stringify(loaded.doc.content, (key, value) =>
      (key === 'attrs' && value && !('lang' in value)) || (key === 'content' && !value.length)
        ? undefined
        : value
    )
  )
  expect(plain, markdown).toEqual(content)
}

describe('chapter Markdown', () => {
  it('keeps per-paragraph lang/dir, bold, italic and headings', () => {
    roundTrip(
      h(1, ur, text('سرخی')),
      h(2, en, text('A heading #')),
      p(ur, text('یہ '), text('موٹا', 'bold'), text(' اور '), text('ترچھا', 'italic')),
      p(en, text('Plain '), text('both', 'bold', 'italic'), text(' end')),
      p({ lang: 'ur', dir: 'ltr' }, text('override')),
      p(ur),
      p(ur),
      h(3, en),
      p(ur, text('آخر'))
    )
  })

  it('keeps lists and quotes with mixed directions', () => {
    roundTrip(
      wrap('bulletList', li(p(ur, text('ایک'))), li(p(en, text('two')))),
      wrap('orderedList', li(p(en, text('one')), wrap('bulletList', li(p(ur, text('اندر')))))),
      wrap('bulletList', li(p(en, text('tight'))), li(p(en, text('list')))),
      wrap('blockquote', wrap('orderedList', li(p(en, text('in a quote'))))),
      wrap('bulletList', li(p(ur)), li(p(en, text('a'), { type: 'hardBreak' }, text('b')))),
      wrap('blockquote', p(en, text('quoted')), p(ur, text('اقتباس'))),
      p(ur, text('بعد'))
    )
  })

  it('keeps text that looks like Markdown syntax as text', () => {
    const lines = ['# a', '#', '- a', '+ a', '-', '---', '1. a', '2) a', '> a', '    a', '\ta']
    const more = ['* a', '<b>x</b>', '&amp;', '<!-- rw lang=en dir=ltr -->', '| a |', 'a_b `c`']
    roundTrip(...[...lines, ...more].map((line) => p(ur, text(line))))
    roundTrip(p(en, text('| a |'), { type: 'hardBreak' }, text('|---|')))
    roundTrip(p(en, text('title'), { type: 'hardBreak' }, text('===')))
  })

  it('writes the marker only for paragraphs that differ from the chapter', () => {
    const markdown = toMarkdown(
      { type: 'doc', content: [p(ur, text('اردو')), p(en, text('English'))] },
      chapter
    )
    expect(markdown).toBe(
      '---\ntitle: "باب: \\"اول\\""\nlang: ur\ndir: rtl\n---\n\n' +
        'اردو\n\n<!-- rw lang=en dir=ltr -->\nEnglish\n'
    )
  })

  it('opens an empty chapter and a file without front matter', () => {
    expect(fromMarkdown('', { lang: 'ur', dir: 'rtl' }).doc.content).toEqual([p(ur)])
    expect(fromMarkdown('Hi\r\n', { lang: 'en', dir: 'ltr' }).doc.content).toEqual([
      p(en, text('Hi'))
    ])
  })
})
