// Importing files adds chapters after the book's own, never over an existing file.
import type { FileHandle } from 'fs/promises'
import { mkdir, readdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openBook } from '../../src/main/bookFiles'
import { decode, IMPORT_LIMITS, importChapters, readSources } from '../../src/main/importFiles'
import { chapterFile, createTestBook, english, urdu } from '../support/factories'
import { tempDir } from '../support/tempDir'

// The listed temporary-file writes fail (counted from 1 after `fail()`), as when the disk fills up.
const failing = vi.hoisted(() => ({ opened: 0, at: [] as number[] }))
vi.mock('fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('fs/promises')>()
  const open = async (...args: Parameters<typeof real.open>): Promise<FileHandle> => {
    const file = await real.open(...args)
    if (args[1] === 'wx' && failing.at.includes(++failing.opened)) {
      file.writeFile = async () => {
        throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' })
      }
    }
    return file
  }
  return { ...real, default: { ...real, open }, open }
})
const fail = (...at: number[]): void => {
  failing.opened = 0
  failing.at = at
}

const utf16 = (text: string, bigEndian: boolean): Buffer => {
  const body = Buffer.from(text, 'utf16le')
  return bigEndian
    ? Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(body).swap16()])
    : Buffer.concat([Buffer.from([0xff, 0xfe]), body])
}

describe('decoding a file', () => {
  it('reads UTF-8 with or without a byte order mark, and UTF-16 with one', () => {
    const text = `${urdu}‌\n${english}`
    expect(decode(Buffer.from(text))).toBe(text)
    expect(decode(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]))).toBe(text)
    expect(decode(utf16(text, false))).toBe(text)
    expect(decode(utf16(text, true))).toBe(text)
    expect(decode(Buffer.alloc(0))).toBe('')
  })

  it('refuses other encodings and binary files instead of guessing', () => {
    // Windows-1256 Urdu, Latin-1 and a cut-off UTF-8 letter.
    for (const bytes of [[0xc7, 0xe1, 0xd1], [0x63, 0x61, 0x66, 0xe9], [0xd8]]) {
      expect(() => decode(Buffer.from(bytes))).toThrow('not UTF-8')
    }
    expect(() => decode(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]))).toThrow('not text')
    expect(() => decode(Buffer.from([0xff, 0xfe, 0x41]))).toThrow('cut off')
  })
})

describe('reading the picked files', () => {
  it('gives each name with its text or its reason, in order, and leaves the files alone', async () => {
    const dir = await tempDir()
    const files = {
      'one.md': `# ${english}\n`,
      'دو.TXT': urdu,
      'picture.png': 'x',
      'latin1.txt': Buffer.from([0x63, 0x61, 0x66, 0xe9])
    }
    for (const [name, data] of Object.entries(files)) await writeFile(join(dir, name), data)
    await mkdir(join(dir, 'folder.md'))
    const paths = [...Object.keys(files), 'folder.md', 'missing.txt'].map((n) => join(dir, n))
    const sources = await readSources(paths)
    expect(sources.map((s) => s.name)).toEqual([...Object.keys(files), 'folder.md', 'missing.txt'])
    expect(sources[0]).toEqual({ name: 'one.md', format: 'md', text: files['one.md'] })
    expect(sources[1]).toEqual({ name: 'دو.TXT', format: 'txt', text: urdu })
    expect(sources[2].error).toContain('Only .md and .txt')
    expect(sources[3].error).toContain('not UTF-8')
    expect(sources[4].error).toContain('not a file')
    expect(sources[5].error).toBeTruthy()
    expect(await readFile(join(dir, 'one.md'), 'utf8')).toBe(files['one.md'])
  })

  it('refuses files and batches over the limits, without reading them', async () => {
    const dir = await tempDir()
    const big = Buffer.alloc(IMPORT_LIMITS.fileBytes + 1, 'a')
    await writeFile(join(dir, 'big.txt'), big)
    const part = Buffer.alloc(IMPORT_LIMITS.fileBytes, 'a')
    const names = ['1.txt', '2.txt', '3.txt', '4.txt', '5.txt']
    for (const name of names) await writeFile(join(dir, name), part)
    const sources = await readSources(['big.txt', ...names].map((n) => join(dir, n)))
    expect(sources[0].error).toContain('larger than 5 MB')
    expect(sources.slice(1, 5).every((s) => !s.error)).toBe(true)
    expect(sources[5].error).toContain('Together the files are larger than 20 MB')

    const many = Array.from({ length: IMPORT_LIMITS.files + 1 }, (_, i) => join(dir, `${i}.md`))
    for (const path of many) await writeFile(path, 'x')
    const all = await readSources(many)
    expect(all.filter((s) => s.error)).toHaveLength(1)
    expect(all.at(-1)!.error).toContain('At most 100 files')
  })
})

describe('adding imported chapters', () => {
  beforeEach(() => fail())

  it('appends them in order with new ids, and the book opens with their titles', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const texts = ['---\ntitle: "ایک"\n---\n\nمتن\n', '---\ntitle: "Two"\n---\n\nText\n']
    expect(await importChapters(root, texts)).toEqual([3, 4])
    const { book, titles } = await openBook(root)
    expect(book.chapters).toEqual([1, 2, 3, 4])
    expect(titles).toMatchObject({ 3: 'ایک', 4: 'Two' })
    expect(await readFile(join(root, chapterFile(4)), 'utf8')).toBe(texts[1])
  })

  it('skips ids with an unlisted chapter file, notes or snapshots, and never overwrites', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    // Listed: 1 and 5. Not listed, but 2 has a chapter file, 3 notes and 4 snapshots.
    const book = JSON.parse(await readFile(join(root, 'book.json'), 'utf8'))
    await writeFile(join(root, 'book.json'), JSON.stringify({ ...book, chapters: [1, 5] }))
    await writeFile(join(root, chapterFile(5)), '---\ntitle: "5"\n---\n')
    await mkdir(join(root, 'notes', 'chapters'), { recursive: true })
    await writeFile(join(root, 'notes', chapterFile(3)), 'old notes')
    await mkdir(join(root, '.rosewarq', 'snapshots', '0004'), { recursive: true })
    const unlisted = await readFile(join(root, chapterFile(2)), 'utf8')
    expect(await importChapters(root, ['a', 'b', 'c'])).toEqual([6, 7, 8])
    expect(await readFile(join(root, chapterFile(2)), 'utf8')).toBe(unlisted)
    expect((await openBook(root)).book.chapters).toEqual([1, 5, 6, 7, 8])
  })

  it('changes nothing and removes its own files when a write fails', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}] })
    const before = await readFile(join(root, 'book.json'), 'utf8')
    // The second chapter file.
    fail(2)
    await expect(importChapters(root, ['a', 'b', 'c'])).rejects.toThrow(
      /^Nothing was imported: ENOSPC/
    )
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(before)
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])

    // book.json itself.
    fail(3)
    await expect(importChapters(root, ['a', 'b'])).rejects.toThrow('Nothing was imported')
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(before)
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])
  })

  it('refuses anything but a non-empty list of texts within the limits', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const huge = 'a'.repeat(IMPORT_LIMITS.batchBytes + 1)
    for (const texts of [null, 'x', [], [1], ['a', null], { 0: 'a' }, [huge, huge]]) {
      await expect(importChapters(root, texts)).rejects.toThrow('Not a list of chapters')
    }
    expect(
      await importChapters(
        root,
        Array.from({ length: IMPORT_LIMITS.files }, () => 'x')
      )
    ).toHaveLength(IMPORT_LIMITS.files)
    await expect(
      importChapters(
        root,
        Array.from({ length: IMPORT_LIMITS.files + 1 }, () => 'x')
      )
    ).rejects.toThrow('Not a list')
  })
})
