// Scenes in real book folders: an existing book keeps every byte until it gets a scene, and a book
// with scenes moves to format 2 first (docs/adr/0003).
import { cp, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { mtimeOf, openBook, readBook, writeChapter } from '../../src/main/bookFiles'
import { importChapters } from '../../src/main/importFiles'
import { createSnapshot, replaceChapters, restoreSnapshot } from '../../src/main/snapshots'
import { splitChapter } from '../../src/shared/frontMatter'
import { joinScenes, splitScenes } from '../../src/shared/scenes'
import { tempDir } from '../support/tempDir'

const golden = join(__dirname, '../fixtures/books/v1-mixed')

async function copy(): Promise<string> {
  const root = await tempDir()
  await cp(golden, root, { recursive: true })
  return root
}

const read = (root: string, path: string): Promise<string> => readFile(join(root, path), 'utf8')
const version = async (root: string): Promise<number> => (await readBook(root)).formatVersion

// The chapter's text with its body made the first scene, as the editor writes it.
function withScene(text: string): string {
  const { body } = splitChapter(text)
  const front = text.slice(0, text.length - body.length)
  const scene = { id: 'aaaaaaaa', title: '', body: body.replace(/^\n/, '').replace(/\n$/, '') }
  return `${front}${joinScenes({ head: '', scenes: [scene] })}\n`
}

describe('scenes in book folders', () => {
  it('opens an existing book without writing anything', async () => {
    const root = await copy()
    const before = await Promise.all(['book.json', 'chapters/0001.md'].map((p) => read(root, p)))
    await openBook(root)
    expect(await Promise.all(['book.json', 'chapters/0001.md'].map((p) => read(root, p)))).toEqual(
      before
    )
    expect(await version(root)).toBe(1)
  })

  it('keeps every byte of the old text as the first scene, and moves the book to format 2', async () => {
    const root = await copy()
    const old = await read(root, 'chapters/0001.md')
    await writeChapter(root, 1, withScene(old), false, await mtimeOf(root, 1))
    const saved = await read(root, 'chapters/0001.md')
    expect(splitScenes(splitChapter(saved).body).scenes[0].body).toBe(
      splitChapter(old).body.replace(/^\n/, '').replace(/\n$/, '')
    )
    expect(await version(root)).toBe(2)
    // Only the version changed in book.json.
    const book = JSON.parse(await read(root, 'book.json'))
    expect(book).toEqual({
      ...JSON.parse(await readFile(join(golden, 'book.json'), 'utf8')),
      formatVersion: 2
    })
    const opened = await openBook(root)
    expect(opened.book.chapters).toEqual([2, 1])
    expect(opened.scenes).toEqual({ 1: [{ id: 'aaaaaaaa', title: '' }], 2: [] })
  })

  it('leaves the version alone for chapters without scenes', async () => {
    const root = await copy()
    await writeChapter(root, 1, (await read(root, 'chapters/0001.md')) + '\nMore.\n')
    expect(await version(root)).toBe(1)
  })

  it('moves to format 2 when Replace All, a restore or an import brings scenes', async () => {
    const replaced = await copy()
    const text = withScene(await read(replaced, 'chapters/0002.md'))
    await replaceChapters(replaced, [{ id: 2, text, mtime: await mtimeOf(replaced, 2) }])
    expect(await version(replaced)).toBe(2)

    const restored = await copy()
    // Another program wrote the scenes; the snapshot keeps them after the chapter goes back.
    const plain = await read(restored, 'chapters/0002.md')
    await writeFile(join(restored, 'chapters/0002.md'), text)
    const snapshot = await createSnapshot(restored, 2, '')
    await writeFile(join(restored, 'chapters/0002.md'), plain)
    await restoreSnapshot(restored, 2, snapshot.id, await mtimeOf(restored, 2))
    expect(await version(restored)).toBe(2)

    const imported = await copy()
    const [id] = await importChapters(imported, [text])
    expect(await version(imported)).toBe(2)
    expect((await readBook(imported)).chapters).toEqual([2, 1, id])
  })

  it('refuses a book from a newer RoseWarq and never writes it', async () => {
    const root = await copy()
    const json = (await read(root, 'book.json')).replace('"formatVersion": 1', '"formatVersion": 3')
    await writeFile(join(root, 'book.json'), json)
    await expect(openBook(root)).rejects.toThrow('newer RoseWarq')
    await expect(writeChapter(root, 1, 'x')).rejects.toThrow('newer RoseWarq')
    expect(await read(root, 'book.json')).toBe(json)
  })
})
