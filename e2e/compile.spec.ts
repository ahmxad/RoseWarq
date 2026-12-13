// Compiling: the pages the writer previews are the pages the PDF prints. These tests read real
// PDFs back with poppler's pdfinfo and pdftotext (skipped where poppler is not installed).
import { execFileSync } from 'child_process'
import { mkdir, readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { compileDefaults, type CompileFile } from '../src/shared/compile'
import { createTestBook, urdu } from '../tests/support/factories'
import { answerSave, editor, expect, test, type Launched } from './fixtures'

const poppler = ((): boolean => {
  try {
    execFileSync('pdfinfo', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

// Each page's text, and the page size in points.
function readPdf(file: string): { pages: string[]; size: string } {
  const info = execFileSync('pdfinfo', [file], { encoding: 'utf8' })
  const count = Number(/Pages:\s+(\d+)/.exec(info)![1])
  const size = /Page size:\s+([\d.]+ x [\d.]+)/.exec(info)![1]
  const pages = Array.from({ length: count }, (_, i) =>
    execFileSync('pdftotext', ['-f', String(i + 1), '-l', String(i + 1), '-layout', file, '-'], {
      encoding: 'utf8'
    })
  )
  return { pages, size }
}

// pdftotext marks right-to-left runs with bidi controls; they are not text.
const lines = (page: string): string[] =>
  page
    .split('\n')
    .map((line) => line.replace(/[\u202A-\u202E\u2066-\u2069]/g, '').trim())
    .filter(Boolean)

// A chapter of numbered paragraphs, long enough for several pages.
const paragraphs = (chapter: number, count: number): string =>
  Array.from(
    { length: count },
    (_, i) =>
      `Marker C${chapter}P${i + 1} begins a paragraph about the village by the river, where the boats came in at dawn and everyone knew the way home.`
  ).join('\n\n')

async function writeCompile(work: string, change: (file: CompileFile) => void): Promise<void> {
  const file = structuredClone(compileDefaults)
  change(file)
  await mkdir(join(work, '.rosewarq'), { recursive: true })
  await writeFile(join(work, '.rosewarq', 'compile.json'), JSON.stringify(file))
}

async function exportPdf(launched: Launched, file: string): Promise<void> {
  const { app, page } = launched
  await answerSave(app, file)
  await page.getByRole('button', { name: 'Export' }).click()
  await page
    .getByRole('dialog', { name: 'Export book' })
    .getByRole('button', { name: /^PDF/ })
    .click()
  await expect
    .poll(
      () =>
        stat(file).then(
          (s) => s.size,
          () => 0
        ),
      { timeout: 60_000 }
    )
    .toBeGreaterThan(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
}

test.describe('Compiled PDF', () => {
  test.skip(!poppler, 'needs poppler-utils (pdfinfo, pdftotext)')

  test('Given an A5 book with roman front matter and odd-page chapters, when it is exported, then every paragraph, number and chapter start is where the settings put it', async ({
    launch,
    work
  }, testInfo) => {
    await createTestBook(work, {
      lang: 'en',
      title: 'River Book',
      chapters: [
        { title: 'Chapter One', body: paragraphs(1, 30), lang: 'en', dir: 'ltr' },
        { title: 'Chapter Two', body: paragraphs(2, 9), lang: 'en', dir: 'ltr' },
        { title: 'Chapter Three', body: paragraphs(3, 3), lang: 'en', dir: 'ltr' }
      ]
    })
    await writeCompile(work, (file) => {
      const preset = file.format
      preset.page = { ...preset.page, preset: 'A5', width: 148, height: 210, facing: true }
      preset.type.size = 11
      preset.chapters.begin = 'odd'
      file.matter.author = 'A. Writer'
      for (const item of file.matter.front) item.on = item.kind === 'title' || item.kind === 'toc'
      const body = preset.layouts.find((l) => l.id === 'body')!
      body.frames.push({
        ...body.frames[0],
        id: 'head',
        text: '{chapter}',
        anchorY: 'top',
        side: 'odd'
      })
      preset.layouts.find((l) => l.id === 'opening')!.hidden = ['head']
    })
    const launched = await launch(`--book=${work}`)
    await expect(editor(launched.page)).toBeVisible()
    const out = testInfo.outputPath('book.pdf')
    await exportPdf(launched, out)
    const { pages, size } = readPdf(out)
    await testInfo.attach('book.pdf', { path: out })

    // Chromium rounds the sheet to about a fifth of a millimetre.
    const [width, height] = size.split(' x ').map(Number)
    expect(Math.abs(width - (148 / 25.4) * 72)).toBeLessThan(1)
    expect(Math.abs(height - (210 / 25.4) * 72)).toBeLessThan(1)
    // Title page, blank, contents (iii), blank, then chapter one on page 5.
    expect(pages[0]).toContain('River Book')
    expect(pages[0]).toContain('A. Writer')
    expect(lines(pages[1])).toEqual([])
    expect(lines(pages[2])[0]).toBe('Contents')
    expect(lines(pages[2]).at(-1)).toBe('iii')
    expect(lines(pages[3])).toEqual([])

    // Every paragraph exactly once, in order: nothing lost or doubled at a page break.
    const text = pages.join('\n')
    const markers = [...text.matchAll(/Marker (C\d+P\d+)/g)].map((m) => m[1])
    expect(markers).toEqual([
      ...Array.from({ length: 30 }, (_, i) => `C1P${i + 1}`),
      ...Array.from({ length: 9 }, (_, i) => `C2P${i + 1}`),
      ...Array.from({ length: 3 }, (_, i) => `C3P${i + 1}`)
    ])

    // Each chapter starts on an odd page, at the number the contents give it.
    const contents = lines(pages[2])
    for (const title of ['Chapter One', 'Chapter Two', 'Chapter Three']) {
      const index = pages.findIndex((page, i) => i > 2 && lines(page)[0] === title)
      expect(index % 2, title).toBe(0)
      const folio = lines(pages[index]).at(-1)
      expect(contents.find((line) => line.startsWith(title))).toMatch(new RegExp(`${folio}$`))
    }
    // Main numbers start at 1 and count every page after it; blank pages show none.
    const first = pages.findIndex((page, i) => i > 2 && lines(page)[0] === 'Chapter One')
    expect(lines(pages[first]).at(-1)).toBe('1')
    for (let i = first; i < pages.length; i++) {
      const folio = lines(pages[i]).at(-1)
      if (lines(pages[i]).length) expect(folio, `page ${i + 1}`).toBe(String(i - first + 1))
    }
    // The running head is on odd body pages only.
    const odd = pages[first + 2]
    const even = pages[first + 1]
    expect(lines(odd)[0]).toBe('Chapter One')
    expect(lines(even)[0]).toMatch(/^Marker|^the|^[a-z]/)
  })

  test('Given an Urdu book with Urdu numerals, when it is exported, then its pages are numbered in Urdu digits', async ({
    launch,
    work
  }, testInfo) => {
    await createTestBook(work, {
      chapters: [{ title: 'پہلا باب', body: Array.from({ length: 30 }, () => urdu).join('\n\n') }]
    })
    await writeCompile(work, (file) => {
      file.format.sections.main.style = 'urdu'
      file.format.page = { ...file.format.page, preset: 'A5', width: 148, height: 210 }
    })
    const launched = await launch(`--book=${work}`)
    await expect(editor(launched.page)).toBeVisible()
    const out = testInfo.outputPath('urdu.pdf')
    await exportPdf(launched, out)
    await testInfo.attach('urdu.pdf', { path: out })
    const { pages } = readPdf(out)
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.map((page) => lines(page).at(-1))).toEqual(
      pages.map((_, i) => new Intl.NumberFormat('ur-u-nu-arabext').format(i + 1))
    )
    expect(await readFile(join(work, 'book.json'), 'utf8')).toContain('"formatVersion": 1')
  })
})
