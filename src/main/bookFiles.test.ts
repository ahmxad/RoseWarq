import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  addChapter,
  createBook,
  inside,
  openBook,
  readChapter,
  renameChapter,
  setChapters,
  setFont,
  writeChapter
} from './bookFiles'

let temporary: string
let root: string
beforeEach(async () => {
  temporary = await mkdtemp(join(tmpdir(), 'rw-'))
  root = await mkdtemp(join(temporary, 'book-'))
})
afterEach(() => rm(temporary, { recursive: true, force: true }))

describe('book folder', () => {
  it('rejects paths that leave the folder', async () => {
    for (const path of ['..', '../x', 'chapters/../../x', temporary, '/etc/passwd']) {
      await expect(inside(root, path), path).rejects.toThrow('outside')
    }
    await expect(inside(root, 'chapters/0001.md')).resolves.toContain('0001.md')
    await expect(inside(root, '..notes')).resolves.toContain('..notes')
  })

  // Creating symlinks needs extra rights on Windows.
  it.skipIf(process.platform === 'win32')('rejects symlinks that leave the folder', async () => {
    await createBook(root, 'ur')
    await rm(join(root, 'chapters'), { recursive: true })
    await symlink(temporary, join(root, 'chapters'))
    await expect(writeChapter(root, 1, 'x')).rejects.toThrow('outside')
    await expect(readChapter(root, 1)).rejects.toThrow('outside')
    await expect(addChapter(root)).rejects.toThrow('outside')
    expect(await readdir(temporary)).toHaveLength(1)
  })

  it('creates, saves and reopens, leaving no temporary files', async () => {
    await createBook(root, 'ur')
    await writeChapter(root, 1, 'متن')
    expect(await readChapter(root, 1)).toBe('متن')
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])
    await expect(writeChapter(root, 2, 'x')).rejects.toThrow('Unknown chapter')
    await expect(readChapter(root, '../book.json' as never)).rejects.toThrow('Unknown chapter')
    await expect(createBook(root, 'ur')).rejects.toThrow('already')
  })

  it('adds, renames and reorders chapters', async () => {
    await createBook(root, 'ur')
    // A file that book.json does not list is left alone.
    await writeFile(join(root, 'chapters', '0002.md'), 'orphan')
    expect(await addChapter(root)).toBe(3)
    await writeChapter(root, 3, '---\nauthor: me\n---\nbody')
    await renameChapter(root, 3, 'دوم: "x"')
    expect(await readChapter(root, 3)).toBe('---\ntitle: "دوم: \\"x\\""\nauthor: me\n---\nbody')

    const before = await readChapter(root, 1)
    await setChapters(root, [3, 1])
    const { book, titles } = await openBook(root)
    expect(book.chapters).toEqual([3, 1])
    expect(titles).toEqual({ 1: '', 3: 'دوم: "x"' })
    expect(await readChapter(root, 1)).toBe(before)
    await expect(setChapters(root, [1])).rejects.toThrow('same chapters')
    await setFont(root, 'Noto')
    expect((await openBook(root)).book).toEqual({ ...book, font: 'Noto' })
  })

  it('keeps one copy of the original when asked', async () => {
    await createBook(root, 'ur')
    const original = await readChapter(root, 1)
    await writeChapter(root, 1, 'second', true)
    await writeChapter(root, 1, 'third', true)
    expect(await readFile(join(root, 'chapters', '0001.md.orig'), 'utf8')).toBe(original)
  })

  it('never overwrites a malformed book.json', async () => {
    await createBook(root, 'en')
    for (const broken of ['{', 'null', '{"formatVersion":1,"chapters":["../x"]}']) {
      await writeFile(join(root, 'book.json'), broken)
      for (const attempt of [
        openBook(root),
        writeChapter(root, 1, 'x'),
        addChapter(root),
        setFont(root, 'other'),
        setChapters(root, [1])
      ]) {
        await expect(attempt).rejects.toThrow('book.json')
      }
      await expect(createBook(root, 'en')).rejects.toThrow('already')
      expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(broken)
    }
  })
})
