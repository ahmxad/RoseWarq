// Chapter planning (synopsis and status) on real folders: kept by chapter id in
// .rosewarq/planning.json, never in book.json or the chapter files.
import { readFile, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { openBook, setChapters } from '../../src/main/bookFiles'
import { forget, readPlan, writePlan } from '../../src/main/plan'
import { createSnapshot, restoreSnapshot } from '../../src/main/snapshots'
import { chapterWords } from '../../src/renderer/src/book/wordCount'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

const planFile = (root: string): string => join(root, '.rosewarq', 'planning.json')

describe('Given a book', () => {
  it('without planning, every chapter has none and nothing is created', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    expect(await readPlan(root)).toEqual({ plans: {}, mtime: null })
    await expect(readFile(planFile(root))).rejects.toThrow('ENOENT')
  })

  it('keeps synopsis and status by chapter id across a reopen and a reorder', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}, {}] })
    const synopsis = 'گاؤں میں ایک اجنبی آتا ہے۔\nThe river floods.'
    let mtime = await writePlan(root, 2, { synopsis, status: 'writing' }, null)
    mtime = await writePlan(root, 3, { synopsis: '', status: 'done' }, mtime)
    await setChapters(root, [3, 1, 2])
    expect(await readPlan(root)).toEqual({
      plans: { 2: { synopsis, status: 'writing' }, 3: { synopsis: '', status: 'done' } },
      mtime
    })
    expect(JSON.parse(await readFile(planFile(root), 'utf8'))).toEqual({
      formatVersion: 1,
      chapters: { 2: { synopsis, status: 'writing' }, 3: { status: 'done' } }
    })
    // An empty plan removes the entry.
    await writePlan(root, 2, { synopsis: '', status: null })
    expect((await readPlan(root)).plans).toEqual({ 3: { synopsis: '', status: 'done' } })
  })

  it('never changes book.json or the chapter files', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const before = await openBook(root)
    const json = await readFile(join(root, 'book.json'), 'utf8')
    const chapter = await readFile(join(root, chapterFile(1)), 'utf8')
    await writePlan(root, 1, { synopsis: 'many words in a synopsis', status: 'planned' })
    expect(await openBook(root)).toEqual(before)
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(json)
    expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe(chapter)
  })

  it('is left alone by snapshots and restores, and adds no words to the chapter', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const words = chapterWords(await readFile(join(root, chapterFile(1)), 'utf8'))
    await writePlan(root, 1, { synopsis: 'one two three four five', status: 'writing' })
    const plan = await readFile(planFile(root), 'utf8')
    const snap = await createSnapshot(root, 1, '')
    const { mtimeOf, writeChapter } = await import('../../src/main/bookFiles')
    await writeChapter(root, 1, 'changed')
    await restoreSnapshot(root, 1, snap.id, await mtimeOf(root, 1))
    expect(await readFile(planFile(root), 'utf8')).toBe(plan)
    expect(chapterWords(await readFile(join(root, chapterFile(1)), 'utf8'))).toBe(words)
    expect((await readPlan(root)).plans[1].status).toBe('writing')
  })

  it('refuses to overwrite planning another program changed or created', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const time = await writePlan(root, 1, { synopsis: 'mine', status: null }, null)
    const theirs = '{"formatVersion":1,"chapters":{"1":{"synopsis":"theirs"}}}\n'
    await writeFile(planFile(root), theirs)
    await utimes(planFile(root), new Date(), new Date(time + 5000))
    await expect(writePlan(root, 1, { synopsis: 'lost?', status: null }, time)).rejects.toThrow(
      'changed on disk'
    )
    await expect(writePlan(root, 1, { synopsis: 'lost?', status: null }, null)).rejects.toThrow(
      'changed on disk'
    )
    expect(await readFile(planFile(root), 'utf8')).toBe(theirs)
  })

  it('refuses a damaged or newer file and leaves it as it is', async () => {
    const root = await tempDir()
    await createTestBook(root)
    await writePlan(root, 1, { synopsis: 'x', status: null })
    for (const text of [
      '{"formatVersion":1,"chapters":{"1":',
      '{"formatVersion":2,"chapters":{}}'
    ]) {
      await writeFile(planFile(root), text)
      await expect(readPlan(root)).rejects.toThrow('planning.json')
      await expect(writePlan(root, 1, { synopsis: 'y', status: null })).rejects.toThrow(
        'planning.json'
      )
      await expect(forget(root, [1])).rejects.toThrow('planning.json')
      expect(await readFile(planFile(root), 'utf8')).toBe(text)
    }
  })

  it('reads bad fields as defaults and keeps entries of chapters book.json does not list', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const entries = {
      1: { synopsis: 7, status: 'Finished' },
      2: { status: 'done' },
      9: { synopsis: 'kept' }
    }
    await writePlan(root, 2, { synopsis: '', status: 'done' })
    await writeFile(planFile(root), JSON.stringify({ formatVersion: 1, chapters: entries }))
    expect((await readPlan(root)).plans).toEqual({
      1: { synopsis: '', status: null },
      2: { synopsis: '', status: 'done' }
    })
    await writePlan(root, 2, { synopsis: 'new', status: 'done' })
    expect(JSON.parse(await readFile(planFile(root), 'utf8')).chapters[9]).toEqual({
      synopsis: 'kept'
    })
  })

  it('refuses a plan for a chapter book.json does not list', async () => {
    const root = await tempDir()
    await createTestBook(root)
    await expect(writePlan(root, 2, { synopsis: 'x', status: null })).rejects.toThrow(
      'Unknown chapter'
    )
  })

  it('forgets the entries of reused ids, and writes nothing when there are none', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    await forget(root, [1])
    await expect(readFile(planFile(root))).rejects.toThrow('ENOENT')
    await writePlan(root, 1, { synopsis: 'one', status: null })
    await writePlan(root, 2, { synopsis: 'two', status: null })
    await forget(root, [2, 5])
    expect((await readPlan(root)).plans).toEqual({ 1: { synopsis: 'one', status: null } })
  })
})
