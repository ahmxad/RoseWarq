import { getSchema, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import {
  type ChapterMeta,
  fromMarkdown,
  isLossless,
  MAX_NESTING,
  nesting,
  readerMarkdown,
  toMarkdown
} from './markdown'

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
  expect(isLossless(markdown, chapter), markdown).toBe(true)
  // Compare through JSON, and ignore list attributes the editor fills with defaults.
  const plain = JSON.parse(
    JSON.stringify(loaded.doc.content, (key, value) =>
      (key === 'attrs' && value && !('lang' in value) && !('id' in value)) ||
      (key === 'content' && !value?.length)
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

  it('keeps scene breaks between paragraphs of either direction', () => {
    const hr: JSONContent = { type: 'horizontalRule' }
    roundTrip(p(ur, text('پہلا منظر')), hr, p(en, text('Second scene')), hr, p(ur, text('آخر')))
    roundTrip(hr, p(ur, text('بعد')))
    const markdown = toMarkdown(
      { type: 'doc', content: [p(ur, text('ا')), hr, p(ur, text('ب'))] },
      chapter
    )
    expect(markdown.slice(markdown.indexOf('---\n\n') + 5)).toBe('ا\n\n---\n\nب\n')
  })

  it('keeps text that looks like Markdown syntax as text', () => {
    const lines = ['# a', '#', '- a', '+ a', '-', '---', '1. a', '2) a', '> a', '    a', '\ta']
    const more = ['* a', '<b>x</b>', '&amp;', '<!-- rw lang=en dir=ltr -->', '| a |', 'a_b `c`']
    more.push('&#39; &x; & &; <3 < /> <? <!', 'a &amp;amp; b </p> <?xml')
    roundTrip(...[...lines, ...more].map((line) => p(ur, text(line))))
    roundTrip(p(en, text('| a |'), { type: 'hardBreak' }, text('|---|')))
    roundTrip(p(en, text('title'), { type: 'hardBreak' }, text('===')))
  })

  it('writes & and < plainly where they cannot start an entity or a tag', () => {
    const markdown = toMarkdown(
      { type: 'doc', content: [p(ur, text('Tom & Jerry <3, a &amp; b, <b>'))] },
      chapter
    )
    expect(markdown.split('---\n\n')[1]).toBe('Tom & Jerry <3, a &amp;amp; b, &lt;b&gt;\n')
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

  it('writes the same file with or without a closing empty paragraph', () => {
    const list = wrap('bulletList', li(p(ur, text('ایک'))))
    expect(toMarkdown({ type: 'doc', content: [list, p(ur)] }, chapter)).toBe(
      toMarkdown({ type: 'doc', content: [list] }, chapter)
    )
  })

  it('gives each of several English paragraphs in a row its own marker', () => {
    const content = [p(en, text('one')), p(en, text('two')), h(2, en, text('three'))]
    roundTrip(...content, p(ur, text('چار')))
    const markdown = toMarkdown({ type: 'doc', content }, chapter)
    expect(markdown.match(/<!-- rw lang=en dir=ltr -->\n/g)).toHaveLength(3)
  })

  it('falls back to the book direction for a bad front matter value', () => {
    const { meta } = fromMarkdown('---\ntitle: x\nlang: ur\ndir: up\n---\nمتن', {
      lang: 'ur',
      dir: 'rtl'
    })
    expect(meta).toEqual({ title: 'x', lang: 'ur', dir: 'rtl' })
    // Quoted, as YAML tools may write it, or unknown: the book's language, never the raw text.
    for (const lang of ['"ur"', 'fr', 'ur" onload="x']) {
      const quoted = fromMarkdown(`---\ntitle: x\nlang: ${lang}\ndir: rtl\n---\nمتن`, {
        lang: 'en',
        dir: 'ltr'
      })
      expect(quoted.meta.lang).toBe('en')
    }
    const unclosed = fromMarkdown('---\ntitle: x\nمتن', { lang: 'en', dir: 'ltr' })
    expect(unclosed.meta).toEqual({ title: '', lang: 'en', dir: 'ltr' })
  })

  it('opens an empty chapter and a file without front matter', () => {
    expect(fromMarkdown('', { lang: 'ur', dir: 'rtl' }).doc.content).toEqual([p(ur)])
    expect(fromMarkdown('Hi\r\n', { lang: 'en', dir: 'ltr' }).doc.content).toEqual([
      p(en, text('Hi'))
    ])
  })
})

describe('round-trip guard', () => {
  it('flags what saving would change, and only that', () => {
    const front = '---\ntitle: x\nlang: en\ndir: ltr\n---\n'
    const same = [
      'A & B, snake_case',
      '* one\n* two\n\n\n\nend  ',
      '<!-- rw lang=ur dir=rtl -->\n&nbsp;'
    ]
    for (const body of same) expect(isLossless(front + body, chapter), body).toBe(true)

    const lost = [
      '| a |\n|---|\n| 1 |',
      '![map](map.png)',
      '```\ncode\n```',
      'a `b` c',
      '- [ ] task'
    ]
    const schema = getSchema([StarterKit])
    for (const body of lost) {
      expect(isLossless(front + body, chapter), body).toBe(false)
      // Even then the editor must be able to show it.
      const { doc } = fromMarkdown(front + body, chapter)
      expect(() => schema.nodeFromJSON(doc).check(), body).not.toThrow()
    }
    expect(isLossless('---\nauthor: me\n---\ntext', chapter)).toBe(false)
  })
})

describe('scenes', () => {
  const scene = (id: string, title = ''): JSONContent => ({ type: 'scene', attrs: { id, title } })

  it('keeps each scene with its id, title and text', () => {
    roundTrip(
      scene('k3f9a2b1'),
      p(ur, text('پہلا منظر')),
      wrap('bulletList', li(p(en, text('a list')))),
      scene('0abcd123', 'دوسرا "منظر" -->'),
      p(en, text('Second')),
      scene('zzzzzzzz', 'Empty'),
      p(ur)
    )
  })

  it('gives a scene with no text an empty line to write in, and writes it back the same', () => {
    const file =
      '---\ntitle: "x"\nlang: ur\ndir: rtl\n---\n\n<!-- rw scene id=aaaaaaaa title="" -->\n\n' +
      '<!-- rw scene id=bbbbbbbb title="B" -->\n\nا\n\n<!-- rw scene id=cccccccc title="" -->\n'
    const { meta, doc } = fromMarkdown(file, chapter)
    expect(doc.content?.map((node) => node.type)).toEqual([
      'scene',
      'paragraph',
      'scene',
      'paragraph',
      'scene',
      'paragraph'
    ])
    expect(toMarkdown(doc, meta)).toBe(file)
    expect(isLossless(file, chapter)).toBe(true)
  })

  it('writes a marker line per scene, around the text', () => {
    const doc = {
      type: 'doc',
      content: [scene('aaaaaaaa'), p(ur, text('ا')), scene('bbbbbbbb', 'B')]
    }
    expect(toMarkdown(doc, chapter).split('\n---\n\n')[1]).toBe(
      '<!-- rw scene id=aaaaaaaa title="" -->\n\nا\n\n<!-- rw scene id=bbbbbbbb title="B" -->\n'
    )
  })

  it('reads a chapter without markers exactly as before', () => {
    const file = '---\ntitle: "x"\nlang: ur\ndir: rtl\n---\n\nایک\n\n---\n\nدو\n'
    const { doc } = fromMarkdown(file, chapter)
    expect(doc.content?.map((node) => node.type)).toEqual([
      'paragraph',
      'horizontalRule',
      'paragraph'
    ])
    expect(toMarkdown(doc, chapter).endsWith('\n\nایک\n\n---\n\nدو\n')).toBe(true)
  })

  it('gives readers one break between scenes and no titles', () => {
    const types = (...lines: string[]): (string | undefined)[] =>
      readerMarkdown(`---\ntitle: ""\n---\n\n${lines.join('\n\n')}\n`, chapter).doc.content!.map(
        (node) => node.type
      )
    const at = (id: string): string => `<!-- rw scene id=${id} title="T" -->`
    const [rule, para] = ['horizontalRule', 'paragraph']
    expect(types(at('a'), 'x', at('b'), 'y')).toEqual([para, rule, para])
    // The writer's own break at either edge of a scene is not doubled.
    expect(types(at('a'), 'x', '---', at('b'), '---', 'y')).toEqual([para, rule, para])
    // Empty scenes add nothing; a plain chapter keeps its breaks as they are.
    expect(types(at('a'), at('b'), 'x', at('c'))).toEqual([para])
    expect(types('---', 'x', '---', '---', 'y')).toEqual([rule, para, rule, rule, para])
  })

  it('never reads typed marker text as a scene', () => {
    const typed = p(en, text('<!-- rw scene id=aaaaaaaa title="" -->'))
    const markdown = toMarkdown({ type: 'doc', content: [typed] }, chapter)
    expect(fromMarkdown(markdown, chapter).doc.content?.map((node) => node.type)).toEqual([
      'paragraph'
    ])
  })
})

describe('nesting limit', () => {
  const deep = (levels: number): Record<string, string> => ({
    bullets: '- '.repeat(levels) + 'x',
    numbers: '1. '.repeat(levels) + 'x',
    quotes: '> '.repeat(levels) + 'x',
    'tight quotes': '>'.repeat(levels) + 'x',
    indented: Array.from({ length: levels }, (_, i) => `${'  '.repeat(i)}- level ${i + 1}`).join(
      '\n'
    )
  })

  it(`opens ${MAX_NESTING} levels of lists and quotes`, () => {
    for (const [kind, body] of Object.entries(deep(MAX_NESTING))) {
      expect(nesting(body), kind).toBe(MAX_NESTING)
      expect(() => fromMarkdown(body, chapter), kind).not.toThrow()
    }
  })

  it('refuses one level more with a message, before parsing', () => {
    for (const [kind, body] of Object.entries(deep(MAX_NESTING + 1))) {
      expect(() => fromMarkdown(`---\ntitle: x\n---\n${body}`, chapter), kind).toThrow(
        `nests lists or quotes ${MAX_NESTING + 1} levels deep, and RoseWarq opens at most ${MAX_NESTING}`
      )
    }
  })

  it('counts ordinary text, front matter and mixed signs sensibly', () => {
    expect(nesting('plain\n\n# heading\n---')).toBe(0)
    expect(nesting('- a\n  - b\n    > c\n')).toBe(3)
    expect(nesting('> - 1. x')).toBe(3)
  })
})
