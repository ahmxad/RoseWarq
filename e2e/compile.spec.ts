// Compiling: the pages the writer previews are the pages the PDF prints. These tests read real
// PDFs back with poppler's pdfinfo and pdftotext (skipped where poppler is not installed).
import { execFileSync } from 'child_process'
import { mkdir, readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { compileDefaults, type CompileFile, presets } from '../src/shared/compile'
import { createTestBook, english, urdu } from '../tests/support/factories'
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

const riverBook = (work: string, first = 20): Promise<unknown> =>
  createTestBook(work, {
    lang: 'en',
    title: 'River Book',
    chapters: [
      { title: 'Chapter One', body: paragraphs(1, first), lang: 'en', dir: 'ltr' },
      { title: 'Chapter Two', body: paragraphs(2, 6), lang: 'en', dir: 'ltr' }
    ]
  })

const savedCompile = (work: string): Promise<string> =>
  readFile(join(work, '.rosewarq', 'compile.json'), 'utf8').catch(() => '')

async function openStudio(launched: Launched): Promise<void> {
  const { page } = launched
  await expect(editor(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+3')
  await expect(page.getByRole('tablist', { name: 'Compile Studio' })).toBeVisible()
  await expect(pageCount(launched)).toHaveText(/^1 of \d+$/, { timeout: 20_000 })
}

const pageCount = ({ page }: Launched): ReturnType<Launched['page']['getByText']> =>
  page.getByText(/^(\d+ of \d+|Laying out pages…)$/)

const tab = ({ page }: Launched, name: string): Promise<void> =>
  page.getByRole('tab', { name, exact: true }).click()

// The widths of the pages the preview shows.
const pageWidths = ({ page }: Launched): Promise<string[]> =>
  page
    .locator('.preview-page > .book-page')
    .evaluateAll((pages) => pages.map((each) => (each as HTMLElement).style.width))

test.describe('Compile Studio', () => {
  test('Given a book, when the Compile Studio opens, then it shows the real pages and every tab', async ({
    launch,
    work,
    errors
  }, testInfo) => {
    await riverBook(work)
    const launched = await launch(`--book=${work}`)
    await openStudio(launched)
    for (const name of [
      'Document',
      'Page setup',
      'Sections',
      'Typography',
      'Headers & numbers',
      'Page layouts',
      'Preview'
    ]) {
      await tab(launched, name)
      await launched.page.screenshot({
        path: testInfo.outputPath(`studio-${name.replace(/\W+/g, '-')}.png`)
      })
    }
    expect(errors).toEqual([])
  })

  test('Given any interface theme, the Final Preview pages stay black on white and the book files are untouched', async ({
    launch,
    profile,
    work
  }) => {
    await riverBook(work)
    const files = async (): Promise<string[]> =>
      Promise.all(['book.json', 'chapters/0001.md'].map((f) => readFile(join(work, f), 'utf8')))
    const before = await files()
    const compile = await savedCompile(work)
    for (const theme of ['light', 'sepia', 'dark', 'blush']) {
      await writeFile(join(profile, 'settings.json'), JSON.stringify({ theme }))
      const launched = await launch(`--book=${work}`)
      await openStudio(launched)
      await tab(launched, 'Preview')
      const page = launched.page.locator('.preview-page > .book-page').first()
      await expect(page).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await expect(page).toHaveCSS('color', 'rgb(0, 0, 0)')
      await launched.app.close()
    }
    expect(await files()).toEqual(before)
    expect(await savedCompile(work)).toBe(compile)
  })

  test('Given the Studio, when the page size changes, then the preview follows and the setting survives leaving the Studio and a restart', async ({
    launch,
    work
  }) => {
    await riverBook(work)
    let launched = await launch(`--book=${work}`)
    await openStudio(launched)
    const before = await launched.page.locator('.preview-page').count()
    await tab(launched, 'Page setup')
    await launched.page.getByLabel('Page size').selectOption('A5')
    await expect.poll(() => pageWidths(launched)).toContain('148mm')
    expect(new Set(await pageWidths(launched))).toEqual(new Set(['148mm']))
    expect(await launched.page.locator('.preview-page').count()).toBeGreaterThan(before)
    await expect
      .poll(async () => JSON.parse((await savedCompile(work)) || '{}').format?.page?.width)
      .toBe(148)

    await launched.page.getByRole('button', { name: 'Back to writing' }).click()
    await expect(editor(launched.page)).toBeVisible()
    await openStudio(launched)
    await tab(launched, 'Page setup')
    await expect(launched.page.getByLabel('Page size')).toHaveValue('A5')

    await launched.app.close()
    launched = await launch(`--book=${work}`)
    await openStudio(launched)
    expect(new Set(await pageWidths(launched))).toEqual(new Set(['148mm']))
  })

  test('Given two quick changes, when the pages are laid out, then only the last settings are shown', async ({
    launch,
    work
  }) => {
    await riverBook(work)
    const launched = await launch(`--book=${work}`)
    await openStudio(launched)
    await tab(launched, 'Page setup')
    const size = launched.page.getByLabel('Page size')
    await size.selectOption('A5')
    await size.selectOption('Letter')
    await expect(pageCount(launched)).toHaveText(/^\d+ of \d+$/)
    await expect.poll(() => pageWidths(launched)).toContain('215.9mm')
    expect(new Set(await pageWidths(launched))).toEqual(new Set(['215.9mm']))
    const total = Number(/of (\d+)/.exec((await pageCount(launched).textContent())!)![1])
    expect(await launched.page.locator('.preview-page').count()).toBe(total)
  })

  test('Given a damaged compile file, when the Studio opens and settings change, then the file is kept until the writer resets it', async ({
    launch,
    work
  }) => {
    await riverBook(work)
    await mkdir(join(work, '.rosewarq'), { recursive: true })
    await writeFile(join(work, '.rosewarq', 'compile.json'), '{"formatVersion": 1, "format": ')
    const launched = await launch(`--book=${work}`)
    const { page } = launched
    await openStudio(launched)
    await expect(page.getByRole('alert')).toContainText('cannot be read')
    await tab(launched, 'Page setup')
    await page.getByLabel('Top').fill('40')
    await page.waitForTimeout(1500)
    expect(await savedCompile(work)).toBe('{"formatVersion": 1, "format": ')
    await page.getByRole('button', { name: 'Reset compile settings' }).click()
    await page.getByRole('button', { name: 'Replace the file with the default settings' }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect
      .poll(async () => JSON.parse((await savedCompile(work)) || '{}'))
      .toEqual(compileDefaults)
  })

  test('Given the page layouts, when the page number frame is nudged and dragged, then its position is saved and every page follows', async ({
    launch,
    work
  }) => {
    await riverBook(work)
    const launched = await launch(`--book=${work}`)
    const { page } = launched
    await openStudio(launched)
    await tab(launched, 'Page layouts')
    const frame = page.getByRole('button', { name: /^Text frame Page number/ })
    await frame.focus()
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+ArrowRight')
    const folio = async (): Promise<{ x: number; y: number }> => {
      const file = JSON.parse((await savedCompile(work)) || 'null') as CompileFile | null
      return (
        file?.format.layouts.find((l) => l.id === 'body')!.frames.find((f) => f.id === 'folio') ?? {
          x: 0,
          y: 0
        }
      )
    }
    await expect.poll(async () => (await folio()).x).toBe(13)
    const box = (await frame.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => (await folio()).y).toBeGreaterThan(20)
    await tab(launched, 'Preview')
    await expect(pageCount(launched)).toHaveText(/^\d+ of \d+$/)
    const tops = await page
      .locator('.preview-page .page-frame[data-id="folio"]')
      .evaluateAll((all) => all.map((each) => (each as HTMLElement).style.top))
    expect(tops.length).toBeGreaterThan(1)
    expect(new Set(tops).size).toBe(1)
  })

  test('Given running heads chosen in the Studio, when the PDF is exported from it, then it has the preview’s pages and heads', async ({
    launch,
    work
  }, testInfo) => {
    test.skip(!poppler, 'needs poppler-utils (pdfinfo, pdftotext)')
    await riverBook(work, 45)
    const launched = await launch(`--book=${work}`)
    const { page } = launched
    await openStudio(launched)
    await tab(launched, 'Headers & numbers')
    await page.getByLabel('Running head', { exact: true }).selectOption('book-chapter')
    await expect(page.locator('.preview-page .page-frame[data-id="head-even"]').first()).toHaveText(
      'River Book'
    )
    await expect(pageCount(launched)).toHaveText(/^\d+ of \d+$/)
    const total = Number(/of (\d+)/.exec((await pageCount(launched).textContent())!)![1])
    const out = testInfo.outputPath('studio.pdf')
    await answerSave(launched.app, out)
    await page.getByRole('button', { name: 'Export PDF' }).click()
    await expect
      .poll(
        () =>
          stat(out).then(
            (s) => s.size,
            () => 0
          ),
        { timeout: 60_000 }
      )
      .toBeGreaterThan(0)
    const pdf = readPdf(out)
    expect(pdf.pages).toHaveLength(total)
    expect(lines(pdf.pages[0])).not.toContain('River Book')
    expect(lines(pdf.pages[1])[0]).toBe('River Book')
    expect(lines(pdf.pages[2])[0]).toBe('Chapter One')
  })

  test('Given the export dialog, when it opens, then it says what each format leaves out and opens the Studio', async ({
    launch,
    work
  }) => {
    await riverBook(work)
    const launched = await launch(`--book=${work}`)
    const { page } = launched
    await expect(editor(page)).toBeVisible()
    await page.getByRole('button', { name: 'Export' }).click()
    const dialog = page.getByRole('dialog', { name: 'Export book' })
    await expect(dialog.getByRole('button', { name: /^EPUB/ })).toContainText('Left out: Page size')
    await dialog.getByRole('button', { name: 'Compile Studio…' }).click()
    await expect(page.getByRole('tablist', { name: 'Compile Studio' })).toBeVisible()
  })

  // For people to look at, as in layout.spec.ts: not compared, fonts differ per OS.
  test('screenshots of the Studio for review', async ({ launch, work }, testInfo) => {
    const longUrdu = Array.from({ length: 14 }, () => `${urdu} (۱۹۴۷ء) «گاؤں»`).join('\n\n')
    await createTestBook(work, {
      lang: 'ur',
      title: 'دریا کی کتاب',
      chapters: [
        { title: 'پہلا باب', body: longUrdu },
        { title: 'The English Chapter', body: paragraphs(2, 12), lang: 'en', dir: 'ltr' },
        { title: 'ملا جلا باب', body: `${longUrdu}\n\n<!-- rw lang=en dir=ltr -->\n${english}\n` }
      ]
    })
    await writeCompile(work, (file) => {
      file.format = structuredClone(presets.find((p) => p.id === 'urdu')!.format)
      file.format.chapters.begin = 'odd'
      file.matter.author = 'مصنف کا نام'
      for (const item of file.matter.front)
        item.on = ['title', 'copyright', 'toc', 'preface'].includes(item.kind)
      file.matter.front.find((item) => item.kind === 'preface')!.text = `${urdu}\n\n${english}`
      const body = file.format.layouts.find((l) => l.id === 'body')!
      body.frames.push({
        ...body.frames[0],
        id: 'head-odd',
        name: 'Odd head',
        text: '{chapter}',
        anchorY: 'top',
        side: 'odd'
      })
      body.frames.push({
        ...body.frames[0],
        id: 'head-even',
        name: 'Even head',
        text: '{book} · River Book',
        anchorY: 'top',
        side: 'even'
      })
      file.format.layouts.find((l) => l.id === 'opening')!.hidden = ['head-odd', 'head-even']
    })
    const launched = await launch(`--book=${work}`)
    const { page, app } = launched
    const shot = (name: string): Promise<Buffer> =>
      page.screenshot({ path: testInfo.outputPath(`${name}.png`) })
    await openStudio(launched)
    await shot('01-studio')
    await tab(launched, 'Page setup')
    await shot('02-page-setup')
    await tab(launched, 'Sections')
    await shot('03-numbering')
    await tab(launched, 'Page layouts')
    await shot('04-layout-designer')
    await page.getByRole('button', { name: /^Text frame Page number/ }).click()
    await shot('05-frame-selected')
    await tab(launched, 'Headers & numbers')
    await shot('06-running-heads')
    await tab(launched, 'Sections')
    await page.locator('.studio-panel').evaluate((panel) => panel.scrollTo(0, panel.scrollHeight))
    await shot('07-front-matter')
    await tab(launched, 'Preview')
    // The first page with this text, not counting the contents.
    const pageOf = async (text: string): Promise<number> =>
      page
        .locator('.preview-page > .book-page')
        .evaluateAll(
          (pages, text) =>
            pages.findIndex((p) => !p.querySelector('.toc-entry') && p.textContent!.includes(text)),
          text
        )
    const goTo = async (index: number): Promise<void> => {
      await page.getByLabel('Go to page').fill(String(index + 1))
      await page.waitForTimeout(300)
    }
    await goTo(await pageOf('Marker C2P1 '))
    await shot('08-english-preview')
    await goTo(await pageOf('پہلا باب'))
    await shot('09-urdu-preview')
    await goTo(await pageOf('ملا جلا باب'))
    await shot('10-mixed-preview')
    // The printed file, to compare with the preview by eye.
    const pdf = testInfo.outputPath('bilingual.pdf')
    await answerSave(app, pdf)
    await page.getByRole('button', { name: 'Export PDF' }).click()
    await expect
      .poll(
        () =>
          stat(pdf).then(
            (s) => s.size,
            () => 0
          ),
        { timeout: 60_000 }
      )
      .toBeGreaterThan(0)
    await page.getByRole('radio', { name: 'Spread' }).click()
    await goTo(4)
    await shot('11-facing-pages')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(800, 700)
    )
    await page.waitForTimeout(500)
    // Narrow windows show the chapters over the page; the writer closes them.
    await page.keyboard.press('Shift+F8')
    await page.waitForTimeout(300)
    await shot('12-narrow-window')
  })
})
