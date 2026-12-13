// The search index on a real SQLite file in a temporary userData folder.
import { readdir, rm, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { mtimeOf, writeChapter, writeNote } from '../../src/main/bookFiles'
import { importChapters } from '../../src/main/importFiles'
import { writePlan } from '../../src/main/plan'
import { createSnapshot, replaceChapters, restoreSnapshot } from '../../src/main/snapshots'
import type { SearchResults } from '../../src/shared/types'
import { chapterFile, createTestBook, english, mixed, urdu } from '../support/factories'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

const { openIndex, registerSearchHandlers, updateIndex } = await import('../../src/main/search')
registerSearchHandlers()

const ids = async (query: string): Promise<number[]> =>
  (await electron.invoke<SearchResults>('search:query', query)).results.map((r) => r.id).sort()

// Chapter 1 Urdu, 2 English, 3 Urdu with an English paragraph.
async function openTestBook(): Promise<{ root: string; index: string }> {
  const root = await tempDir()
  electron.userData = await tempDir()
  await createTestBook(root, {
    chapters: [{ body: `${urdu} کتاب` }, { body: english, lang: 'en', dir: 'ltr' }, { body: mixed }]
  })
  await openIndex(root)
  const [db] = await readdir(join(electron.userData, 'index'))
  return { root, index: join(electron.userData, 'index', db) }
}

describe('Given an indexed book', () => {
  it('when the writer searches in English or Urdu, then the matching chapters are found', async () => {
    await openTestBook()
    expect(await ids('village')).toEqual([2, 3])
    expect(await ids('گاؤں')).toEqual([1, 3])
    // Every word must match, as a word or a word start.
    expect(await ids('گاؤں riv')).toEqual([3])
    expect(await ids('nowhere')).toEqual([])
    const { results } = await electron.invoke<SearchResults>('search:query', 'river')
    expect(results[0].snippet).toContain('the river')
  })

  it('when a chapter has scenes, then each result names the scene of its first match', async () => {
    const { root, index } = await openTestBook()
    const text = [
      '---\ntitle: ""\nlang: en\ndir: ltr\n---',
      '<!-- rw scene id=aaaaaaaa title="Lighthouse" -->',
      'The harbour at dawn.',
      '<!-- rw scene id=bbbbbbbb title="" -->',
      'A lighthouse keeper.\n'
    ].join('\n\n')
    await writeChapter(root, 2, text)
    await updateIndex()
    const found = async (query: string): Promise<SearchResults['results']> =>
      (await electron.invoke<SearchResults>('search:query', query)).results
    expect(await found('lighthouse')).toEqual([
      { id: 2, scene: 'bbbbbbbb', snippet: 'The harbour at dawn. A lighthouse keeper.' }
    ])
    expect((await found('harbour'))[0].scene).toBe('aaaaaaaa')
    expect((await found('village')).find((r) => r.id === 3)?.scene).toBeUndefined()
    // An index from before scenes is built again, not misread.
    const { DatabaseSync } = await import('node:sqlite')
    const old = new DatabaseSync(index)
    old.exec('drop table chapters')
    old.exec(
      `create virtual table chapters using fts5(title, body, text unindexed, mtime unindexed)`
    )
    old.close()
    expect((await found('harbour'))[0].scene).toBe('aaaaaaaa')
  })

  it('when the query uses Arabic letters or harakat, then the Urdu spelling is found', async () => {
    await openTestBook()
    for (const query of ['كتاب', 'کِتاب', 'کتـاب']) expect(await ids(query), query).toEqual([1])
  })

  it('when the query has no letters, then nothing is searched', async () => {
    await openTestBook()
    for (const query of ['', '   ', '۔ ، ؟', '"*']) {
      expect(await electron.invoke('search:query', query), query).toEqual({
        results: [],
        skipped: 0
      })
    }
  })

  it('when a chapter changes, then its new words are found and the old ones are not', async () => {
    const { root } = await openTestBook()
    await writeChapter(root, 2, 'The mountain was far.')
    await updateIndex()
    expect(await ids('mountain')).toEqual([2])
    expect(await ids('village')).toEqual([3])
  })

  it('when notes hold a word, then searching finds no chapter for it', async () => {
    const { root } = await openTestBook()
    await writeNote(root, 'book', 'zebra\n')
    await writeNote(root, 1, 'zebra\n')
    await updateIndex()
    expect(await ids('zebra')).toEqual([])
  })

  it('when synopses hold a word, then searching finds no chapter for it, also after a rebuild', async () => {
    const { root } = await openTestBook()
    await writePlan(root, 2, { synopsis: 'zebra crossing', status: 'done' })
    await updateIndex()
    expect(await ids('zebra')).toEqual([])
    await electron.invoke('search:rebuild')
    expect(await ids('zebra')).toEqual([])
  })

  it('when several chapters are replaced at once, then the index follows', async () => {
    const { root } = await openTestBook()
    await replaceChapters(root, [
      { id: 2, text: 'The lake was cold.', mtime: await mtimeOf(root, 2) }
    ])
    await updateIndex()
    expect(await ids('lake')).toEqual([2])
  })

  it('when snapshots hold a word, then only the chapter text is found, also after a restore', async () => {
    const { root } = await openTestBook()
    const snap = await createSnapshot(root, 2, 'old')
    await writeChapter(root, 2, 'The mountain was far.')
    await updateIndex()
    expect(await ids('village')).toEqual([3])
    await restoreSnapshot(root, 2, snap.id, await mtimeOf(root, 2))
    await updateIndex()
    expect(await ids('village')).toEqual([2, 3])
    // The text the restore replaced is now only in a snapshot.
    expect(await ids('mountain')).toEqual([])
  })

  it('when chapters are imported, then their words are found', async () => {
    const { root } = await openTestBook()
    await importChapters(root, ['---\ntitle: "Owls"\n---\n\nThe owl hooted.\n'])
    await updateIndex()
    expect(await ids('owl')).toEqual([4])
    expect(await ids('owls')).toEqual([4])
  })

  it('when a chapter leaves book.json, then it leaves the results', async () => {
    const { root } = await openTestBook()
    const book = { formatVersion: 1, title: 'x', lang: 'ur', dir: 'rtl', font: 'Lora Variable' }
    await writeFile(join(root, 'book.json'), JSON.stringify({ ...book, chapters: [1, 2] }))
    await updateIndex()
    expect(await ids('village')).toEqual([2])
  })

  it('when a chapter file cannot be read, then it is counted as skipped and its old text is gone', async () => {
    const { root } = await openTestBook()
    await rm(join(root, chapterFile(2)))
    expect(await electron.invoke('search:query', 'village')).toEqual({
      results: [expect.objectContaining({ id: 3 })],
      skipped: 1
    })
  })

  it('keeps the index in userData and never writes to the book folder', async () => {
    const { root, index } = await openTestBook()
    expect(index.startsWith(electron.userData)).toBe(true)
    expect((await readdir(root)).sort()).toEqual(['book.json', 'chapters'])
    expect((await readdir(join(root, 'chapters'))).sort()).toEqual([
      '0001.md',
      '0002.md',
      '0003.md'
    ])
  })
})

describe('Given a damaged index', () => {
  // Windows does not delete a file that is open.
  it.skipIf(process.platform === 'win32')(
    'when the index file is deleted, then it is built again',
    async () => {
      const { index } = await openTestBook()
      await rm(index)
      expect(await ids('village')).toEqual([2, 3])
    }
  )

  it('when the index file is garbage, then it is deleted and built again', async () => {
    const { root, index } = await openTestBook()
    // Switching to another book closes the index, so the next open reads the file again.
    const other = await tempDir()
    await createTestBook(other)
    await openIndex(other)
    await writeFile(index, 'this is not a database'.repeat(100))
    await openIndex(root)
    expect(await ids('village')).toEqual([2, 3])
  })

  it('when the writer asks for a rebuild, then the same results come back', async () => {
    await openTestBook()
    await electron.invoke('search:rebuild')
    expect(await ids('گاؤں')).toEqual([1, 3])
  })
})
