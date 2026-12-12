// Book and chapter notes on real folders: kept beside the chapters, never part of the book.
import { readdir, readFile, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { openBook, readNote, writeNote } from '../../src/main/bookFiles'
import { chapterWords } from '../../src/renderer/src/book/wordCount'
import { createTestBook, mixed } from '../support/factories'
import { tempDir } from '../support/tempDir'

describe('Given an open book', () => {
  it('when no notes were written, then reading them gives null and creates nothing', async () => {
    const root = await tempDir()
    await createTestBook(root)
    expect(await readNote(root, 'book')).toBeNull()
    expect(await readNote(root, 1)).toBeNull()
    expect(await readdir(root)).toEqual(['book.json', 'chapters'])
  })

  it('when the writer writes book and chapter notes, then they are kept in notes/ and read back', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const bookTime = await writeNote(root, 'book', mixed, null)
    const chapterTime = await writeNote(root, 2, 'باب کے نوٹ\n', null)
    expect(await readFile(join(root, 'notes', 'book.md'), 'utf8')).toBe(mixed)
    expect(await readFile(join(root, 'notes', 'chapters', '0002.md'), 'utf8')).toBe('باب کے نوٹ\n')
    expect(await readNote(root, 'book')).toEqual({ text: mixed, mtime: bookTime })
    expect(await readNote(root, 2)).toEqual({ text: 'باب کے نوٹ\n', mtime: chapterTime })
    // Later saves pass the time of the last one.
    await writeNote(root, 2, 'again\n', chapterTime)
    expect((await readNote(root, 2))?.text).toBe('again\n')
  })

  it('never changes book.json, the chapters or their word counts', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const before = await openBook(root)
    const chapter = await readFile(join(root, 'chapters', '0001.md'), 'utf8')
    await writeNote(root, 'book', 'many many many words here\n')
    await writeNote(root, 1, 'more words\n')
    expect(await openBook(root)).toEqual(before)
    expect(await readFile(join(root, 'chapters', '0001.md'), 'utf8')).toBe(chapter)
    expect(chapterWords(chapter)).toBe(
      chapterWords(await readFile(join(root, 'chapters', '0001.md'), 'utf8'))
    )
  })

  it('refuses to overwrite a note another program changed or created', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const time = await writeNote(root, 'book', 'mine\n', null)
    await writeFile(join(root, 'notes', 'book.md'), 'theirs\n')
    await utimes(join(root, 'notes', 'book.md'), new Date(), new Date(time + 5000))
    await expect(writeNote(root, 'book', 'lost?\n', time)).rejects.toThrow('changed on disk')
    expect(await readFile(join(root, 'notes', 'book.md'), 'utf8')).toBe('theirs\n')
    // Created by another program after the editor found none.
    await writeNote(root, 1, 'theirs\n')
    await expect(writeNote(root, 1, 'lost?\n', null)).rejects.toThrow('changed on disk')
    expect((await readNote(root, 1))?.text).toBe('theirs\n')
  })

  it('refuses notes for chapters book.json does not list, and text that is not a string', async () => {
    const root = await tempDir()
    await createTestBook(root)
    for (const target of [2, 0, -1, '1', '../book', null, 1.5]) {
      await expect(readNote(root, target as number), String(target)).rejects.toThrow(
        'Unknown chapter'
      )
      await expect(writeNote(root, target as number, 'x'), String(target)).rejects.toThrow()
    }
    await expect(writeNote(root, 'book', 7 as unknown as string)).rejects.toThrow('Nothing to save')
    expect(await readdir(root)).toEqual(['book.json', 'chapters'])
  })
})
