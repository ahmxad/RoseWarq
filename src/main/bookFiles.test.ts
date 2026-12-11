import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBook, inside, openBook, readChapter, writeChapter } from './bookFiles'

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
    await expect(writeChapter(root, 1, 'x', 'f')).rejects.toThrow('outside')
    await expect(readChapter(root, 1)).rejects.toThrow('outside')
    expect(await readdir(temporary)).toHaveLength(1)
  })

  it('creates, saves and reopens, leaving no temporary files', async () => {
    const { book } = await createBook(root, 'ur')
    await writeChapter(root, 1, 'متن', book.font)
    expect((await openBook(root)).text).toBe('متن')
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])
    await expect(writeChapter(root, 2, 'x', book.font)).rejects.toThrow('Unknown chapter')
    await expect(createBook(root, 'ur')).rejects.toThrow('already')
  })

  it('keeps one copy of the original when asked', async () => {
    const { book, text } = await createBook(root, 'ur')
    await writeChapter(root, 1, 'second', book.font, true)
    await writeChapter(root, 1, 'third', book.font, true)
    expect(await readFile(join(root, 'chapters', '0001.md.orig'), 'utf8')).toBe(text)
  })

  it('never overwrites a malformed book.json', async () => {
    await createBook(root, 'en')
    for (const broken of ['{', 'null', '{"formatVersion":1,"chapters":["../x"]}']) {
      await writeFile(join(root, 'book.json'), broken)
      await expect(openBook(root)).rejects.toThrow('book.json')
      await expect(writeChapter(root, 1, 'x', 'other')).rejects.toThrow('book.json')
      await expect(createBook(root, 'en')).rejects.toThrow('already')
      expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(broken)
    }
  })
})
