import { readFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

test('Given the settings, when the writer changes theme, sizes and interface language, then they survive a restart', async ({
  launch,
  work,
  profile
}) => {
  await createTestBook(work)
  const first = await launch(`--book=${work}`)
  const { page } = first
  await expect(editor(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Comma')
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog).toBeVisible()

  await dialog.getByText('Sepia').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia')
  await dialog.getByLabel('Text size').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await dialog.getByLabel('Line height').focus()
  await page.keyboard.press('ArrowRight')
  await expect(dialog).toContainText('22')
  await expect(dialog).toContainText('2.3')

  // The interface turns Urdu and mirrors; the dialog keeps its place.
  await dialog.getByText('اردو').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ur')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('dialog', { name: 'ترتیبات' })).toBeVisible()
  await page.keyboard.press('Escape')
  const binder = await page.getByRole('complementary', { name: 'کتاب کا نقشہ' }).boundingBox()
  // Its accessible name is in Urdu now.
  const text = await page.locator('.ProseMirror').boundingBox()
  expect(binder!.x).toBeGreaterThan(text!.x)

  await expect
    .poll(async () => JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8')))
    .toMatchObject({ theme: 'sepia', uiLang: 'ur', fontSize: 22, lineHeight: 2.3 })
  await first.app.close()

  const second = await launch(`--book=${work}`)
  const html = second.page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'sepia')
  await expect(html).toHaveAttribute('dir', 'rtl')
  await expect(second.page.getByRole('button', { name: /^معلوماتی پینل/ })).toBeVisible()
  const size = await second.page
    .locator('.ProseMirror')
    .evaluate((e) => getComputedStyle(e).getPropertyValue('--editor-size'))
  expect(size.trim()).toBe('22px')
})

test('Given an open book, the writer changes its writing language and English font in Settings, and they are kept', async ({
  launch,
  work
}) => {
  await createTestBook(work, { chapters: [{ title: 'One', body: '' }, { title: 'Two' }] })
  const before = await readFile(join(work, 'chapters', '0002.md'), 'utf8')
  const first = await launch(`--book=${work}`)
  const { page } = first
  await expect(editor(page).locator('p').first()).toHaveAttribute('dir', 'rtl')
  // Book › Language and Typography… opens the Settings dialog at the book's section, also when
  // the window is too short to show the whole dialog.
  await first.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1000, 520)
  )
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(520)
  await first.app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()!
      .items.flatMap((group) => group.submenu?.items ?? [])
      .find((item) => item.label === 'Language and Typography…')!
      .click()
  )
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const section = dialog.getByRole('region', { name: /This book/ })
  await expect(section).toContainText('کتاب')
  await expect(section.getByRole('group', { name: 'Writing language' })).toBeInViewport()
  const language = section.getByRole('group', { name: 'Writing language' })
  await expect(language.getByRole('radio', { name: 'Urdu' })).toBeChecked()
  await language.getByText('English').click()
  await expect
    .poll(async () => JSON.parse(await readFile(join(work, 'book.json'), 'utf8')))
    .toMatchObject({ lang: 'en', dir: 'ltr' })
  // The empty first chapter follows; the written one keeps its own language.
  await expect
    .poll(() => readFile(join(work, 'chapters', '0001.md'), 'utf8'))
    .toContain('lang: en\ndir: ltr')
  expect(await readFile(join(work, 'chapters', '0002.md'), 'utf8')).toBe(before)

  const font = section.getByRole('combobox', { name: 'Font for English text' })
  await expect(font).toHaveText('Lora')
  // Scrolling the dialog would leave the open list behind its button, so the wheel closes it.
  await font.click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.mouse.move(500, 200)
  await page.mouse.wheel(0, -100)
  await expect(page.getByRole('listbox')).toBeHidden()
  await font.click()
  await page.getByRole('option', { name: 'Noto Nastaliq Urdu' }).click()
  await expect(font).toHaveText('Noto Nastaliq Urdu')
  await expect
    .poll(async () => JSON.parse(await readFile(join(work, 'book.json'), 'utf8')).font)
    .toBe('Noto Nastaliq Urdu')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(editor(page).locator('p').first()).toHaveAttribute('dir', 'ltr')
  await page.keyboard.type('Rain at last.')
  await first.app.close()

  const second = await launch(`--book=${work}`)
  await expect(editor(second.page)).toBeVisible()
  await second.page.keyboard.press('ControlOrMeta+Comma')
  const again = second.page.getByRole('dialog', { name: 'Settings' })
  await expect(again.getByRole('radio', { name: 'English', exact: true }).last()).toBeChecked()
  await expect(again.getByRole('combobox', { name: 'Font for English text' })).toHaveText(
    'Noto Nastaliq Urdu'
  )
})

test('Given the Blush theme chosen, it is kept after a restart and the window opens in its colors', async ({
  launch,
  work,
  profile
}) => {
  await createTestBook(work)
  const first = await launch(`--book=${work}`)
  await expect(editor(first.page)).toBeVisible()
  await first.page.keyboard.press('ControlOrMeta+Comma')
  await first.page.getByRole('dialog', { name: 'Settings' }).getByText('Blush').click()
  await expect(first.page.locator('html')).toHaveAttribute('data-theme', 'blush')
  await expect
    .poll(async () => JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8')).theme)
    .toBe('blush')
  await first.app.close()

  const { app, page } = await launch(`--book=${work}`)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'blush')
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(243, 234, 238)')
  expect(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())
  ).toMatch(/^#(ff)?f3eaee$/i)
})
