// References on real folders: the index in notes/references.json and one note file each, never in
// book.json or the chapter files.
import { readdir, readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { readNote, setChapters, writeNote } from '../../src/main/bookFiles'
import { readReferences, writeReferences } from '../../src/main/references'
import type { ReferenceFile } from '../../src/shared/references'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

const index = (root: string): string => join(root, 'notes', 'references.json')

const file = (...ids: string[]): ReferenceFile => ({
  formatVersion: 1,
  references: ids.map((id) => ({
    id,
    kind: 'character',
    name: `نام ${id}`,
    aliases: ['Alias'],
    links: [{ chapter: 2 }, { chapter: 1, scene: 'k3f9a2b1' }]
  }))
})

describe('Given a book', () => {
  it('without references, has none and nothing is created', async () => {
    const root = await tempDir()
    await createTestBook(root)
    expect(await readReferences(root)).toEqual({ file: null, mtime: null })
    expect(await readdir(root)).toEqual(['book.json', 'chapters'])
  })

  it('keeps references and their links, also to a scene not in the book (dormant), after a reorder, without touching the book', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const book = await readFile(join(root, 'book.json'), 'utf8')
    const chapter = await readFile(join(root, chapterFile(1)), 'utf8')
    const mtime = await writeReferences(root, file('amina'), null)
    expect(await readReferences(root)).toEqual({ file: file('amina'), mtime })
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(book)
    expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe(chapter)

    await setChapters(root, [2, 1])
    expect((await readReferences(root)).file).toEqual(file('amina'))
  })

  it('refuses a write when the file changed on disk since it was read', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const mtime = await writeReferences(root, file('a'), null)
    await expect(writeReferences(root, file('b'), null)).rejects.toThrow('changed on disk')
    await expect(writeReferences(root, file('b'), mtime - 1000)).rejects.toThrow('changed on disk')
    expect((await readReferences(root)).file).toEqual(file('a'))
  })

  it('never writes over a damaged or newer file, or something that is not a reference list', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const mtime = await writeReferences(root, file('a'), null)
    const bad = { formatVersion: 1, references: 'x' }
    await expect(writeReferences(root, bad, mtime)).rejects.toThrow('Not a reference list')
    for (const text of ['{"formatVersion":1,', '{"formatVersion":2,"references":[]}']) {
      await writeFile(index(root), text)
      await expect(readReferences(root)).rejects.toThrow('notes/references.json')
      const { mtimeMs } = await stat(index(root))
      await expect(writeReferences(root, file('b'), mtimeMs)).rejects.toThrow(
        'notes/references.json'
      )
      expect(await readFile(index(root), 'utf8')).toBe(text)
    }
  })

  it('keeps each reference’s notes in its own file, and removes them with the reference', async () => {
    const root = await tempDir()
    await createTestBook(root)
    let mtime = await writeReferences(root, file('amina', 'river'), null)
    await writeNote(root, 'ref:amina', 'آمنہ کے نوٹ\n', null)
    await writeNote(root, 'ref:river', 'The river.\n', null)
    expect((await readNote(root, 'ref:amina'))?.text).toBe('آمنہ کے نوٹ\n')
    expect(await readNote(root, 'ref:other')).toBeNull()
    await expect(writeNote(root, 'ref:../x' as 'ref:x', 'x', null)).rejects.toThrow()

    mtime = await writeReferences(root, file('river'), mtime)
    expect(await readdir(join(root, 'notes', 'references'))).toEqual(['river.md'])
    expect((await readReferences(root)).mtime).toBe(mtime)
  })
})
