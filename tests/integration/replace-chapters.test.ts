// Book-wide replacement writes several chapters: all of them, or none.
import type { FileHandle } from 'fs/promises'
import { readFile, utimes } from 'fs/promises'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mtimeOf } from '../../src/main/bookFiles'
import { listSnapshots, readSnapshot, replaceChapters } from '../../src/main/snapshots'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

// The writes of the listed temporary files fail (counted from 1 since `opened` was reset), as when
// the disk fills up halfway.
const failing = vi.hoisted(() => ({ opened: 0, at: [] as number[] }))
vi.mock('fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('fs/promises')>()
  const open = async (...args: Parameters<typeof real.open>): Promise<FileHandle> => {
    const file = await real.open(...args)
    if (failing.at.includes(++failing.opened)) {
      file.writeFile = async () => {
        throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' })
      }
    }
    return file
  }
  return { ...real, default: { ...real, open }, open }
})

async function book(): Promise<{ root: string; texts: string[]; times: number[] }> {
  const root = await tempDir()
  await createTestBook(root, { chapters: [{}, {}, {}] })
  const ids = [1, 2, 3]
  const texts = await Promise.all(ids.map((id) => readFile(join(root, chapterFile(id)), 'utf8')))
  const times = await Promise.all(ids.map((id) => mtimeOf(root, id)))
  return { root, texts, times }
}

const read = (root: string, id: number): Promise<string> =>
  readFile(join(root, chapterFile(id)), 'utf8')

// Each chapter's snapshot opens two files (text, metadata), then each chapter write opens one.
const fail = (...at: number[]): void => {
  failing.opened = 0
  failing.at = at
}

describe('replaceChapters', () => {
  beforeEach(() => fail())

  it('writes every changed chapter and leaves the others alone', async () => {
    const { root, texts, times } = await book()
    await replaceChapters(root, [
      { id: 1, text: 'one\n', mtime: times[0] },
      { id: 3, text: 'three\n', mtime: times[2] }
    ])
    expect([await read(root, 1), await read(root, 2), await read(root, 3)]).toEqual([
      'one\n',
      texts[1],
      'three\n'
    ])
  })

  it('writes nothing when any chapter changed since the preview', async () => {
    const { root, texts, times } = await book()
    await utimes(join(root, chapterFile(3)), new Date(), new Date(times[2] + 5000))
    await expect(
      replaceChapters(root, [
        { id: 1, text: 'one\n', mtime: times[0] },
        { id: 3, text: 'three\n', mtime: times[2] }
      ])
    ).rejects.toThrow('changed on disk')
    expect(await read(root, 1)).toBe(texts[0])
    expect(await read(root, 3)).toBe(texts[2])
  })

  it('snapshots every changed chapter first, under one operation', async () => {
    const { root, texts, times } = await book()
    await replaceChapters(root, [
      { id: 1, text: 'one\n', mtime: times[0] },
      { id: 3, text: 'three\n', mtime: times[2] }
    ])
    const [one] = await listSnapshots(root, 1)
    const [three] = await listSnapshots(root, 3)
    expect(one).toMatchObject({ reason: 'replace', chapters: 2 })
    expect(three.operation).toBe(one.operation)
    expect(await listSnapshots(root, 2)).toEqual([])
    expect((await readSnapshot(root, 1, one.id)).text).toBe(texts[0])
    expect((await readSnapshot(root, 3, three.id)).text).toBe(texts[2])
  })

  it('takes no snapshot when nothing is replaced', async () => {
    const { root } = await book()
    await replaceChapters(root, [])
    for (const id of [1, 2, 3]) expect(await listSnapshots(root, id)).toEqual([])
  })

  it('replaces nothing, and keeps no stray snapshot, when a snapshot cannot be saved', async () => {
    const { root, texts, times } = await book()
    // The second chapter's snapshot text.
    fail(3)
    await expect(
      replaceChapters(root, [
        { id: 1, text: 'one\n', mtime: times[0] },
        { id: 2, text: 'two\n', mtime: times[1] }
      ])
    ).rejects.toThrow(/Nothing was replaced.*ENOSPC/)
    expect(await read(root, 1)).toBe(texts[0])
    expect(await read(root, 2)).toBe(texts[1])
    expect(await listSnapshots(root, 1)).toEqual([])
    expect(await listSnapshots(root, 2)).toEqual([])
  })

  it('puts back the chapters already written when a later write fails', async () => {
    const { root, texts, times } = await book()
    // Snapshots 1–4, the first chapter write lands, the second fails.
    fail(6)
    await expect(
      replaceChapters(root, [
        { id: 1, text: 'one\n', mtime: times[0] },
        { id: 2, text: 'two\n', mtime: times[1] }
      ])
    ).rejects.toThrow(/^ENOSPC/)
    expect(await read(root, 1)).toBe(texts[0])
    expect(await read(root, 2)).toBe(texts[1])
    // The snapshots stay: they are copies of the text that is on disk again.
    expect(await listSnapshots(root, 1)).toHaveLength(1)
  })

  it('says which chapters could not be put back, and that Snapshots has them', async () => {
    const { root, texts, times } = await book()
    // The second chapter write fails, then putting the first one back fails too.
    fail(6, 7)
    await expect(
      replaceChapters(root, [
        { id: 1, text: 'one\n', mtime: times[0] },
        { id: 2, text: 'two\n', mtime: times[1] }
      ])
    ).rejects.toThrow(/0001\.md could not be put back.*in Snapshots/)
    expect(await read(root, 1)).toBe('one\n')
    expect(await read(root, 2)).toBe(texts[1])
    const [snap] = await listSnapshots(root, 1)
    expect((await readSnapshot(root, 1, snap.id)).text).toBe(texts[0])
  })

  it('refuses malformed lists before touching a file', async () => {
    const { root, texts, times } = await book()
    for (const changes of [
      null,
      'x',
      [{ id: 9, text: 'x', mtime: times[0] }],
      [{ id: 1, text: 1, mtime: times[0] }],
      [{ id: 1, text: 'x' }],
      [
        { id: 1, text: 'x', mtime: times[0] },
        { id: 1, text: 'y', mtime: times[0] }
      ],
      [null],
      Array.from({ length: 4 }, () => ({ id: 1, text: 'x', mtime: times[0] }))
    ]) {
      await expect(
        replaceChapters(root, changes as never),
        JSON.stringify(changes)
      ).rejects.toThrow('Not a list of chapter changes')
    }
    expect(await read(root, 1)).toBe(texts[0])
  })
})
