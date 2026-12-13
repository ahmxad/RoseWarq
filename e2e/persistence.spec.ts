import { readFile } from 'fs/promises'
import { join } from 'path'
import { createBook, editor, expect, savedChapter, test } from './fixtures'

test.describe('Persistence @smoke', () => {
  test('Given saved text, when the app restarts and the recent book opens, then all of it is back', async ({
    launch,
    work
  }) => {
    const first = await launch()
    const folder = await createBook(first, work, { title: 'Kept', lang: 'Urdu' })
    await editor(first.page).click()
    await first.page.keyboard.type('محفوظ متن')
    await first.page.keyboard.press('Enter')
    await first.page.keyboard.type('Saved English')
    await savedChapter(folder, 1, 'Saved English')
    await expect(first.page.getByRole('status')).toHaveText('Saved')
    await first.app.close()

    const second = await launch()
    await second.page.getByRole('button', { name: /^Kept/ }).click()
    const paragraphs = editor(second.page).locator('p')
    await expect(paragraphs.nth(0)).toHaveText('محفوظ متن')
    await expect(paragraphs.nth(0)).toHaveAttribute('dir', 'rtl')
    await expect(paragraphs.nth(1)).toHaveText('Saved English')
    await expect(paragraphs.nth(1)).toHaveAttribute('dir', 'ltr')
  })

  test('Given text typed a moment ago, when the window closes at once, then the text is on disk', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    await editor(launched.page).click()
    await launched.page.keyboard.type('typed just before closing')
    // No wait for the autosave: closing must flush it.
    await launched.app.close()
    const file = await readFile(join(folder, 'chapters', '0001.md'), 'utf8')
    expect(file).toContain('typed just before closing')
  })

  test('Given a change undone a moment ago, when the app quits at once, then it quits', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    const { app, page } = launched
    await editor(page).click()
    await page.keyboard.type('kept')
    await savedChapter(folder, 1, 'kept')
    await page.keyboard.type(' undone')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editor(page)).toHaveText('kept')
    // The save then has nothing to write and ends at once.
    let exited = false
    app.process().once('exit', () => (exited = true))
    await app.evaluate(({ app }) => app.quit())
    await expect.poll(() => exited).toBe(true)
  })
})
