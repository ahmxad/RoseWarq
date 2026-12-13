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
