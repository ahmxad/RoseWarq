// Every file operation must stay inside the open book's folder, whatever the path looks like.
import { mkdir, readdir, readFile, symlink, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  inside,
  readBook,
  readChapter,
  readNote,
  writeChapter,
  writeNote
} from '../../src/main/bookFiles'
import { readCompile, resetCompile, writeCompile } from '../../src/main/compile'
import { readPlan, writePlan } from '../../src/main/plan'
import { readReferences, writeReferences } from '../../src/main/references'
import { compileDefaults } from '../../src/shared/compile'
import { createSnapshot, listSnapshots, removeSnapshot } from '../../src/main/snapshots'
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

  it.skipIf(!posix)('never writes or lists snapshots through a link out of the book', async () => {
    const parent = await tempDir()
    const root = join(parent, 'book')
    const elsewhere = join(parent, 'elsewhere')
    await mkdir(elsewhere)
    await mkdir(root)
    await createTestBook(root)
    await symlink(elsewhere, join(root, '.rosewarq'))
    await expect(createSnapshot(root, 1, '')).rejects.toThrow('outside')
    await expect(listSnapshots(root, 1)).rejects.toThrow('outside')
    expect(await readdir(elsewhere)).toEqual([])

    // A snapshot file that links out is skipped, and deleting it leaves the target alone.
    const { rm } = await import('fs/promises')
    await rm(join(root, '.rosewarq'))
    const snap = await createSnapshot(root, 1, '')
    const folder = join(root, '.rosewarq', 'snapshots', '0001')
    const secret = join(elsewhere, 'secret.md')
    await writeFile(secret, 'secret')
    await rm(join(folder, `${snap.id}.md`))
    await symlink(secret, join(folder, `${snap.id}.md`))
    expect(await listSnapshots(root, 1)).toEqual([])
    await expect(removeSnapshot(root, 1, snap.id)).rejects.toThrow('outside')
    expect(await readFile(secret, 'utf8')).toBe('secret')
  })

  it.skipIf(!posix)(
    'never reads or writes chapter planning through a link out of the book',
    async () => {
      const parent = await tempDir()
      const root = join(parent, 'book')
      const elsewhere = join(parent, 'elsewhere')
      await mkdir(elsewhere)
      await mkdir(root)
      await createTestBook(root)
      const plan = { synopsis: 'x', status: null }
      await symlink(elsewhere, join(root, '.rosewarq'))
      await expect(writePlan(root, 1, plan)).rejects.toThrow('outside')
      await expect(readPlan(root)).rejects.toThrow('outside')
      expect(await readdir(elsewhere)).toEqual([])

      const { rm } = await import('fs/promises')
      await rm(join(root, '.rosewarq'))
      await mkdir(join(root, '.rosewarq'))
      const secret = join(elsewhere, 'secret.json')
      await writeFile(secret, '{"formatVersion":1,"chapters":{"1":{"synopsis":"secret"}}}')
      await symlink(secret, join(root, '.rosewarq', 'planning.json'))
      await expect(readPlan(root)).rejects.toThrow('outside')
      await expect(writePlan(root, 1, plan)).rejects.toThrow('outside')
      expect(await readFile(secret, 'utf8')).toContain('secret')
    }
  )

  it.skipIf(!posix)(
    'never reads or writes compile settings through a link out of the book',
    async () => {
      const parent = await tempDir()
      const root = join(parent, 'book')
      const elsewhere = join(parent, 'elsewhere')
      await mkdir(elsewhere)
      await mkdir(root)
      await createTestBook(root)
      await symlink(elsewhere, join(root, '.rosewarq'))
      await expect(writeCompile(root, compileDefaults, null)).rejects.toThrow('outside')
      await expect(readCompile(root)).rejects.toThrow('outside')
      await expect(resetCompile(root)).rejects.toThrow('outside')
      expect(await readdir(elsewhere)).toEqual([])
    }
  )

  it.skipIf(!posix)(
    'never reads or writes references or their notes through a link out of the book',
    async () => {
      const parent = await tempDir()
      const root = join(parent, 'book')
      const elsewhere = join(parent, 'elsewhere')
      await mkdir(elsewhere)
      await mkdir(root)
      await createTestBook(root)
      await symlink(elsewhere, join(root, 'notes'))
      const file = { formatVersion: 1, references: [] }
      await expect(writeReferences(root, file, null)).rejects.toThrow('outside')
      await expect(readReferences(root)).rejects.toThrow('outside')
      await expect(writeNote(root, 'ref:amina', 'x', null)).rejects.toThrow('outside')
      await expect(readNote(root, 'ref:amina')).rejects.toThrow('outside')
      expect(await readdir(elsewhere)).toEqual([])
    }
  )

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
