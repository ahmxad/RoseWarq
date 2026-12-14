import { readFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook } from '../tests/support/factories'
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
    await toolbar.getByRole('combobox', { name: 'Text style' }).click()
    await page.getByRole('option', { name: 'Heading 2' }).click()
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

test.describe('Text style drop-down', () => {
  test('Given the formatting toolbar, the text style list works by keyboard and mouse and keeps the shortcuts', async ({
    launch,
    work
  }) => {
    await createTestBook(work, {
      lang: 'en',
      chapters: [{ body: 'First line', lang: 'en', dir: 'ltr' }]
    })
    const { app, page } = await launch(`--book=${work}`)
    const style = page.getByRole('toolbar', { name: 'Formatting' }).getByRole('combobox', {
      name: 'Text style'
    })
    const list = page.getByRole('listbox', { name: 'Text style' })
    const lit = async (): Promise<string | null> => {
      const id = await style.getAttribute('aria-activedescendant')
      return id && page.locator(`[id="${id}"]`).textContent()
    }
    await editor(page).click()
    await expect(style).toHaveText('Paragraph')

    // Every style is offered, the current one checked.
    await style.click()
    await expect(list.getByRole('option')).toHaveText([
      'Paragraph',
      'Heading 1',
      'Heading 2',
      'Heading 3'
    ])
    await expect(list.getByRole('option', { selected: true })).toHaveText('Paragraph')
    // Inside the window, under its button.
    const button = (await style.boundingBox())!
    const box = (await list.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(button.y + button.height)
    expect(box.x).toBeCloseTo(button.x, 0)
    // Escape closes it and leaves the focus on the button.
    await page.keyboard.press('Escape')
    await expect(list).toBeHidden()
    await expect(style).toBeFocused()

    // ↓ opens on the current style; ↓ End Home move; type-to-select; Enter applies and goes back to the text.
    await page.keyboard.press('ArrowDown')
    await expect(list).toBeVisible()
    expect(await lit()).toBe('Paragraph')
    await page.keyboard.press('ArrowDown')
    expect(await lit()).toBe('Heading 1')
    await page.keyboard.press('End')
    expect(await lit()).toBe('Heading 3')
    await page.keyboard.press('Home')
    expect(await lit()).toBe('Paragraph')
    await page.keyboard.press('h')
    expect(await lit()).toBe('Heading 1')
    await page.keyboard.press('h')
    expect(await lit()).toBe('Heading 2')
    // Opened again, typing starts afresh; a space inside a typed name is part of it, not a choice.
    await page.keyboard.press('Escape')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('heading 3')
    await expect(list).toBeVisible()
    expect(await lit()).toBe('Heading 3')
    // Typed on the closed button, the name opens the list at its option.
    await page.keyboard.press('Escape')
    await page.keyboard.type('heading 2')
    expect(await lit()).toBe('Heading 2')
    await page.keyboard.press('Enter')
    await expect(editor(page).locator('h2')).toHaveText('First line')
    await expect(editor(page)).toBeFocused()
    await expect(style).toHaveText('Heading 2')

    // Each style by mouse, and back to a paragraph.
    for (const [name, tag] of [
      ['Heading 1', 'h1'],
      ['Heading 3', 'h3'],
      ['Paragraph', 'p']
    ]) {
      await style.click()
      await list.getByRole('option', { name }).click()
      await expect(editor(page).locator(tag).first()).toHaveText('First line')
      await expect(list).toBeHidden()
    }
    // A click outside closes it without a change.
    await style.click()
    await editor(page).click()
    await expect(list).toBeHidden()
    await expect(style).toHaveText('Paragraph')

    // The shortcuts are unchanged and the button follows them.
    await page.keyboard.press('ControlOrMeta+Alt+2')
    await expect(style).toHaveText('Heading 2')
    await page.keyboard.press('ControlOrMeta+Alt+0')
    await expect(style).toHaveText('Paragraph')

    // In Urdu the list opens under its button and stays in a narrow window.
    await page.keyboard.press('ControlOrMeta+,')
    await page.getByRole('dialog').getByText('اردو', { exact: true }).first().click()
    await page.keyboard.press('Escape')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(720, 600)
    )
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(720)
    // Narrow, the navigator lies over the page: put it away.
    await page.keyboard.press('Shift+F8')
    const urdu = page.getByRole('combobox', { name: 'متن کا انداز' })
    await urdu.click()
    const options = page.getByRole('listbox').getByRole('option')
    await expect(options).toHaveText(['پیراگراف', 'سرخی 1', 'سرخی 2', 'سرخی 3'])
    const at = (await urdu.boundingBox())!
    const shown = (await page.getByRole('listbox').boundingBox())!
    expect(shown.x).toBeGreaterThanOrEqual(0)
    expect(shown.x + shown.width).toBeLessThanOrEqual(720)
    expect(shown.x + shown.width).toBeCloseTo(at.x + at.width, 0)
  })
})
