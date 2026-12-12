// Every file operation must stay inside the open book's folder, whatever the path looks like.
import { mkdir, readdir, readFile, symlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { inside, readBook, readChapter, writeChapter } from '../../src/main/bookFiles'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

const posix = process.platform !== 'win32'

describe('paths inside the book folder', () => {
  it('refuses paths that climb out, by any spelling', async () => {
    const parent = await tempDir()
    const root = join(parent, 'book')
    await mkdir(root)
    const outside = ['..', '../book-evil/x', 'chapters/../../x', join(parent, 'book-evil'), parent]
    if (!posix) outside.push('..\\x', 'C:\\Windows\\win.ini', '\\\\server\\share\\x')
    else outside.push('/etc/passwd', '/')
    for (const path of outside) await expect(inside(root, path), path).rejects.toThrow('outside')
  })

  it('takes encoded and look-alike names literally, inside the folder', async () => {
    const root = await tempDir()
    for (const path of ['%2e%2e/x', '..notes', 'a..b', '...', posix ? '..\\x' : 'x']) {
      expect(await inside(root, path), path).toBe(join(root, path))
    }
  })

  it.skipIf(!posix)('refuses a chapter file that is a symlink to a file outside', async () => {
    const parent = await tempDir()
    const root = join(parent, 'book')
    await mkdir(root)
    await createTestBook(root)
    const secret = join(parent, 'secret.txt')
    await writeFile(secret, 'secret')
    const { rm } = await import('fs/promises')
    await rm(join(root, chapterFile(1)))
    await symlink(secret, join(root, chapterFile(1)))
    await expect(readChapter(root, 1)).rejects.toThrow('outside')
    await expect(writeChapter(root, 1, 'overwritten')).rejects.toThrow('outside')
    expect(await readFile(secret, 'utf8')).toBe('secret')
  })

  it.skipIf(!posix)('refuses a book.json that is a symlink to a file outside', async () => {
    const parent = await tempDir()
    const root = join(parent, 'book')
    await mkdir(root)
    await writeFile(join(parent, 'other.json'), '{}')
    await symlink(join(parent, 'other.json'), join(root, 'book.json'))
    await expect(readBook(root)).rejects.toThrow('outside')
  })

  it('fails cleanly when a file is a folder, and keeps the folder', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const { rm } = await import('fs/promises')
    await rm(join(root, chapterFile(1)))
    await mkdir(join(root, chapterFile(1)))
    await writeFile(join(root, chapterFile(1), 'keep.txt'), 'keep')
    await expect(readChapter(root, 1)).rejects.toThrow()
    await expect(writeChapter(root, 1, 'x')).rejects.toThrow()
    expect(await readdir(join(root, chapterFile(1)))).toEqual(['keep.txt'])
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])

    const folderBook = await tempDir()
    await mkdir(join(folderBook, 'book.json'))
    await expect(readBook(folderBook)).rejects.toThrow()
  })
})
