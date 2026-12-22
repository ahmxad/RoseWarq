import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook, mixed } from '../tests/support/factories'
import { clickPopup, editor, expect, mac, popupItems, recordPopups, test } from './fixtures'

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

  test('the welcome screen with recent books, a book menu and the delete dialog, in every theme', async ({
    launch,
    profile,
    work
  }) => {
    const recent = [join(work, 'کتاب'), join(work, 'Rain'), join(work, 'Gone')]
    await createTestBook(recent[0])
    await createTestBook(recent[1], { lang: 'en', title: 'Rain' })
    for (const theme of ['light', 'sepia', 'dark', 'blush']) {
      await writeFile(join(profile, 'settings.json'), JSON.stringify({ theme, recent }))
      const launched = await launch()
      const { app, page } = launched
      await recordPopups(app)
      for (const lang of ['English', 'اردو']) {
        await page.getByRole('radiogroup').getByText(lang, { exact: true }).click()
        const at = `${theme}, ${lang}`
        expect(await violations(page), at).toEqual([])
        await page.getByRole('listitem').nth(1).getByRole('button').last().click()
        await expect.poll(() => popupItems(launched)).not.toEqual([])
        if (!mac) expect(await violations(page), `${at}, menu`).toEqual([])
        const [remove] = (await popupItems(launched)).at(-1)!
        await clickPopup(launched, remove)
        await expect(page.getByRole('dialog')).toBeVisible()
        expect(await violations(page), `${at}, delete dialog`).toEqual([])
        await page.keyboard.press('Escape')
      }
      await app.close()
    }
  })

  test('the workspace, search, settings and export, in every theme', async ({ launch, work }) => {
    await createTestBook(work, { chapters: [{ body: mixed }, { title: 'دوسرا' }] })
    const { page } = await launch(`--book=${work}`)
    await expect(editor(page)).toBeVisible()
    for (const theme of ['Paper', 'Sepia', 'Midnight', 'Blush']) {
      await page.keyboard.press('ControlOrMeta+Comma')
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await settings.getByText(theme, { exact: true }).click()
      expect(await violations(page), `settings, ${theme}`).toEqual([])
      // The book's font list, open over the dialog.
      await settings.getByRole('combobox', { name: 'Font for English text' }).click()
      await expect(page.getByRole('listbox')).toBeVisible()
      expect(await violations(page), `settings font list, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await expect(settings).toBeHidden()

      expect(await violations(page), `workspace, ${theme}`).toEqual([])
      await page.getByRole('combobox', { name: 'Text style' }).click()
      await expect(page.getByRole('listbox')).toBeVisible()
      expect(await violations(page), `text style list, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
      await page.keyboard.press('ControlOrMeta+Shift+H')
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

  test('the inspector tabs, quick open and the find bar, in Paper and Midnight, English and Urdu', async ({
    launch,
    work
  }) => {
    const body = `# عنوان\n\n${mixed}\n\n## Second`
    await createTestBook(work, { chapters: [{ body }, { title: 'دوسرا' }] })
    const { page } = await launch(`--book=${work}`)
    await expect(editor(page)).toBeVisible()
    for (const theme of ['Paper', 'Midnight']) {
      await page.keyboard.press('ControlOrMeta+Comma')
      await page.getByRole('dialog', { name: 'Settings' }).getByText(theme, { exact: true }).click()
      await page.keyboard.press('Escape')
      await page.keyboard.press('ControlOrMeta+Alt+I')
      const inspector = page.getByRole('complementary', { name: 'Inspector' })
      for (const tab of ['Notes', 'Outline', 'Statistics', 'Search', 'Snapshots']) {
        await inspector.getByRole('tab', { name: tab }).click()
        await expect(page.locator('#inspector-panel')).not.toBeEmpty()
        expect(await violations(page), `${tab}, ${theme}`).toEqual([])
      }
      // A snapshot, opened, and compared with the text.
      await inspector.getByRole('button', { name: 'Take snapshot' }).click()
      const snapshots = inspector.getByRole('list', { name: 'Snapshots' })
      await snapshots.getByRole('button', { expanded: false }).first().click()
      expect(await violations(page), `snapshot actions, ${theme}`).toEqual([])
      await snapshots.getByRole('button', { name: 'Restore…' }).click()
      const compare = page.getByRole('dialog', { name: /Snapshot and current text/ })
      await expect(compare).toContainText('the same')
      expect(await violations(page), `compare, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
      await expect(compare).toBeHidden()
      await page.keyboard.press('ControlOrMeta+Alt+I')
      await expect(inspector).toBeHidden()

      await page.keyboard.press('ControlOrMeta+F')
      const bar = page.getByRole('search', { name: 'Find in chapter' })
      await bar.getByRole('searchbox').fill('village')
      await bar.getByRole('button', { name: 'Replace', exact: true }).click()
      expect(await violations(page), `find bar, ${theme}`).toEqual([])
      await bar.getByRole('searchbox').press('Escape')
      // The focus goes back to the text.
      await expect(editor(page)).toBeFocused()

      await page.keyboard.press('ControlOrMeta+P')
      await expect(page.getByRole('dialog', { name: 'Open chapter' })).toBeVisible()
      expect(await violations(page), `quick open, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
    }
    await page.keyboard.press('ControlOrMeta+Comma')
    await page.getByRole('dialog', { name: 'Settings' }).getByText('اردو').click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+Alt+I')
    const inspector = page.getByRole('complementary', { name: 'معلوماتی پینل' })
    for (const tab of ['نوٹس', 'خاکہ', 'اعداد و شمار', 'تلاش', 'محفوظ نسخے']) {
      await inspector.getByRole('tab', { name: tab }).click()
      expect(await violations(page), `${tab}, Urdu`).toEqual([])
    }
  })

  test('the menus with a submenu open, and a context menu, in Paper and Midnight, English and Urdu', async ({
    launch,
    work
  }) => {
    test.skip(process.platform === 'darwin', 'macOS shows its menus natively')
    await createTestBook(work, { chapters: [{ body: mixed }] })
    const { page } = await launch(`--book=${work}`)
    await expect(editor(page)).toBeVisible()
    // Paper and Midnight, by the names each interface gives them.
    for (const [lang, theme] of [
      ['English', 'Paper'],
      ['English', 'Midnight'],
      ['اردو', 'کاغذ'],
      ['اردو', 'رات']
    ]) {
      await page.keyboard.press('ControlOrMeta+Comma')
      const settings = page.getByRole('dialog').first()
      // The interface language, first; the book's own language comes later in the dialog.
      await settings.getByText(lang, { exact: true }).first().click()
      await settings.getByText(theme, { exact: true }).click()
      await page.keyboard.press('Escape')
      // View, its last item (Theme) and that submenu, by keyboard.
      await page.keyboard.press('Alt+KeyV')
      await page.keyboard.press('End')
      await page.keyboard.press(lang === 'English' ? 'ArrowRight' : 'ArrowLeft')
      await expect(page.getByRole('menu')).toHaveCount(2)
      expect(await violations(page), `menu, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      // The text's label is in the interface language.
      await page.locator('.paper').click({ button: 'right' })
      await expect(page.getByRole('menu')).toBeVisible()
      expect(await violations(page), `context menu, ${theme}`).toEqual([])
      await page.keyboard.press('Escape')
    }
  })

  test('the corkboard, a card being edited and its menu, in every theme, English and Urdu', async ({
    launch,
    profile,
    work
  }) => {
    await createTestBook(work, {
      chapters: [{ body: mixed }, { title: 'Second', lang: 'en', dir: 'ltr' }, { title: '' }]
    })
    await mkdir(join(work, '.rosewarq'))
    await writeFile(
      join(work, '.rosewarq', 'planning.json'),
      JSON.stringify({
        formatVersion: 1,
        chapters: {
          1: { synopsis: 'گاؤں کی صبح\nMorning.', status: 'done' },
          2: { status: 'writing' }
        }
      })
    )
    for (const uiLang of ['en', 'ur']) {
      for (const theme of ['light', 'sepia', 'dark', 'blush']) {
        await writeFile(join(profile, 'settings.json'), JSON.stringify({ theme, uiLang }))
        const { app, page } = await launch(`--book=${work}`)
        await expect(page.locator('.ProseMirror')).toBeVisible()
        await page.keyboard.press('ControlOrMeta+2')
        const cards = page.locator('li[data-card]')
        await expect(cards).toHaveCount(3)
        const at = `${theme}, ${uiLang}`
        expect(await violations(page), at).toEqual([])
        await cards.nth(1).locator('.card-synopsis').click()
        await expect(cards.nth(1).getByRole('textbox')).toBeFocused()
        expect(await violations(page), `${at}, editing`).toEqual([])
        await page.keyboard.press('Escape')
        // The focus is back on the card's title, the one stop of the board.
        await expect(cards.nth(1).locator('.card-title')).toBeFocused()
        if (process.platform !== 'darwin') {
          await cards.nth(1).locator('.card-more').click()
          await expect(page.getByRole('menu')).toBeVisible()
          expect(await violations(page), `${at}, card menu`).toEqual([])
          await page.keyboard.press('Escape')
          await expect(cards.nth(1).locator('.card-more')).toBeFocused()
        }
        await app.close()
      }
    }
  })

  test('the Compile Studio, every tab, in Paper and Midnight, English and Urdu', async ({
    launch,
    profile,
    work
  }, testInfo) => {
    await createTestBook(work, {
      chapters: [{ body: mixed }, { title: 'Second', lang: 'en', dir: 'ltr' }]
    })
    for (const uiLang of ['en', 'ur']) {
      for (const theme of ['light', 'dark']) {
        await writeFile(join(profile, 'settings.json'), JSON.stringify({ theme, uiLang }))
        const { app, page } = await launch(`--book=${work}`)
        await expect(page.locator('.ProseMirror')).toBeVisible()
        await page.keyboard.press('ControlOrMeta+3')
        const tabs = page.getByRole('tab')
        await expect(tabs).toHaveCount(7)
        await expect(page.locator('.preview-page').first()).toBeVisible({ timeout: 20_000 })
        for (let i = 0; i < 7; i++) {
          await tabs.nth(i).click()
          const name = (await tabs.nth(i).textContent()) ?? String(i)
          const at = `${theme}, ${uiLang}, ${name}`
          expect(await violations(page), at).toEqual([])
          // Kept as the Studio's screenshots, one per tab, language and theme.
          await page.screenshot({ path: testInfo.outputPath(`studio-${uiLang}-${theme}-${i}.png`) })
        }
        // The tabs work with arrow keys, in the reading direction.
        await tabs.first().click()
        await page.keyboard.press(uiLang === 'ur' ? 'ArrowLeft' : 'ArrowRight')
        await expect(tabs.nth(1)).toBeFocused()
        await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
        await app.close()
      }
    }
  })

  test('the import preview, in English and Urdu', async ({ launch, work }) => {
    const book = join(work, 'book')
    await mkdir(book)
    await createTestBook(book)
    await writeFile(join(work, 'one.md'), `---\nauthor: x\n---\n\n${mixed}`)
    await writeFile(join(work, 'two.txt'), Buffer.from([0xe9]))
    const { page, app } = await launch(`--book=${book}`)
    await expect(editor(page)).toBeVisible()
    for (const [command, title] of [
      ['import', 'Import chapters'],
      ['درآمد', 'ابواب درآمد کریں']
    ]) {
      await app.evaluate(
        ({ dialog }, files) => {
          dialog.showOpenDialog = (async () => ({
            canceled: false,
            filePaths: files
          })) as typeof dialog.showOpenDialog
        },
        [join(work, 'one.md'), join(work, 'two.txt')]
      )
      await page.keyboard.press('ControlOrMeta+Shift+P')
      await page.keyboard.type(command)
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog', { name: title })).toBeVisible()
      expect(await violations(page), title).toEqual([])
      await page.keyboard.press('Escape')
      if (command === 'import') {
        await page.keyboard.press('ControlOrMeta+Comma')
        await page.getByRole('dialog', { name: 'Settings' }).getByText('اردو').click()
        await page.keyboard.press('Escape')
      }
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
    // The text takes the caret once the window is active; a key pressed before then is overtaken.
    await expect(editor(page)).toBeFocused()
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
