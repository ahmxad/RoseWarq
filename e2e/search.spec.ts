import { createTestBook, english, urdu } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

test('Given a book with Urdu and English chapters, when the writer searches, then the right chapter opens', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [
      { title: 'پہلا', body: urdu },
      { title: 'Second', body: english, lang: 'en', dir: 'ltr' },
      { title: 'تیسرا', body: 'یہ کتاب میری ہے۔' }
    ]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('گاؤں')

  await page.keyboard.press('ControlOrMeta+F')
  const panel = page.getByRole('complementary', { name: 'Search' })
  const box = panel.getByLabel('Search the book')
  await expect(box).toBeFocused()
  const results = panel.getByRole('list', { name: 'Search' }).getByRole('listitem')

  await box.fill('river')
  await expect(results).toHaveCount(1)
  await expect(results).toContainText('the river')

  // The Arabic spelling (ك ي) finds the Urdu word (ک ی).
  await box.fill('كتاب')
  // Wait for the new results, not the count: the earlier search also had one.
  await expect(results).toHaveText([/یہ کتاب میری/])
  await results.getByRole('button').click()
  await expect(editor(page)).toHaveText('یہ کتاب میری ہے۔')
  await expect(page.getByRole('banner')).toContainText('تیسرا')

  await box.fill('nothing-like-this')
  await expect(panel.getByText('No matches')).toBeVisible()
  await box.press('Escape')
  await expect(panel).toBeHidden()
})
