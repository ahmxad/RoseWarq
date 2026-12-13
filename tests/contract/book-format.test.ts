// The book folder format is a promise to every book already written: book.json, the chapter files
// and the paragraph marker. A change here must be deliberate, with a new formatVersion.
import { cp, readdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { openBook, readBook } from '../../src/main/bookFiles'
import { readPlan, writePlan } from '../../src/main/plan'
import { fromMarkdown, isLossless, toMarkdown } from '../../src/renderer/src/book/markdown'
import { chapterFile } from '../support/factories'
import { tempDir } from '../support/tempDir'

const golden = join(__dirname, '../fixtures/books/v1-mixed')
const valid = {
  formatVersion: 1,
  title: 'x',
  lang: 'ur',
  dir: 'rtl',
  font: 'Lora Variable',
  chapters: [1]
}

async function bookWith(json: string): Promise<string> {
  const root = await tempDir()
  await writeFile(join(root, 'book.json'), json)
  return root
}

describe('book.json, version 1', () => {
  it('opens the golden book with its order and titles', async () => {
    expect(await openBook(golden)).toEqual({
      book: {
        formatVersion: 1,
        title: 'دو زبانیں',
        lang: 'ur',
        dir: 'rtl',
        font: 'Lora Variable',
        chapters: [2, 1]
      },
      titles: { 1: 'پہلا باب: "گاؤں"', 2: 'Chapter Two' },
      scenes: { 1: [], 2: [] }
    })
  })

  it('reads a file with a BOM and keys it does not know', async () => {
    const root = await bookWith('﻿' + JSON.stringify({ ...valid, author: 'me' }))
    expect(await readBook(root)).toMatchObject(valid)
  })

  const bad: [string, unknown][] = [
    ['formatVersion', { ...valid, formatVersion: 0 }],
    ['formatVersion', { ...valid, formatVersion: 2.5 }],
    ['formatVersion', { ...valid, formatVersion: '1' }],
    ['title', { ...valid, title: undefined }],
    ['title', { ...valid, title: 7 }],
    ['lang', { ...valid, lang: 'fr' }],
    ['dir', { ...valid, dir: 'auto' }],
    ['font', { ...valid, font: null }],
    ['chapters', { ...valid, chapters: [] }],
    ['chapters', { ...valid, chapters: [0] }],
    ['chapters', { ...valid, chapters: [1.5] }],
    ['chapters', { ...valid, chapters: ['1'] }],
    ['chapters', { ...valid, chapters: '1' }],
    ['formatVersion', null],
    ['formatVersion', []]
  ]
  for (const [field, json] of bad) {
    it(`refuses a bad "${field}" (${JSON.stringify(json)?.slice(0, 60)}) and changes nothing`, async () => {
      const text = JSON.stringify(json)
      const root = await bookWith(text)
      await expect(readBook(root)).rejects.toThrow(`"${field}"`)
      expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(text)
    })
  }

  it('opens version 2 (a book with scenes) and refuses a newer one by name', async () => {
    expect(await readBook(await bookWith(JSON.stringify({ ...valid, formatVersion: 2 })))).toEqual({
      ...valid,
      formatVersion: 2
    })
    const newer = JSON.stringify({ ...valid, formatVersion: 3 })
    const root = await bookWith(newer)
    await expect(readBook(root)).rejects.toThrow('saved by a newer RoseWarq (format 3)')
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(newer)
  })

  it('refuses invalid JSON and a book whose chapter file is missing, and writes nothing', async () => {
    await expect(readBook(await bookWith('{ "formatVersion": 1,'))).rejects.toThrow(
      'not valid JSON'
    )
    const root = await tempDir()
    await cp(golden, root, { recursive: true })
    const { rm } = await import('fs/promises')
    await rm(join(root, chapterFile(1)))
    await expect(openBook(root)).rejects.toThrow('ENOENT')
    expect(await readdir(join(root, 'chapters'))).toEqual(['0002.md'])
  })
})

describe('chapter files', () => {
  it('keeps every golden chapter byte for byte through the editor', async () => {
    const { book } = await openBook(golden)
    for (const id of book.chapters) {
      const text = await readFile(join(golden, chapterFile(id)), 'utf8')
      const { meta, doc } = fromMarkdown(text, book)
      expect(toMarkdown(doc, meta), chapterFile(id)).toBe(text)
      expect(isLossless(text, book)).toBe(true)
    }
  })

  it('names chapter files with four digits', () => {
    expect([1, 12, 345, 6789].map(chapterFile)).toEqual(
      ['0001', '0012', '0345', '6789'].map((name) => join('chapters', `${name}.md`))
    )
  })

  it('writes the marker as <!-- rw lang=xx dir=ltr|rtl --> on the line before a paragraph', () => {
    const p = (lang: string, dir: string, text: string): object => ({
      type: 'paragraph',
      attrs: { lang, dir },
      content: [{ type: 'text', text }]
    })
    const doc = { type: 'doc', content: [p('en', 'ltr', 'English'), p('ur', 'rtl', 'اردو')] }
    expect(toMarkdown(doc, { title: '', lang: 'ur', dir: 'rtl' }).split('---\n\n')[1]).toBe(
      '<!-- rw lang=en dir=ltr -->\nEnglish\n\nاردو\n'
    )
    expect(toMarkdown(doc, { title: '', lang: 'en', dir: 'ltr' }).split('---\n\n')[1]).toBe(
      'English\n\n<!-- rw lang=ur dir=rtl -->\nاردو\n'
    )
  })

  it('gives the marked paragraphs of the golden book their language and direction', async () => {
    const text = await readFile(join(golden, chapterFile(1)), 'utf8')
    const { doc } = fromMarkdown(text, { lang: 'ur', dir: 'rtl' })
    const attrs: string[] = []
    JSON.stringify(doc, (key, value) => {
      if (key === 'attrs' && value?.lang) attrs.push(`${value.lang}/${value.dir}`)
      return value
    })
    expect(attrs).toEqual(['ur/rtl', 'ur/rtl', 'en/ltr', 'ur/rtl', 'en/ltr', 'ur/rtl'])
  })
})

// Synopsis and status beside the book, by chapter id. book.json and the chapters stay version 1.
describe('.rosewarq/planning.json, version 1', () => {
  it('is written in this exact form, and never changes the book', async () => {
    const root = await tempDir()
    await cp(golden, root, { recursive: true })
    const before = await Promise.all(
      ['book.json', chapterFile(1), chapterFile(2)].map((f) => readFile(join(root, f)))
    )
    await writePlan(root, 2, { synopsis: 'پہلی سطر\nSecond line', status: 'writing' })
    await writePlan(root, 1, { synopsis: '', status: 'done' })
    expect(await readFile(join(root, '.rosewarq', 'planning.json'), 'utf8')).toBe(
      [
        '{',
        '  "formatVersion": 1,',
        '  "chapters": {',
        '    "1": {',
        '      "status": "done"',
        '    },',
        '    "2": {',
        '      "synopsis": "پہلی سطر\\nSecond line",',
        '      "status": "writing"',
        '    }',
        '  }',
        '}',
        ''
      ].join('\n')
    )
    const after = await Promise.all(
      ['book.json', chapterFile(1), chapterFile(2)].map((f) => readFile(join(root, f)))
    )
    expect(after).toEqual(before)
  })

  it('reads a file written by hand, with a BOM and keys it does not know', async () => {
    const root = await tempDir()
    await cp(golden, root, { recursive: true })
    const { mkdir } = await import('fs/promises')
    await mkdir(join(root, '.rosewarq'))
    const file = { formatVersion: 1, note: 'x', chapters: { 2: { synopsis: 's', tag: 1 } } }
    await writeFile(join(root, '.rosewarq', 'planning.json'), '\uFEFF' + JSON.stringify(file))
    expect((await readPlan(root)).plans).toEqual({ 2: { synopsis: 's', status: null } })
  })
})
