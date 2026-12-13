import { readFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook, english, urdu } from '../tests/support/factories'
import { editor, expect, savedChapter, test } from './fixtures'

const file = (folder: string, ...path: string[]): Promise<string> =>
  readFile(join(folder, ...path), 'utf8').catch(() => '')

test('Given a book, the writer keeps book and chapter notes that survive a restart and never join the book', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [
      { title: 'پہلا', body: urdu },
      { title: 'Second', body: english, lang: 'en', dir: 'ltr' }
    ]
  })
  const first = await launch(`--book=${work}`)
  const { page } = first
  await expect(editor(page)).toContainText('گاؤں')
  const words = await page
    .locator('footer')
    .getByText(/words$/)
    .textContent()

  await page.keyboard.press('ControlOrMeta+Alt+I')
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await expect(inspector.getByRole('tab', { name: 'Notes' })).toHaveAttribute(
    'aria-selected',
    'true'
  )

  // Chapter notes, in Urdu: their own file, nothing in the chapter.
  const chapterNotes = inspector.getByLabel('Notes for پہلا')
  await chapterNotes.click()
  await page.keyboard.type('تحقیق کا نوٹ')
  await expect.poll(() => file(work, 'notes', 'chapters', '0001.md')).toContain('تحقیق کا نوٹ')
  await expect(inspector.getByRole('status')).toHaveText('Saved')

  // Book notes, in English.
  await inspector.getByRole('radio', { name: 'Book notes' }).click()
  await inspector.getByLabel('Book notes').click()
  await page.keyboard.type('Timeline idea')
  await expect.poll(() => file(work, 'notes', 'book.md')).toContain('Timeline idea')

  // Kept on chapter 1 while chapter 2 is open.
  await inspector.getByRole('radio', { name: 'پہلا' }).click()
  await inspector.getByRole('button', { name: 'Keep on this chapter' }).click()
  await expect(inspector).toContainText('Kept on: پہلا')
  await page.getByRole('complementary', { name: 'Book Navigator' }).getByText('Second').click()
  await expect(editor(page)).toContainText('village')
  await expect(inspector.getByLabel('Notes for پہلا')).toContainText('تحقیق کا نوٹ')
  await inspector.getByRole('button', { name: 'Keep on this chapter' }).click()
  await expect(inspector.getByLabel('Notes for Second')).toBeVisible()

  // Notes are not counted, searched or saved into chapters.
  expect(await file(work, 'chapters', '0001.md')).not.toContain('تحقیق')
  expect(await file(work, 'chapters', '0002.md')).not.toContain('Timeline')
  await page.getByRole('complementary', { name: 'Book Navigator' }).getByText('پہلا').click()
  await expect(page.locator('footer').getByText(/words$/)).toHaveText(words!)
  await inspector.getByRole('tab', { name: 'Search' }).click()
  await inspector.getByLabel('Search the book').fill('Timeline')
  await expect(inspector.getByText('No matches')).toBeVisible()
  await first.app.close()

  const second = await launch(`--book=${work}`)
  const again = second.page.getByRole('complementary', { name: 'Inspector' })
  // The inspector and its tab are remembered.
  await expect(again.getByRole('tab', { name: 'Search' })).toHaveAttribute('aria-selected', 'true')
  await again.getByRole('tab', { name: 'Notes' }).click()
  await expect(again.getByLabel('Notes for پہلا')).toContainText('تحقیق کا نوٹ')
  await again.getByRole('radio', { name: 'Book notes' }).click()
  await expect(again.getByLabel('Book notes')).toContainText('Timeline idea')
})

test('Given the inspector, its tabs switch by keyboard and it resizes and remembers its width', async ({
  launch,
  work,
  profile
}) => {
  await createTestBook(work)
  const first = await launch(`--book=${work}`)
  const { page } = first
  await expect(editor(page)).toBeVisible()
  await page.getByRole('button', { name: /^Show inspector/ }).click()
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('tab', { name: 'Notes' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(inspector.getByRole('tab', { name: 'Outline' })).toBeFocused()
  await expect(inspector.getByRole('tab', { name: 'Outline' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await page.keyboard.press('End')
  await expect(inspector.getByRole('tab', { name: 'References' })).toHaveAttribute(
    'aria-selected',
    'true'
  )

  const handle = inspector.getByRole('separator', { name: 'Resize inspector' })
  await expect(handle).toHaveAttribute('aria-valuenow', '300')
  // Toward the text widens it.
  await handle.press('ArrowLeft')
  await handle.press('ArrowLeft')
  await expect(handle).toHaveAttribute('aria-valuenow', '332')
  const box = (await inspector.boundingBox())!
  expect(Math.round(box.width)).toBe(332)
  await expect
    .poll(async () => JSON.parse((await file(profile, 'settings.json')) || '{}').inspectorWidth)
    .toBe(332)
  await first.app.close()

  const second = await launch(`--book=${work}`)
  await expect(second.page.getByRole('separator', { name: 'Resize inspector' })).toHaveAttribute(
    'aria-valuenow',
    '332'
  )
})

test('Given headings in Urdu and English, the outline follows the caret, filters and jumps', async ({
  launch,
  work
}) => {
  const body = [
    '# پہلا حصہ',
    '',
    urdu,
    '',
    '<!-- rw lang=en dir=ltr -->',
    '## Rain',
    '',
    '<!-- rw lang=en dir=ltr -->',
    english,
    '',
    '## بارش',
    '',
    urdu
  ].join('\n')
  await createTestBook(work, { chapters: [{ body }] })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('Rain')
  await page.getByRole('button', { name: /^Show inspector/ }).click()
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('tab', { name: 'Outline' }).click()
  const items = inspector.getByRole('treeitem')
  await expect(items).toHaveText(['پہلا حصہ', 'Rain', 'بارش'])
  await expect(items.nth(0).locator('bdi')).toHaveAttribute('lang', 'ur')
  await expect(items.nth(1).locator('bdi')).toHaveAttribute('dir', 'ltr')

  // Click to jump: the caret is in that heading, and it is the current one.
  await items.nth(2).click()
  await expect(items.nth(2)).toHaveAttribute('aria-current', 'location')
  await expect(editor(page)).toBeFocused()
  // Moving the caret moves the highlight.
  await editor(page).locator('h1').click()
  await expect(items.nth(0)).toHaveAttribute('aria-current', 'location')

  // Collapse from the keyboard, then filter.
  await items.nth(0).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(items).toHaveText(['پہلا حصہ'])
  await page.keyboard.press('ArrowRight')
  await expect(items).toHaveCount(3)
  await inspector.getByLabel('Filter headings').fill('بار')
  await expect(items).toHaveText(['پہلا حصہ', 'بارش'])
  await inspector.getByLabel('Filter headings').fill('')

  // A new heading shows at once.
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+Alt+3')
  await page.keyboard.type('Ending')
  await expect(items).toHaveText(['پہلا حصہ', 'Rain', 'بارش', 'Ending'])
  await expect(items.nth(3)).toHaveAttribute('aria-current', 'location')
  await savedChapter(work, 1, '### Ending')
})
