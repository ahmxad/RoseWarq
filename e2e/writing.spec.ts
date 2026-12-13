import { createTestBook, urdu } from '../tests/support/factories'
import { editor, expect, savedChapter, test } from './fixtures'

test('Given chapter titles, Quick Open finds one by fuzzy title and opens it', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [
      { title: 'The Village' },
      { title: 'The Third Road', body: 'Road text', lang: 'en', dir: 'ltr' },
      { title: 'بارش کے بعد', body: 'بارش کا متن' }
    ]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toBeVisible()

  await page.keyboard.press('ControlOrMeta+P')
  const dialog = page.getByRole('dialog', { name: 'Open chapter' })
  const box = dialog.getByRole('combobox')
  await expect(box).toBeFocused()
  await box.fill('thrd rd')
  await expect(dialog.getByRole('option').first()).toHaveText(/2\. The Third Road/)
  await box.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(editor(page)).toHaveText('Road text')

  await page.keyboard.press('ControlOrMeta+P')
  await box.fill('بارش')
  await expect(dialog.getByRole('option')).toHaveCount(1)
  await box.press('Enter')
  await expect(editor(page)).toHaveText('بارش کا متن')

  // An empty query lists the chapters opened last first.
  await page.keyboard.press('ControlOrMeta+P')
  await expect(dialog.getByRole('option').nth(0)).toContainText('بارش کے بعد')
  await expect(dialog.getByRole('option').nth(1)).toContainText('The Third Road')
  await box.press('Escape')
  await expect(dialog).toBeHidden()
})

test('Given a session goal, writing and deleting words in two chapters counts only what the book gained', async ({
  launch,
  work
}) => {
  await createTestBook(work, { chapters: [{ body: urdu }, { body: '' }] })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('گاؤں')
  await page.getByRole('button', { name: /^Show inspector/ }).click()
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('tab', { name: 'Statistics' }).click()
  await inspector.getByLabel('Goal (words)').fill('20')
  const written = inspector.getByRole('definition').first()

  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' ایک دو تین چار پانچ چھ سات آٹھ نو دس')
  await expect(written).toHaveText('+10')
  await expect(inspector.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  await expect(page.locator('footer')).toContainText('+10 / 20')
  // Deleting five of them takes them off again.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ControlOrMeta+Backspace')
  await expect(written).toHaveText('+5')

  // Another chapter adds to the same session.
  await page.getByRole('complementary', { name: 'Book Navigator' }).getByText('باب 2').click()
  await editor(page).click()
  await page.keyboard.type('one two three')
  await expect(written).toHaveText('+8')
  await savedChapter(work, 2, 'one two three')
  await expect(inspector).toContainText('12 to go')
  // The book count is this chapter as typed plus the others as saved, each once.
  await expect(inspector.getByRole('table')).toContainText('3')
})

test('Typewriter mode keeps the caret line at the same height while typing and moving by keyboard', async ({
  launch,
  work
}) => {
  const body = Array.from({ length: 60 }, (_, i) => `${urdu} ${i}`).join('\n\n')
  await createTestBook(work, { chapters: [{ body }] })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page)).toContainText('گاؤں')

  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.getByRole('dialog', { name: 'Commands' }).getByRole('combobox').fill('Typewriter')
  await page.keyboard.press('Enter')
  await expect(page.locator('.app')).toHaveClass(/typewriter/)

  // Where the caret's line is, as a share of the visible page.
  const height = (): Promise<number> =>
    page.evaluate(() => {
      const caret = window.getSelection()!.getRangeAt(0).getBoundingClientRect()
      const view = document.querySelector('.canvas')!.getBoundingClientRect()
      return ((caret.top + caret.bottom) / 2 - view.top) / view.height
    })
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+Home')
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown')
  await expect.poll(height).toBeCloseTo(0.45, 1)
  await page.keyboard.type(' نیا')
  await expect.poll(height).toBeCloseTo(0.45, 1)
  await page.keyboard.press('ControlOrMeta+End')
  await expect.poll(height).toBeCloseTo(0.45, 1)

  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.getByRole('dialog', { name: 'Commands' }).getByRole('combobox').fill('Typewriter')
  await page.keyboard.press('Enter')
  await expect(page.locator('.app')).not.toHaveClass(/typewriter/)
  await expect(page.getByRole('status')).toHaveText('Saved')
  await savedChapter(work, 1, 'نیا')
})
