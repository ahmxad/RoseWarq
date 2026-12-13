import type { ElectronApplication } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook, english, urdu } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

// The next open dialog answers with these files, and counts that it was asked.
async function answerFiles(app: ElectronApplication, files: string[]): Promise<void> {
  await app.evaluate(({ dialog }, files) => {
    dialog.showOpenDialog = (async () => {
      ;(globalThis as { picks?: number }).picks =
        ((globalThis as { picks?: number }).picks ?? 0) + 1
      return { canceled: !files.length, filePaths: files }
    }) as typeof dialog.showOpenDialog
  }, files)
}

const picks = (app: ElectronApplication): Promise<number> =>
  app.evaluate(() => (globalThis as { picks?: number }).picks ?? 0)

test('Given Markdown and text files, the writer previews, retitles, reorders and imports them', async ({
  launch,
  work
}) => {
  const book = join(work, 'book')
  const sources = join(work, 'sources')
  await mkdir(book)
  await mkdir(sources)
  await createTestBook(book, { chapters: [{ title: 'پہلا' }] })
  const files: Record<string, string> = {
    'Rain.md': `# Rain\n\n${english}\n\n**Bold** words.\n`,
    'بارش.txt': `${urdu}\r\nدوسری سطر\r\n\r\n${english}\r\n`,
    'skip.txt': 'Not wanted.',
    'old.txt': Buffer.from([0x63, 0x61, 0x66, 0xe9]).toString('latin1')
  }
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(sources, name), name === 'old.txt' ? Buffer.from(text, 'latin1') : text)
  }
  const first = await launch(`--book=${book}`)
  const { page, app } = first
  await expect(editor(page)).toContainText('گاؤں')

  // Nothing happens when the dialog is cancelled.
  await answerFiles(app, [])
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('import')
  await page.keyboard.press('Enter')
  // The page is busy until the empty answer is back, and drops shortcuts meanwhile.
  await expect.poll(() => picks(app)).toBe(1)
  await expect(page.locator('.app')).not.toHaveAttribute('inert')
  const dialog = page.getByRole('dialog', { name: 'Import chapters' })
  await expect(dialog).toBeHidden()

  await answerFiles(
    app,
    Object.keys(files).map((name) => join(sources, name))
  )
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('import')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  const rows = dialog.getByRole('listitem')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('Markdown')
  await expect(rows.nth(1)).toContainText('Right to left')
  await expect(rows.nth(1).locator('[lang="ur"]')).toContainText('گاؤں')
  await expect(rows.nth(3)).toContainText('not UTF-8')
  await expect(dialog.getByLabel('Import old.txt')).toBeDisabled()

  // Retitle, exclude one, put the Urdu file first.
  await dialog.getByLabel('Chapter title for Rain.md').fill('Monsoon')
  await dialog.getByLabel('Import skip.txt').uncheck()
  await dialog.getByRole('button', { name: 'Move بارش.txt up' }).click()
  await expect(rows.nth(0)).toContainText('بارش.txt')
  await dialog.getByLabel('Chapter title for بارش.txt').fill('پہلا')
  await expect(rows.nth(0)).toContainText('Another chapter has this title.')
  await dialog.getByLabel('Chapter title for بارش.txt').fill('بارش')
  await dialog.getByRole('button', { name: 'Import 2 chapters' }).click()
  await expect(dialog).toBeHidden()

  // The first imported chapter opens; the binder lists both after the book's own.
  const binder = page.getByRole('complementary', { name: 'Book Navigator' })
  await expect(binder.getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem')).toHaveCount(
    3
  )
  await expect(
    binder.getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem').nth(1)
  ).toContainText('بارش')
  await expect(
    binder.getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem').nth(2)
  ).toContainText('Monsoon')
  await expect(editor(page).locator('p').first()).toHaveAttribute('dir', 'rtl')
  await expect(editor(page)).toContainText('دوسری سطر')
  await expect(editor(page).locator('p[dir="ltr"]')).toContainText('village')
  await binder.getByText('Monsoon').click()
  await expect(editor(page).locator('h1')).toHaveText('Rain')
  await expect(editor(page).locator('strong')).toHaveText('Bold')
  await first.app.close()

  // After a restart, and the source files are untouched.
  const second = await launch(`--book=${book}`)
  const again = second.page.getByRole('complementary', { name: 'Book Navigator' })
  await expect(again.getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem')).toHaveCount(3)
  expect(JSON.parse(await readFile(join(book, 'book.json'), 'utf8')).chapters).toEqual([1, 2, 3])
  for (const [name, text] of Object.entries(files)) {
    const bytes = await readFile(join(sources, name))
    expect(bytes.equals(Buffer.from(text, name === 'old.txt' ? 'latin1' : 'utf8')), name).toBe(true)
  }
})
