// Bounded heavy workloads: big books, many chapters, many quick saves. Timings are reported, not
// judged: thresholds come once repeated runs show a stable baseline. `npm run test:stress`.
import { execFileSync } from 'child_process'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import {
  addChapter,
  openBook,
  readChapter,
  setChapters,
  writeChapter
} from '../../src/main/bookFiles'
import { readPlan, writePlan } from '../../src/main/plan'
import { fromMarkdown, isLossless, toMarkdown } from '../../src/renderer/src/book/markdown'
import { chapterWords } from '../../src/renderer/src/book/wordCount'
import type { SearchResults } from '../../src/shared/types'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)
const { openIndex, registerSearchHandlers, updateIndex } = await import('../../src/main/search')
registerSearchHandlers()

const timings: Record<string, number> = {}
async function timed<T>(name: string, run: () => Promise<T> | T): Promise<T> {
  const start = performance.now()
  const result = await run()
  timings[name] = Math.round(performance.now() - start)
  return result
}

afterAll(async () => {
  console.table(timings)
  await mkdir('test-results', { recursive: true })
  await writeFile('test-results/stress-timings.json', JSON.stringify(timings, null, 2))
})

async function generated(words: number, chapters: number): Promise<string> {
  const root = await tempDir()
  execFileSync(process.execPath, [
    'scripts/make-test-book.mjs',
    join(root, 'book'),
    String(words),
    String(chapters)
  ])
  electron.userData = await tempDir()
  return join(root, 'book')
}

const query = (text: string): Promise<SearchResults> => electron.invoke('search:query', text)

describe('a 200,000-word book in 40 chapters', () => {
  it('opens, indexes, searches and survives the editor without loss', async () => {
    const root = await generated(200_000, 40)
    const { book } = await timed('200k: open', () => openBook(root))
    await timed('200k: build index', () => openIndex(root))
    const found = await timed('200k: first query', () => query('village'))
    expect(found.results).toHaveLength(40)
    for (let i = 0; i < 20; i++) await query(i % 2 ? 'گاؤں' : 'river')
    await timed('200k: 20 more queries', () =>
      Promise.all(Array.from({ length: 20 }, () => query('برگد')))
    )

    let words = 0
    await timed('200k: load, save and count every chapter', async () => {
      for (const id of book.chapters) {
        const { text } = await readChapter(root, id)
        const { meta, doc } = fromMarkdown(text, book)
        expect(isLossless(text, book)).toBe(true)
        expect(toMarkdown(doc, meta)).toBe(text)
        words += chapterWords(text)
      }
    })
    expect(words).toBeGreaterThan(190_000)
  })
})

describe('a book with 300 chapters', () => {
  it('opens, adds and reorders without losing a chapter', async () => {
    const root = await generated(30_000, 300)
    const { book } = await timed('300 chapters: open', () => openBook(root))
    expect(book.chapters).toHaveLength(300)
    await timed('300 chapters: build index', () => openIndex(root))
    expect(await timed('300 chapters: add', () => addChapter(root))).toBe(301)
    const reversed = [...book.chapters, 301].reverse()
    await timed('300 chapters: reorder', () => setChapters(root, reversed))
    const reopened = await openBook(root)
    expect(reopened.book.chapters).toEqual(reversed)
    expect(Object.keys(reopened.titles)).toHaveLength(301)
  })
})

describe('corkboard planning for 300 chapters', () => {
  it('keeps a synopsis and status for each, by id, through 300 writes and a reorder', async () => {
    const root = await generated(3_000, 300)
    let mtime: number | null = null
    await timed('300 chapters: write 300 synopses', async () => {
      for (let id = 1; id <= 300; id++) {
        mtime = await writePlan(
          root,
          id,
          { synopsis: `خلاصہ ${id} `.repeat(40), status: 'writing' },
          mtime
        )
      }
    })
    await setChapters(
      root,
      Array.from({ length: 300 }, (_, i) => 300 - i)
    )
    const { plans } = await timed('300 chapters: read planning', () => readPlan(root))
    expect(Object.keys(plans)).toHaveLength(300)
    expect(plans[123].synopsis.startsWith('خلاصہ 123 ')).toBe(true)
  })
})

describe('many quick saves', () => {
  it('keeps the last of 200 saves of one chapter, and search sees only it', async () => {
    const root = await generated(2_000, 2)
    await openIndex(root)
    await timed('200 saves with index updates', async () => {
      for (let i = 0; i < 200; i++) {
        await writeChapter(root, 1, `---\ntitle: "x"\n---\n\nversion${i} text`)
        if (i % 10 === 0) await updateIndex()
      }
      await updateIndex()
    })
    expect(await readFile(join(root, 'chapters', '0001.md'), 'utf8')).toContain('version199 text')
    expect((await query('version199')).results.map((r) => r.id)).toEqual([1])
    expect((await query('version198')).results).toEqual([])
  })

  it('switches between two books 50 times and always searches the open one', async () => {
    const first = await generated(2_000, 2)
    const second = join(await tempDir(), 'book')
    execFileSync(process.execPath, ['scripts/make-test-book.mjs', second, '2000', '3'])
    await writeChapter(second, 3, 'only in the second book: zebra')
    await timed('50 book switches', async () => {
      for (let i = 0; i < 50; i++) {
        await openIndex(i % 2 ? first : second)
        expect((await query('zebra')).results, `switch ${i}`).toHaveLength(i % 2 ? 0 : 1)
      }
    })
  })
})
