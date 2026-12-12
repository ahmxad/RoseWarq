import { readFile, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook, english } from '../tests/support/factories'
import { editor, expect, savedChapter, test } from './fixtures'

test('Given a chapter, the writer finds, steps through and replaces matches, keeping formatting', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [
      { body: 'The cat sat. **The cat** ran.\n\nکتاب اور کتاب‌خانہ', lang: 'en', dir: 'ltr' }
    ]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('cat')
  // The text takes the caret once the window is active; a key pressed before then is overtaken.
  await expect(editor(page)).toBeFocused()

  await page.keyboard.press('ControlOrMeta+F')
  const bar = page.getByRole('search', { name: 'Find in chapter' })
  const box = bar.getByRole('searchbox', { name: 'Find in chapter' })
  await expect(box).toBeFocused()
  await box.fill('cat')
  await expect(bar.getByRole('status')).toHaveText('1 of 2')
  await expect(page.locator('.find-match')).toHaveCount(2)
  await box.press('Enter')
  await expect(bar.getByRole('status')).toHaveText('2 of 2')
  await box.press('Shift+Enter')
  await expect(bar.getByRole('status')).toHaveText('1 of 2')

  await bar.getByRole('button', { name: 'Replace', exact: true }).first().click()
  await bar.getByLabel('Replace with').fill('dog')
  await bar.getByRole('button', { name: 'Replace', exact: true }).last().click()
  await expect(bar.getByRole('status')).toHaveText('1 of 1')
  await savedChapter(work, 1, 'The dog sat. **The cat** ran.')
  await bar.getByRole('button', { name: 'Replace all' }).click()
  await expect(bar.getByRole('status')).toHaveText('No matches')
  await savedChapter(work, 1, 'The dog sat. **The dog** ran.')

  // Whole words only: کتاب‌خانہ (with ZWNJ) is another word and stays as it is.
  await box.fill('کتاب')
  await expect(bar.getByRole('status')).toHaveText('1 of 2')
  await bar.getByRole('button', { name: 'Whole words only' }).click()
  await expect(bar.getByRole('status')).toHaveText('1 of 1')
  await bar.getByLabel('Replace with').fill('قلم')
  await bar.getByRole('button', { name: 'Replace all' }).click()
  await savedChapter(work, 1, 'قلم اور کتاب‌خانہ')

  // Undo brings the replacement back in one step; Escape closes and clears the highlights.
  await editor(page).press('ControlOrMeta+Z')
  await savedChapter(work, 1, 'کتاب اور کتاب‌خانہ')
  await page.keyboard.press('ControlOrMeta+F')
  await box.press('Escape')
  await expect(bar).toBeHidden()
  await expect(page.locator('.find-match')).toHaveCount(0)
})

test('Given a book, the writer previews a replacement in every chapter, then applies it', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [
      { title: 'پہلا', body: 'پرانا شہر اور **پرانا** دریا' },
      { title: 'Second', body: english, lang: 'en', dir: 'ltr' },
      { title: 'تیسرا', body: '<!-- rw lang=en dir=ltr -->\nThe پرانا bridge' }
    ]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('پرانا')
  const before = await readFile(join(work, 'chapters', '0002.md'), 'utf8')

  await page.keyboard.press('ControlOrMeta+Shift+H')
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('button', { name: 'Replace in book' }).click()
  await inspector.getByLabel('Search the book').fill('پرانا')
  await inspector.getByLabel('Replace with').fill('نیا')
  await inspector.getByRole('button', { name: 'Preview replacements' }).click()
  const preview = inspector.getByRole('region', { name: 'Preview replacements' })
  await expect(preview).toContainText('Replace 3 in 2 chapters')
  await expect(preview.getByRole('listitem')).toHaveCount(2)
  await expect(preview.locator('del').first()).toHaveText('پرانا')

  await preview.getByRole('button', { name: 'Replace 3 in 2 chapters…' }).click()
  await preview.getByRole('button', { name: 'Replace all' }).click()
  await expect(inspector).toContainText('Replaced 3 in 2 chapters.')
  await savedChapter(work, 1, 'نیا شہر اور **نیا** دریا')
  await savedChapter(work, 3, '<!-- rw lang=en dir=ltr -->\nThe نیا bridge')
  expect(await readFile(join(work, 'chapters', '0002.md'), 'utf8')).toBe(before)
  // The open chapter shows its new text.
  await expect(editor(page)).toContainText('نیا شہر')
})

test('Given a preview, when a chapter changes on disk before it is applied, then nothing is replaced', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [{ body: 'one word' }, { body: 'another word' }]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('one word')
  await page.keyboard.press('ControlOrMeta+Shift+H')
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('button', { name: 'Replace in book' }).click()
  await inspector.getByLabel('Search the book').fill('word')
  await inspector.getByLabel('Replace with').fill('line')
  await inspector.getByRole('button', { name: 'Preview replacements' }).click()
  await expect(inspector).toContainText('Replace 2 in 2 chapters')

  // Another program edits chapter 2.
  const path = join(work, 'chapters', '0002.md')
  const changed = (await readFile(path, 'utf8')).replace('another', 'their')
  await writeFile(path, changed)
  await utimes(path, new Date(), new Date(Date.now() + 5000))

  await inspector.getByRole('button', { name: 'Replace 2 in 2 chapters…' }).click()
  await inspector.getByRole('button', { name: 'Replace all' }).click()
  await expect(inspector).toContainText('A chapter changed after the preview')
  expect(await readFile(path, 'utf8')).toBe(changed)
  expect(await readFile(join(work, 'chapters', '0001.md'), 'utf8')).toContain('one word')
})

test('Given the find bar is open, opening another chapter keeps the search and leaves the focus in the text', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [{ body: 'دریا کا پانی' }, { title: 'دوسرا', body: 'دریا اور دریا' }]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('دریا')
  await page.keyboard.press('ControlOrMeta+F')
  const bar = page.getByRole('search', { name: 'Find in chapter' })
  await bar.getByRole('searchbox').fill('دریا')
  await expect(bar.getByRole('status')).toHaveText('1 of 1')
  await page.keyboard.press('ControlOrMeta+PageDown')
  await expect(editor(page)).toContainText('دریا اور دریا')
  await expect(bar.getByRole('searchbox')).toHaveValue('دریا')
  await expect(bar.getByRole('status')).toHaveText('1 of 2')
  await expect(editor(page)).toBeFocused()
})
