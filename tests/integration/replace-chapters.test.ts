// Book-wide replacement writes several chapters: all of them, or none.
import type { FileHandle } from 'fs/promises'
import { readFile, utimes } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { mtimeOf, replaceChapters } from '../../src/main/bookFiles'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

// The write of the nth temporary file fails, as when the disk fills up halfway.
const failing = vi.hoisted(() => ({ at: 0 }))
vi.mock('fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('fs/promises')>()
  const open = async (...args: Parameters<typeof real.open>): Promise<FileHandle> => {
    const file = await real.open(...args)
    if (failing.at > 0 && --failing.at === 0) {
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

describe('replaceChapters', () => {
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

  it('puts back the chapters already written when a later write fails', async () => {
    const { root, texts, times } = await book()
    // The first write lands, the second fails.
    failing.at = 2
    await expect(
      replaceChapters(root, [
        { id: 1, text: 'one\n', mtime: times[0] },
        { id: 2, text: 'two\n', mtime: times[1] }
      ])
    ).rejects.toThrow('ENOSPC')
    failing.at = 0
    expect(await read(root, 1)).toBe(texts[0])
    expect(await read(root, 2)).toBe(texts[1])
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
