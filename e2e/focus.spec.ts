import { createBook, editor, expect, savedChapter, test } from './fixtures'

test('Given an open chapter, when the writer enters focus mode and leaves with Escape, then the text is intact', async ({
  launch,
  work
}) => {
  const launched = await launch()
  const folder = await createBook(launched, work)
  const { page } = launched
  await editor(page).click()
  await page.keyboard.type('Before focus. ')
  await page.getByRole('button', { name: /^Focus mode/ }).click()
  await expect(page.getByRole('banner').getByRole('button', { name: /^Focus mode/ })).toBeHidden()
  await expect(page.getByRole('complementary', { name: 'Book Navigator' })).toBeHidden()
  // The title bar keeps only the way out, and no menus.
  await expect(
    page.getByRole('banner').getByRole('button', { name: /Exit focus mode/ })
  ).toBeVisible()
  await expect(page.getByRole('menubar')).toBeHidden()

  await editor(page).click()
  await page.keyboard.press('End')
  await page.keyboard.type('Written in focus.')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('banner').getByRole('button', { name: /^Focus mode/ })).toBeVisible()
  await expect(editor(page)).toHaveText('Before focus. Written in focus.')
  await savedChapter(folder, 1, 'Before focus. Written in focus.')

  // The shortcut works too.
  await page.keyboard.press('ControlOrMeta+Shift+F')
  await expect(page.getByRole('banner').getByRole('button', { name: /^Focus mode/ })).toBeHidden()
  await page.getByRole('button', { name: /Exit focus mode/ }).click()
  await expect(page.getByRole('banner').getByRole('button', { name: /^Focus mode/ })).toBeVisible()
})
