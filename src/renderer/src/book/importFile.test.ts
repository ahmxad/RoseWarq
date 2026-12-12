import { describe, expect, it } from 'vitest'
import { readTitle } from '../../../shared/frontMatter'
import { chapterText, type ImportItem, prepareImport, titleFromName } from './importFile'
import { fromMarkdown, isLossless } from './markdown'

const urduBook: { lang: string; dir: 'ltr' | 'rtl' } = { lang: 'ur', dir: 'rtl' }
const urdu = 'یہ ایک چھوٹا سا گاؤں تھا۔'
const english = 'The village was small.'

const item = (name: string, text: string, book = urduBook): ImportItem => {
  const format = name.endsWith('.txt') ? 'txt' : 'md'
  const result = prepareImport({ name, format, text }, book)
  if ('error' in result) throw new Error(result.error)
  return result as ImportItem
}

// Each block's direction and text, as the editor opens the chapter.
const blocks = (text: string): [string, string][] =>
  (fromMarkdown(text, urduBook).doc.content ?? []).map((node) => [
    node.attrs?.dir,
    (node.content ?? []).map((child) => child.text ?? '\n').join('')
  ])

describe('titles', () => {
  it('come from the file name without its extension, without control characters', () => {
    expect(titleFromName('باب اول.md')).toBe('باب اول')
    expect(titleFromName('notes.v2.txt')).toBe('notes.v2')
    expect(titleFromName('\u0007odd\tname .txt')).toBe('odd name')
  })

  it('can be changed before the import, in the file only', () => {
    const chapter = item('one.txt', english)
    expect(readTitle(chapterText(chapter, ' پہلا\n'))).toBe('پہلا')
    expect(chapterText(chapter, 'x')).toContain(english)
  })
})

describe('importing Markdown', () => {
  it('gives each paragraph its own direction and the chapter that of its first words', () => {
    const chapter = item(
      'mixed.md',
      `# ${english}\n\n${urdu}\n\n- **bold** and *italic*\n\n> ${urdu}\n`
    )
    expect(chapter).toMatchObject({ title: 'mixed', dir: 'ltr', warnings: [] })
    expect(blocks(chapter.text).slice(0, 2)).toEqual([
      ['ltr', english],
      ['rtl', urdu]
    ])
    expect(chapter.text).toContain('**bold** and *italic*')
    expect(chapter.text).toContain(`<!-- rw lang=ur dir=rtl -->\n${urdu}`)
    expect(isLossless(chapter.text, urduBook)).toBe(true)
    expect(chapter.words).toBeGreaterThan(10)
    expect(chapter.excerpt.startsWith(english)).toBe(true)
  })

  it('keeps a RoseWarq chapter as it is, but for the title and line endings', () => {
    const file = `---\r\ntitle: "پرانا"\r\nlang: en\r\ndir: ltr\r\n---\r\n\r\n${english}\r\n\r\n<!-- rw lang=ur dir=rtl -->\r\n${urdu}\u200c\r\n`
    const chapter = item('x.md', file)
    expect(chapter.title).toBe('پرانا')
    expect(chapter.text).toBe(file.replace(/\r\n/g, '\n'))
    expect(chapter.warnings).toEqual([])
  })

  it('keeps unknown front matter and content the editor cannot keep, and says so', () => {
    const file = `---\ntitle: Draft\nauthor: A. Writer\ntags: [one, two]\n---\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n${urdu}\n`
    const chapter = item('draft.md', file)
    expect(chapter.warnings).toEqual([
      { kind: 'frontMatter', keys: ['author', 'tags'] },
      { kind: 'lossy' }
    ])
    expect(chapter.text).toBe(file.replace('title: Draft', 'title: "Draft"'))
  })

  it('adds front matter to a file the editor cannot keep that has none', () => {
    const file = `${english}\n\n![image](a.png)\n`
    const chapter = item('pic.md', file)
    expect(chapter.warnings).toEqual([{ kind: 'lossy' }])
    expect(chapter.text).toBe(`---\ntitle: "pic"\nlang: en\ndir: ltr\n---\n\n${file}`)
  })

  it('reports a language RoseWarq does not have', () => {
    const chapter = item('fr.md', `---\nlang: fr\ndir: ltr\n---\n\nBonjour\n`)
    expect(chapter.warnings).toContainEqual({ kind: 'language', lang: 'fr' })
  })

  it('refuses a file nested too deep to open, and an empty one is only noted', () => {
    const deep = prepareImport(
      { name: 'deep.md', format: 'md', text: '>'.repeat(101) + ' x' },
      urduBook
    )
    expect(deep).toMatchObject({ name: 'deep.md', error: expect.stringContaining('nests') })
    expect(item('empty.md', '').warnings).toEqual([{ kind: 'empty' }])
    const unreadable = { name: 'x.md', error: 'not UTF-8' }
    expect(prepareImport(unreadable, urduBook)).toBe(unreadable)
  })
})

describe('importing text', () => {
  it('makes blank lines paragraphs and single newlines line breaks, each with its direction', () => {
    const file = `\uFEFF${urdu}\r\nدوسری سطر\r\n\r\n\r\n${english}\r\n   \r\n12345\n`
    const chapter = item('notes.txt', file)
    expect(chapter).toMatchObject({ title: 'notes', format: 'txt', dir: 'rtl', warnings: [] })
    expect(blocks(chapter.text)).toEqual([
      ['rtl', `${urdu}\nدوسری سطر`],
      ['ltr', english],
      ['rtl', '12345']
    ])
  })

  it('keeps text that looks like Markdown or HTML as plain text', () => {
    const tricky = [
      '# not a heading',
      '1. not a list',
      '- nor this',
      '*not italic* **nor bold**',
      '<b>tag</b> & &amp;',
      '> no quote',
      '---',
      'a\\b `c` [d](e) _f_'
    ]
    const chapter = item('tricky.txt', tricky.join('\n\n'))
    expect(chapter.warnings).toEqual([])
    expect(blocks(chapter.text).map(([, text]) => text)).toEqual(tricky)
  })

  it('keeps tabs and indentation', () => {
    const text = 'first line\n    indented\n\tand tabbed'
    expect(blocks(item('i.txt', '\tTabbed\n\n' + text).text)).toEqual([
      ['ltr', '\tTabbed'],
      ['ltr', text]
    ])
  })

  it('keeps ZWNJ, harakat and Arabic letter forms exactly', () => {
    const text = 'می\u200cخواهم سَبَق كتابي'
    expect(blocks(item('z.txt', text).text)).toEqual([['rtl', text]])
  })

  it('reports text it cannot read back exactly instead of hiding it', () => {
    // Spaces at the end of a line before a line break are not kept.
    const chapter = item('spaces.txt', 'first line  \nnext line')
    expect(chapter.warnings).toContainEqual({ kind: 'changed' })
  })

  it('uses the book direction for text with no letters', () => {
    expect(item('n.txt', '123 456').dir).toBe('rtl')
    expect(item('n.txt', '123 456', { lang: 'en', dir: 'ltr' }).dir).toBe('ltr')
    expect(item('e.txt', '').warnings).toEqual([{ kind: 'empty' }])
  })
})
