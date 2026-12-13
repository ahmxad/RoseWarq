import { mkdir, readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { compileDefaults } from '../src/shared/compile'
import { createTestBook, english, mixed } from '../tests/support/factories'
import { docxParagraphs, epubFiles, pdfFacts, zipFirstName } from '../tests/support/exports'
import { answerSave, editor, expect, test, type Launched } from './fixtures'

// Exports the open book through the dialog and returns the file's bytes.
async function exportAs(launched: Launched, kind: string, file: string): Promise<Uint8Array> {
  const { app, page } = launched
  await answerSave(app, file)
  await page.getByRole('button', { name: 'Export' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export book' })
  await expect(dialog).toContainText('2') // chapters
  await dialog.getByRole('button', { name: new RegExp(`^${kind}`) }).click()
  await expect
    .poll(
      () =>
        stat(file).then(
          (s) => s.size,
          () => 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  return new Uint8Array(await readFile(file))
}

test.describe('Export', () => {
  // Two chapters: Urdu with an English paragraph, then English.
  test.beforeEach(async ({ work }) => {
    await createTestBook(work, {
      title: 'دو زبانیں',
      chapters: [
        { title: 'پہلا', body: mixed },
        { title: 'Second', body: english, lang: 'en', dir: 'ltr' }
      ]
    })
    // Notes sit in the book folder but are never part of an export.
    await mkdir(join(work, 'notes', 'chapters'), { recursive: true })
    await writeFile(join(work, 'notes', 'book.md'), 'NOTE-TEXT for the book\n')
    await writeFile(join(work, 'notes', 'chapters', '0001.md'), 'NOTE-TEXT نوٹ\n')
    // So are snapshots: the PDF keeps one page per chapter, DOCX and EPUB never have this text.
    const snapshots = join(work, '.rosewarq', 'snapshots', '0001')
    await mkdir(snapshots, { recursive: true })
    await writeFile(join(snapshots, '20261212T101530123Z-0123abcd.md'), 'SNAPSHOT-TEXT\n')
    // And synopses: corkboard planning, not text.
    await writeFile(
      join(work, '.rosewarq', 'planning.json'),
      JSON.stringify({
        formatVersion: 1,
        chapters: { 1: { synopsis: 'PLAN-TEXT', status: 'done' } }
      })
    )
  })

  test('Given a two-chapter book, when the writer exports a PDF, then the file is a whole PDF with a page per chapter', async ({
    launch,
    work
  }, testInfo) => {
    const launched = await launch(`--book=${work}`)
    await expect(editor(launched.page)).toBeVisible()
    const facts = pdfFacts(await exportAs(launched, 'PDF', testInfo.outputPath('book.pdf')))
    expect(facts.header).toBe('%PDF-')
    expect(facts.ends).toBe(true)
    expect(facts.pages).toBeGreaterThanOrEqual(2)
  })

  test('Given a two-chapter book, when the writer exports DOCX, then its paragraphs keep order and direction', async ({
    launch,
    work
  }, testInfo) => {
    const launched = await launch(`--book=${work}`)
    await expect(editor(launched.page)).toBeVisible()
    const paragraphs = docxParagraphs(
      await exportAs(launched, 'Word', testInfo.outputPath('book.docx'))
    )
    const texts = paragraphs.map((p) => p.text).filter(Boolean)
    // Each chapter opens with its title, as in the PDF.
    expect(texts[0]).toBe('پہلا')
    expect(texts[1]).toMatch(/^یہ ایک چھوٹا/)
    expect(texts.at(-1)).toBe(english)
    expect(paragraphs.find((p) => p.text.startsWith('یہ'))!.bidi).toBe(true)
    expect(paragraphs.find((p) => p.text === english)!.bidi).toBe(false)
    expect(texts.join('\n')).not.toContain('NOTE-TEXT')
    expect(texts.join('\n')).not.toContain('SNAPSHOT-TEXT')
    expect(texts.join('\n')).not.toContain('PLAN-TEXT')
  })

  test('Given a two-chapter book, when the writer exports EPUB, then it is a valid package with the font', async ({
    launch,
    work
  }, testInfo) => {
    const launched = await launch(`--book=${work}`)
    await expect(editor(launched.page)).toBeVisible()
    // Kept in test-results for EPUBCheck in the nightly run.
    const file = await exportAs(launched, 'EPUB', testInfo.outputPath('book.epub'))
    expect(zipFirstName(file)).toBe('mimetype')
    const files = epubFiles(file)
    expect(files['EPUB/content.opf']).toContain('<spine page-progression-direction="rtl">')
    expect(files['EPUB/chapter-1.xhtml']).toMatch(/<html [^>]*lang="ur" dir="rtl"/)
    expect(files['EPUB/chapter-2.xhtml']).toMatch(/<html [^>]*lang="en" dir="ltr"/)
    expect(Object.values(files).join('\n')).not.toContain('NOTE-TEXT')
    expect(Object.values(files).join('\n')).not.toContain('SNAPSHOT-TEXT')
    expect(Object.values(files).join('\n')).not.toContain('PLAN-TEXT')
    expect(files['EPUB/fonts/NotoNastaliqUrdu.ttf']).toMatch(/^<\d+ bytes>$/)
    expect(files['EPUB/fonts/Lora-normal.woff2']).toMatch(/^<\d+ bytes>$/)
  })

  test('Given compile settings with front and back matter, when the writer exports EPUB, then the matter is in reading order with the author', async ({
    launch,
    work
  }, testInfo) => {
    const file = structuredClone(compileDefaults)
    file.matter.author = 'مصنف'
    for (const item of [...file.matter.front, ...file.matter.back]) {
      item.on = ['title', 'copyright', 'dedication', 'toc', 'preface', 'about'].includes(item.kind)
      if (item.kind === 'preface') item.text = 'پیش لفظ کا متن'
    }
    await writeFile(join(work, '.rosewarq', 'compile.json'), JSON.stringify(file))
    const launched = await launch(`--book=${work}`)
    await expect(editor(launched.page)).toBeVisible()
    // Kept in test-results for EPUBCheck in the nightly run.
    const files = epubFiles(await exportAs(launched, 'EPUB', testInfo.outputPath('matter.epub')))
    const opf = files['EPUB/content.opf']
    expect(opf).toContain('<dc:creator>مصنف</dc:creator>')
    expect([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'front-1',
      'front-2',
      'front-3',
      'front-4',
      'front-5',
      'chapter-1',
      'chapter-2',
      'back-1',
      'licenses'
    ])
    expect(files['EPUB/front-5.xhtml']).toContain('پیش لفظ کا متن')
  })
})
