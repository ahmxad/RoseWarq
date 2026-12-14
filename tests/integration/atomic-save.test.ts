// A failed write must leave the previous file whole. The disk fails on purpose here: the real
// fs/promises, with one step made to throw.
import type { FileHandle } from 'fs/promises'
import { mkdir, readdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openBook, setChapters, writeChapter } from '../../src/main/bookFiles'
import { readPlan, writePlan } from '../../src/main/plan'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

type Step = 'write' | 'sync' | 'rename'
const failing = vi.hoisted(() => ({ step: null as Step | null, busy: 0 }))
const diskFull = (): Error => Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' })

vi.mock('fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('fs/promises')>()
  const open = async (...args: Parameters<typeof real.open>): Promise<FileHandle> => {
    const file = await real.open(...args)
    if (failing.step === 'write') {
      // Half the data reaches the disk, then the disk is full.
      file.writeFile = async (data) => {
        await file.write(String(data).slice(0, 3))
        throw diskFull()
      }
    }
    if (failing.step === 'sync') file.sync = async () => Promise.reject(diskFull())
    return file
  }
  const rename = async (...args: Parameters<typeof real.rename>): Promise<void> => {
    if (failing.step === 'rename') throw diskFull()
    // As on Windows while another program holds the file for a moment.
    if (failing.busy > 0 && failing.busy--) {
      throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
    }
    return real.rename(...args)
  }
  return { ...real, default: { ...real, open, rename }, open, rename }
})

async function failOnce<T>(step: Step, run: () => Promise<T>): Promise<void> {
  failing.step = step
  try {
    await expect(run()).rejects.toThrow('ENOSPC')
  } finally {
    failing.step = null
  }
}

describe('atomic saves', () => {
  afterEach(() => {
    failing.busy = 0
  })

  for (const step of ['write', 'sync', 'rename'] as const) {
    it(`keeps the saved chapter whole when the ${step} step fails`, async () => {
      const root = await tempDir()
      await createTestBook(root)
      await writeChapter(root, 1, 'the good text')
      await failOnce(step, () => writeChapter(root, 1, 'new text that never lands'))
      expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe('the good text')
      // No temporary file is left behind.
      expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])
      // The next save works.
      await writeChapter(root, 1, 'later text')
      expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe('later text')
    })
  }

  it('keeps a scene, and its links live, when saving the chapter without it fails', async () => {
    const root = await tempDir()
    const scene = (id: string, text: string): string =>
      `<!-- rw scene id=${id} title="T" -->\n\n${text}`
    await createTestBook(root, {
      chapters: [{ body: `${scene('aaa', 'One')}\n\n${scene('bbb', 'Two')}` }]
    })
    const links = JSON.stringify({
      formatVersion: 1,
      references: [
        {
          id: 'amina',
          kind: 'character',
          name: 'A',
          aliases: [],
          links: [{ chapter: 1, scene: 'bbb' }]
        }
      ]
    })
    await mkdir(join(root, 'notes'))
    await writeFile(join(root, 'notes', 'references.json'), links)
    const before = await readFile(join(root, chapterFile(1)), 'utf8')
    const deleted = before.replace(/\n\n<!-- rw scene id=bbb[\s\S]*$/, '\n')
    expect(deleted).not.toContain('id=bbb')
    for (const step of ['write', 'sync', 'rename'] as const) {
      await failOnce(step, () => writeChapter(root, 1, deleted))
    }
    expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe(before)
    expect(await readFile(join(root, 'notes', 'references.json'), 'utf8')).toBe(links)
    // Opened again, the scene is there, so the link to it is live and kept.
    expect((await openBook(root)).scenes[1].map((s) => s.id)).toEqual(['aaa', 'bbb'])
  })

  it('keeps book.json and its order when writing it fails', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const before = await readFile(join(root, 'book.json'), 'utf8')
    await failOnce('rename', () => setChapters(root, [2, 1]))
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(before)
    expect((await openBook(root)).book.chapters).toEqual([1, 2])
  })

  it('keeps the saved chapter planning when writing it fails', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const mtime = await writePlan(root, 1, { synopsis: 'the good synopsis', status: 'done' })
    for (const step of ['write', 'sync', 'rename'] as const) {
      await failOnce(step, () => writePlan(root, 1, { synopsis: 'never lands', status: null }))
    }
    expect(await readPlan(root)).toEqual({
      plans: { 1: { synopsis: 'the good synopsis', status: 'done' } },
      mtime
    })
    expect(await readdir(join(root, '.rosewarq'))).toEqual(['planning.json'])
  })

  it('saves once a file held by another program is let go', async () => {
    const root = await tempDir()
    await createTestBook(root)
    failing.busy = 2
    await writeChapter(root, 1, 'saved after a wait')
    expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe('saved after a wait')
  })

  it('gives up on a file that stays held, and keeps the saved chapter', async () => {
    const root = await tempDir()
    await createTestBook(root)
    await writeChapter(root, 1, 'the good text')
    failing.busy = 99
    await expect(writeChapter(root, 1, 'never lands')).rejects.toThrow('EPERM')
    expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe('the good text')
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])
  })
})
