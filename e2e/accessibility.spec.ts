import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { createTestBook, mixed } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

// Automated checks find only part of the problems; docs/TESTING.md has the manual checklist.
async function violations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // The default mode opens a blank page to merge results, which Electron does not allow.
    .setLegacyMode()
    .analyze()
  return violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`
  )
}

test.describe('Accessibility @a11y', () => {
  test('the welcome screen, in English and in Urdu', async ({ launch }) => {
    const { page } = await launch()
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    expect(await violations(page)).toEqual([])
    await page.getByRole('radiogroup', { name: 'Interface language' }).getByText('اردو').click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ur')
    expect(await violations(page)).toEqual([])
  })

  test('the workspace, search, settings and export, in every theme', async ({ launch, work }) => {
    await createTestBook(work, { chapters: [{ body: mixed }, { title: 'دوسرا' }] })
    const { page } = await launch(`--book=${work}`)
    await expect(editor(page)).toBeVisible()
    for (const theme of ['Paper', 'Sepia', 'Midnight']) {
      await page.keyboard.press('ControlOrMeta+Comma')
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await settings.getByText(theme, { exact: true }).click()
      expect(await violations(page), `settings, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
      await expect(settings).toBeHidden()

      expect(await violations(page), `workspace, ${theme}`).toEqual([])
      await page.keyboard.press('ControlOrMeta+F')
      await page.getByLabel('Search the book').fill('village')
      await expect(page.getByRole('list', { name: 'Search' }).getByRole('listitem')).toHaveCount(1)
      expect(await violations(page), `search, ${theme}`).toEqual([])
      await page.getByLabel('Search the book').press('Escape')

      await page.getByRole('button', { name: 'Export' }).click()
      await expect(page.getByRole('dialog', { name: 'Export book' })).toBeVisible()
      expect(await violations(page), `export, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
    }
  })

  test('the help on the welcome screen opens from the keyboard, in English and in Urdu', async ({
    launch
  }) => {
    const { page } = await launch()
    const check = async (button: string, step: RegExp): Promise<void> => {
      const opener = page.getByRole('button', { name: button })
      await opener.focus()
      await page.keyboard.press('Enter')
      const help = page.getByRole('dialog', { name: button })
      await expect(help.getByRole('listitem')).toHaveCount(5)
      await expect(help).toContainText(step)
      expect(await help.evaluate((d) => d.contains(document.activeElement))).toBe(true)
      expect(await violations(page), button).toEqual([])
      await page.keyboard.press('Escape')
      await expect(help).toBeHidden()
      await expect(opener).toBeFocused()
    }
    await check('How books work', /choose where to keep it/)
    await page.getByRole('radiogroup', { name: 'Interface language' }).getByText('اردو').click()
    await check('کتابیں کیسے کام کرتی ہیں', /چنیں کہ اسے کہاں رکھنا ہے/)
  })

  test('dialogs take focus when they open and give it back when they close', async ({
    launch,
    work
  }) => {
    await createTestBook(work)
    const { page } = await launch(`--book=${work}`)
    await expect(editor(page)).toBeVisible()
    for (const [button, dialog] of [
      ['Export', 'Export book'],
      [/^Settings/, 'Settings']
    ] as const) {
      const opener = page.getByRole('button', { name: button })
      await opener.focus()
      await page.keyboard.press('Enter')
      const open = page.getByRole('dialog', { name: dialog })
      await expect(open).toBeVisible()
      expect(await open.evaluate((d) => d.contains(document.activeElement))).toBe(true)
      await page.keyboard.press('Escape')
      await expect(open).toBeHidden()
      await expect(opener).toBeFocused()
    }
  })

  test('the welcome screen works with the keyboard alone', async ({ launch }) => {
    const { page } = await launch()
    const reached: string[] = []
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab')
      reached.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute('aria-label') ??
            document.activeElement?.textContent ??
            ''
        )
      )
    }
    for (const name of ['Settings', 'Create book…', 'Open book…']) {
      expect(
        reached.some((r) => r.includes(name)),
        name
      ).toBe(true)
    }
    // Every focused control shows a focus ring.
    await page.getByRole('button', { name: 'Create book…' }).focus()
    const outline = await page.evaluate(
      () => getComputedStyle(document.activeElement!).outlineStyle
    )
    expect(outline).not.toBe('none')
  })
})
