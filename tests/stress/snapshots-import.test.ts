// M13 workloads: many snapshots, large comparisons, large imports. Timings reported, not judged.
import { execFileSync } from 'child_process'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { mtimeOf, openBook, readChapter } from '../../src/main/bookFiles'
import { importChapters, readSources } from '../../src/main/importFiles'
import {
  createSnapshot,
  listSnapshots,
  replaceChapters,
  restoreSnapshot
} from '../../src/main/snapshots'
import { diffLines } from '../../src/renderer/src/book/diff'
import { chapterText, type ImportItem, prepareImport } from '../../src/renderer/src/book/importFile'
import type { SearchResults } from '../../src/shared/types'
import { english, urdu } from '../support/factories'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)
const { openIndex, updateIndex } = await import('../../src/main/search')
const { registerSearchHandlers } = await import('../../src/main/search')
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
  await writeFile('test-results/stress-m13-timings.json', JSON.stringify(timings, null, 2))
})

// One 50,000-word chapter.
async function bigChapter(): Promise<string> {
  const root = join(await tempDir(), 'book')
  execFileSync(process.execPath, ['scripts/make-test-book.mjs', root, '50000', '1'])
  electron.userData = await tempDir()
  return root
}

describe('snapshots of a 50,000-word chapter', () => {
  it('takes, lists 300, compares and restores within the timings reported', async () => {
    const root = await bigChapter()
    await timed('snapshot 50k-word chapter', () => createSnapshot(root, 1, 'big'))
    for (let i = 0; i < 299; i++) await createSnapshot(root, 1, `v${i}`)
    const list = await timed('list 300 snapshots', () => listSnapshots(root, 1))
    expect(list).toHaveLength(300)

    const { text } = await readChapter(root, 1)
    const lines = text.split('\n')
    lines[Math.floor(lines.length / 2)] = 'نیا پیراگراف'
    const changed = lines.join('\n')
    const diff = await timed('diff 50k-word chapter, one change', () => diffLines(text, changed))
    expect(diff!.filter((l) => l.kind !== 'same')).toHaveLength(2)
    await timed('diff 50k-word chapter, every line changed', () =>
      diffLines(text, lines.map((l) => `${l}.`).join('\n'))
    )

    await writeFile(join(root, 'chapters', '0001.md'), changed)
    await timed('restore 50k-word chapter', async () =>
      restoreSnapshot(root, 1, list.at(-1)!.id, await mtimeOf(root, 1))
    )
    expect((await readChapter(root, 1)).text).toBe(text)
  })

  it('snapshots 40 chapters before a Replace All', async () => {
    const root = join(await tempDir(), 'book')
    execFileSync(process.execPath, ['scripts/make-test-book.mjs', root, '200000', '40'])
    const { book } = await openBook(root)
    const changes = await Promise.all(
      book.chapters.map(async (id) => ({ id, text: 'replaced\n', mtime: await mtimeOf(root, id) }))
    )
    await timed('Replace All in 40 chapters with snapshots', () => replaceChapters(root, changes))
    expect(await listSnapshots(root, 40)).toHaveLength(1)
  })
})

describe('importing large files', () => {
  it('reads, prepares, imports and indexes a 5 MiB text file and a 20-file mixed batch', async () => {
    const root = join(await tempDir(), 'book')
    execFileSync(process.execPath, ['scripts/make-test-book.mjs', root, '1000', '1'])
    electron.userData = await tempDir()
    await openIndex(root)
    const sources = await tempDir()

    // About 5 MiB of Urdu and English paragraphs, some with line breaks.
    const paragraph = `${urdu}\n${english}\n\n${urdu} ${urdu}\n\n`
    const big = paragraph.repeat(Math.floor((5 * 1024 * 1024) / Buffer.byteLength(paragraph)))
    await writeFile(join(sources, 'big.txt'), big)
    const [source] = await timed('read 5 MiB text', () => readSources([join(sources, 'big.txt')]))
    expect(source.error).toBeUndefined()
    const item = (await timed('prepare 5 MiB text', () =>
      prepareImport(source, { lang: 'ur', dir: 'rtl' })
    )) as ImportItem
    expect(item.warnings).toEqual([])

    const names: string[] = []
    for (let i = 0; i < 20; i++) {
      const name = i % 2 ? `${i}.md` : `${i}.txt`
      await writeFile(
        join(sources, name),
        i % 2 ? `# ${english}\n\n${urdu}\n`.repeat(500) : paragraph.repeat(200)
      )
      names.push(join(sources, name))
    }
    const batch = await timed('read 20 files', () => readSources(names))
    const items = (await timed('prepare 20 files', () =>
      batch.map((s) => prepareImport(s, { lang: 'ur', dir: 'rtl' }))
    )) as ImportItem[]
    const texts = [item, ...items].map((i) => chapterText(i, i.title))
    const ids = await timed('import 21 chapters', () => importChapters(root, texts))
    expect(ids).toEqual(Array.from({ length: 21 }, (_, i) => i + 2))
    await timed('index 21 imported chapters', () => updateIndex())
    const found: SearchResults = await electron.invoke('search:query', 'village')
    expect(found.results.length).toBeGreaterThanOrEqual(21)
    expect(await readFile(join(sources, 'big.txt'), 'utf8')).toBe(big)
  })
})
