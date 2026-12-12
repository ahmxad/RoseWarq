// Snapshots keep exact copies of a chapter file; restoring one first snapshots the current text.
import { readdir, readFile, rm, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { mtimeOf, openBook, readChapter } from '../../src/main/bookFiles'
import {
  createSnapshot,
  isSnapshotId,
  listSnapshots,
  newSnapshotId,
  parseMeta,
  readSnapshot,
  removeSnapshot,
  restoreSnapshot,
  snapshotFolder
} from '../../src/main/snapshots'
import type { Snapshot } from '../../src/shared/types'
import { chapterFile, createTestBook, mixed } from '../support/factories'
import { tempDir } from '../support/tempDir'

async function book(): Promise<string> {
  const root = await tempDir()
  await createTestBook(root, { chapters: [{ body: mixed }, {}] })
  return root
}

const chapterBytes = (root: string, id = 1): Promise<Buffer> =>
  readFile(join(root, chapterFile(id)))

describe('snapshot ids', () => {
  it('are unique within one millisecond and valid file names on every system', () => {
    const now = new Date('2026-12-12T10:15:30.123Z')
    const ids = Array.from({ length: 1000 }, () => newSnapshotId(now))
    expect(new Set(ids).size).toBe(1000)
    expect(ids[0]).toMatch(/^20261212T101530123Z-[0-9a-f]{8}$/)
    for (const id of ids) expect(id).not.toMatch(/[<>:"/\\|?*]/)
  })

  it('refuses anything else', () => {
    for (const id of ['', '../x', '20261212T101530123Z', '20261212T101530123Z-XYZ', 1, null]) {
      expect(isSnapshotId(id), String(id)).toBe(false)
    }
  })
})

describe('snapshot metadata', () => {
  const id = '20261212T101530123Z-0123abcd'
  const good = {
    formatVersion: 1,
    id,
    chapter: 1,
    created: '2026-12-12T10:15:30.123Z',
    title: 'First draft',
    reason: 'manual',
    sha256: 'a'.repeat(64),
    bytes: 10
  }

  it('accepts what takeSnapshot writes', () => {
    expect(parseMeta(JSON.stringify(good), 1, id)).toEqual(good)
  })

  it('rejects any wrong or missing field', () => {
    const bad: Record<string, unknown>[] = [
      { formatVersion: 2 },
      { id: '20261212T101530123Z-ffffffff' },
      { chapter: 2 },
      { created: '2026-01-01T00:00:00.000Z' },
      { title: 1 },
      { title: 'x'.repeat(201) },
      { reason: 'other' },
      { sha256: 'x' },
      { bytes: -1 },
      { bytes: '1' },
      { operation: '../x' },
      { chapters: 0 },
      { restored: 'x' }
    ]
    for (const change of bad) {
      expect(parseMeta(JSON.stringify({ ...good, ...change }), 1, id), JSON.stringify(change)).toBe(
        null
      )
    }
    for (const text of ['', 'null', '[]', '{', '"x"']) expect(parseMeta(text, 1, id)).toBe(null)
  })
})

describe('Given a chapter', () => {
  it('keeps its file byte for byte, with a title, and lists it', async () => {
    const root = await book()
    // A BOM and Windows line endings must survive too.
    await writeFile(join(root, chapterFile(1)), `\uFEFF${mixed.replace(/\n/g, '\r\n')}\u200c`)
    const original = await chapterBytes(root)
    const snap = await createSnapshot(root, 1, '  First draft\n')
    expect(snap).toMatchObject({ title: 'First draft', reason: 'manual', bytes: original.length })
    expect(await readFile(join(root, snapshotFolder(1), `${snap.id}.md`))).toEqual(original)
    expect(await listSnapshots(root, 1)).toEqual([snap])
    expect(await listSnapshots(root, 2)).toEqual([])
    expect(await readSnapshot(root, 1, snap.id)).toEqual({
      text: original.toString('utf8'),
      intact: true
    })
  })

  it('lists newest first and never overwrites one taken in the same millisecond', async () => {
    const root = await book()
    const snaps: Snapshot[] = []
    for (let i = 0; i < 20; i++) snaps.push(await createSnapshot(root, 1, `v${i}`))
    const list = await listSnapshots(root, 1)
    expect(list).toHaveLength(20)
    expect(list.map((s) => s.id)).toEqual(
      snaps
        .map((s) => s.id)
        .sort()
        .reverse()
    )
  })

  it('refuses unknown chapters, ids and titles without writing', async () => {
    const root = await book()
    await expect(createSnapshot(root, 9, '')).rejects.toThrow('Unknown chapter')
    await expect(createSnapshot(root, 1, 5)).rejects.toThrow('Not a title')
    await expect(createSnapshot(root, 1, 'x'.repeat(201))).rejects.toThrow('at most 200')
    for (const id of ['../../book.json', '../0002/x', 'x']) {
      await expect(readSnapshot(root, 1, id)).rejects.toThrow('Unknown snapshot')
      await expect(removeSnapshot(root, 1, id)).rejects.toThrow('Unknown snapshot')
      await expect(restoreSnapshot(root, 1, id, await mtimeOf(root, 1))).rejects.toThrow(
        'Unknown snapshot'
      )
    }
    await expect(readSnapshot(root, 1, newSnapshotId())).rejects.toThrow('no longer there')
    expect(await readdir(root)).not.toContain('.rosewarq')
  })

  it('stays out of the chapters, the titles and the book', async () => {
    const root = await book()
    const before = await openBook(root)
    await createSnapshot(root, 1, 'x')
    expect(await openBook(root)).toEqual(before)
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md', '0002.md'])
  })
})

describe('Given damaged snapshots', () => {
  it('lists a text without metadata, or with a wrong hash, as damaged and never deletes it', async () => {
    const root = await book()
    const a = await createSnapshot(root, 1, 'a')
    const b = await createSnapshot(root, 1, 'b')
    const folder = join(root, snapshotFolder(1))
    await rm(join(folder, `${a.id}.json`))
    await writeFile(join(folder, `${b.id}.md`), 'changed by hand')
    // Not ours: ignored, and left alone.
    await writeFile(join(folder, 'notes.md'), 'x')
    const list = await listSnapshots(root, 1)
    expect(list.find((s) => s.id === a.id)).toMatchObject({ damaged: true, title: '' })
    // Listing reads only metadata, so the changed text shows when it is read.
    expect(list.find((s) => s.id === b.id)?.damaged).toBeUndefined()
    expect((await readSnapshot(root, 1, b.id)).intact).toBe(false)
    expect((await readSnapshot(root, 1, a.id)).intact).toBe(false)
    expect((await readdir(folder)).sort()).toEqual(
      [`${a.id}.md`, `${b.id}.json`, `${b.id}.md`, 'notes.md'].sort()
    )
  })
})

describe('restoring a snapshot', () => {
  it('puts the old text back after snapshotting the current text, and can be undone', async () => {
    const root = await book()
    const old = await chapterBytes(root)
    const snap = await createSnapshot(root, 1, 'old')
    await writeFile(join(root, chapterFile(1)), 'new text\n')
    const current = await chapterBytes(root)
    const mtime = await restoreSnapshot(root, 1, snap.id, await mtimeOf(root, 1))
    expect(await chapterBytes(root)).toEqual(old)
    expect(mtime).toBe(await mtimeOf(root, 1))
    const [safety, original] = await listSnapshots(root, 1)
    expect(original).toEqual(snap)
    expect(safety).toMatchObject({ reason: 'restore', restored: snap.id })
    // The snapshot itself is unchanged and still there; the safety copy undoes the restore.
    expect(await readFile(join(root, snapshotFolder(1), `${snap.id}.md`))).toEqual(old)
    await restoreSnapshot(root, 1, safety.id, await mtimeOf(root, 1))
    expect(await chapterBytes(root)).toEqual(current)
  })

  it('refuses a chapter changed since it was compared, and writes nothing', async () => {
    const root = await book()
    const snap = await createSnapshot(root, 1, '')
    const { mtime } = await readChapter(root, 1)
    await writeFile(join(root, chapterFile(1)), 'changed elsewhere')
    await utimes(join(root, chapterFile(1)), new Date(), new Date(mtime + 5000))
    await expect(restoreSnapshot(root, 1, snap.id, mtime)).rejects.toThrow('changed on disk')
    await expect(restoreSnapshot(root, 1, snap.id, undefined as never)).rejects.toThrow(
      'Not a file time'
    )
    expect((await chapterBytes(root)).toString()).toBe('changed elsewhere')
    expect(await listSnapshots(root, 1)).toHaveLength(1)
  })
})

describe('deleting a snapshot', () => {
  it('removes its two files and nothing else', async () => {
    const root = await book()
    const a = await createSnapshot(root, 1, 'a')
    const b = await createSnapshot(root, 1, 'b')
    await removeSnapshot(root, 1, a.id)
    expect(await listSnapshots(root, 1)).toEqual([b])
    expect((await readdir(join(root, snapshotFolder(1)))).sort()).toEqual(
      [`${b.id}.json`, `${b.id}.md`].sort()
    )
    await expect(removeSnapshot(root, 1, a.id)).rejects.toThrow()
    // A damaged one, without metadata, can be deleted too.
    await rm(join(root, snapshotFolder(1), `${b.id}.json`))
    await removeSnapshot(root, 1, b.id)
    expect(await readdir(join(root, snapshotFolder(1)))).toEqual([])
  })
})
