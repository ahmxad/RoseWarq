import { readFile } from 'fs/promises'
import { join } from 'path'
import { createBook, editor, expect, savedChapter, test } from './fixtures'

test.describe('Writing', () => {
  test('Given the welcome screen, when the writer creates an English book, then its first chapter opens', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work, { title: 'The River', lang: 'English' })
    const { page } = launched
    await expect(page.getByRole('banner')).toContainText('The River')
    await expect(page.getByRole('status')).toHaveText('Saved')
    const book = JSON.parse(await readFile(join(folder, 'book.json'), 'utf8'))
    expect(book).toMatchObject({ formatVersion: 1, title: 'The River', lang: 'en', dir: 'ltr' })
    await expect(editor(page).locator('p').first()).toHaveAttribute('dir', 'ltr')
  })

  test('Given an Urdu book, when the writer types Urdu and presses Enter, then the next paragraph stays right to left', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work, { title: 'کتاب', lang: 'Urdu' })
    const { page } = launched
    const text = editor(page)
    await text.click()
    await page.keyboard.type('یہ ایک گاؤں تھا۔')
    await page.keyboard.press('Enter')
    await page.keyboard.type('دوسرا پیراگراف')
    const paragraphs = text.locator('p')
    await expect(paragraphs).toHaveCount(2)
    for (const p of await paragraphs.all()) {
      await expect(p).toHaveAttribute('dir', 'rtl')
      await expect(p).toHaveAttribute('lang', 'ur')
    }
    // Urdu is drawn with the bundled Nastaliq font, not a system font.
    const font = await paragraphs.first().evaluate(async (p) => {
      await document.fonts.ready
      return {
        family: getComputedStyle(p).fontFamily,
        loaded: document.fonts.check('20px "Noto Nastaliq Urdu"', 'گاؤں')
      }
    })
    expect(font.family).toContain('Noto Nastaliq Urdu')
    expect(font.loaded).toBe(true)

    // An English line on an empty paragraph turns left to right, and Enter keeps that.
    await page.keyboard.press('Enter')
    await page.keyboard.type('An English line')
    await page.keyboard.press('Enter')
    await page.keyboard.type('and the next one 123')
    await expect(paragraphs.nth(2)).toHaveAttribute('dir', 'ltr')
    await expect(paragraphs.nth(2)).toHaveAttribute('lang', 'en')
    await expect(paragraphs.nth(3)).toHaveAttribute('dir', 'ltr')

    const file = await savedChapter(folder, 1, 'and the next one 123')
    expect(file).toContain(
      'یہ ایک گاؤں تھا۔\n\nدوسرا پیراگراف\n\n<!-- rw lang=en dir=ltr -->\nAn English line'
    )
  })

  test('Given a paragraph, when the writer formats it, then the toolbar shows the active styles', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    const { page } = launched
    const toolbar = page.getByRole('toolbar', { name: 'Formatting' })
    await editor(page).click()
    await page.keyboard.type('Hello world')
    await page.keyboard.press('Shift+Home')
    await page.keyboard.press('ControlOrMeta+B')
    await page.keyboard.press('ControlOrMeta+I')
    await expect(toolbar.getByRole('button', { name: 'Bold' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(toolbar.getByRole('button', { name: 'Italic' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(editor(page).locator('strong em, em strong')).toHaveText('Hello world')

    // Bold and italic carry on after the selection, as in any word processor, until turned off.
    await page.keyboard.press('End')
    await page.keyboard.press('ControlOrMeta+B')
    await page.keyboard.press('ControlOrMeta+I')
    await expect(toolbar.getByRole('button', { name: 'Bold' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    await page.keyboard.press('Enter')
    await page.keyboard.type('A heading')
    await toolbar.getByLabel('Text style').selectOption({ label: 'Heading 2' })
    await expect(editor(page).locator('h2')).toHaveText('A heading')
    await expect(editor(page)).toBeFocused()

    await page.keyboard.press('Enter')
    await toolbar.getByRole('button', { name: 'Bullet list' }).click()
    // A toolbar click hands focus back to the editor a moment later; keys typed before are lost.
    await expect(editor(page).locator('ul')).toBeVisible()
    await expect(editor(page)).toBeFocused()
    await page.keyboard.type('an item')
    await expect(toolbar.getByRole('button', { name: 'Bullet list' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await toolbar.getByRole('button', { name: 'Quote' }).click()
    await expect(editor(page).locator('blockquote')).toBeVisible()
    await expect(editor(page)).toBeFocused()
    await page.keyboard.type('quoted')
    await expect(editor(page).locator('blockquote')).toHaveText('quoted')

    // The direction switch flips this paragraph only, and stays after more typing.
    await toolbar.getByRole('button', { name: /^Switch paragraph direction/ }).click()
    await expect(editor(page).locator('blockquote p')).toHaveAttribute('dir', 'rtl')
    // Typed while the button still had focus, the leading space would press it again.
    await expect(editor(page)).toBeFocused()
    await page.keyboard.type(' still')
    await expect(editor(page).locator('blockquote p')).toHaveAttribute('dir', 'rtl')
    // Below 1024px the "Right to left" text is not shown, but screen readers must still hear it.
    await launched.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(1000, 700)
    )
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1000)
    await expect(
      toolbar.getByRole('button', { name: /^Switch paragraph direction/ })
    ).toHaveAccessibleName('Switch paragraph direction: RTL Right to left')
    await expect(editor(page).locator('h2')).toHaveAttribute('dir', 'ltr')

    const file = await savedChapter(folder, 1, 'quoted still')
    expect(file).toContain('***Hello world***')
    expect(file).toContain('## A heading')
    expect(file).toContain('- an item')
    expect(file).toContain('> <!-- rw lang=ur dir=rtl -->\n> quoted still')
  })
})
