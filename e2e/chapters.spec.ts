import { readFile } from 'fs/promises'
import { join } from 'path'
import { createBook, editor, expect, savedChapter, test } from './fixtures'

test('Given a book, when chapters are added, renamed, moved and opened, then the order and titles survive a restart', async ({
  launch,
  work
}) => {
  const first = await launch()
  const folder = await createBook(first, work, { title: 'Chapters' })
  const { page } = first
  const binder = page.getByRole('complementary', { name: 'Book Navigator' })
  const rows = binder.getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem')

  await editor(page).click()
  await page.keyboard.type('Text of one')
  for (const [index, title] of ['One', 'Two', 'Three'].entries()) {
    if (index > 0) {
      await binder.getByRole('button', { name: 'New chapter' }).click()
      await expect(rows).toHaveCount(index + 1)
      await editor(page).click()
      await page.keyboard.type(`Text of ${title.toLowerCase()}`)
    }
    await binder.locator('[aria-selected="true"]').press('F2')
    await binder.getByLabel(`Chapter ${index + 1} title`).fill(title)
    await page.keyboard.press('Enter')
    await expect(rows.nth(index)).toContainText(title)
  }
  await savedChapter(folder, 3, 'Text of three')

  // Three moves up to the top, one row at a time (the menus' moves are in menu.spec).
  await binder.locator('[aria-selected="true"]').press('Alt+ArrowUp')
  await expect(rows).toHaveText([/One/, /Three/, /Two/])
  await binder.locator('[aria-selected="true"]').press('Alt+ArrowUp')
  await expect(rows).toHaveText([/Three/, /One/, /Two/])
  await rows.filter({ hasText: 'Two' }).click()
  await expect(editor(page)).toHaveText('Text of two')
  await expect(page.getByRole('banner')).toContainText('Two')
  await expect
    .poll(async () => JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).chapters)
    .toEqual([3, 1, 2])
  await first.app.close()

  const second = await launch(`--book=${folder}`)
  const reopened = second.page
    .getByRole('complementary', { name: 'Book Navigator' })
    .getByRole('tree', { name: 'Manuscript' })
    .getByRole('treeitem')
  await expect(reopened).toHaveText([/Three/, /One/, /Two/])
  await expect(editor(second.page)).toHaveText('Text of three')
})
