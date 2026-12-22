import AxeBuilder from '@axe-core/playwright'
import type { ElectronApplication } from '@playwright/test'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook } from '../tests/support/factories'
import { createBook, editor, expect, keys, type Launched, savedChapter, test } from './fixtures'

// Playwright cannot open native menus, so a test clicks the item in the main process: the same
// click handler the user's mouse would run. `index` picks an item of the item's submenu.
async function clickMenu(app: ElectronApplication, id: string, index?: number): Promise<void> {
  await expect.poll(() => menuItem(app, id)).toMatchObject({ enabled: true })
  await app.evaluate(
    ({ Menu }, { id, index }) => {
      const item = Menu.getApplicationMenu()!.getMenuItemById(id)!
      ;(index === undefined ? item : item.submenu!.items[index]).click()
    },
    { id, index }
  )
}

interface ItemFacts {
  label: string
  enabled: boolean
  checked: boolean
  submenu?: { label: string; checked: boolean }[]
}

const menuItem = (app: ElectronApplication, id: string): Promise<ItemFacts | null> =>
  app.evaluate(({ Menu }, id) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(id)
    return item
      ? {
          label: item.label,
          enabled: item.enabled,
          checked: item.checked,
          submenu: item.submenu?.items.map((i) => ({ label: i.label, checked: i.checked }))
        }
      : null
  }, id)

const groups = (app: ElectronApplication): Promise<string[]> =>
  app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((item) => item.label) ?? [])

test.describe('Application menu', () => {
  test('Given the welcome screen, the menu bar is visible, book commands wait for a book, and labels follow the interface language', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { app, page } = launched
    await expect
      .poll(() => groups(app))
      .toEqual(
        process.platform === 'darwin'
          ? expect.arrayContaining(['File', 'Help'])
          : [
              '&File',
              '&Edit',
              '&View',
              '&Insert',
              'F&ormat',
              '&Book',
              '&Navigate',
              '&Tools',
              '&Window',
              '&Help'
            ]
      )
    // The page's title bar shows the groups instead, so the window has no menu bar of its own.
    if (process.platform !== 'darwin') {
      await expect
        .poll(() =>
          app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMenuBarVisible())
        )
        .toBe(false)
    }
    await expect.poll(() => menuItem(app, 'file.open')).toMatchObject({ enabled: true })
    for (const id of [
      'file.save',
      'file.close',
      'file.exportPdf',
      'navigate.next',
      'format.bold'
    ]) {
      expect(await menuItem(app, id), id).toMatchObject({ enabled: false })
    }

    await page.getByRole('radiogroup', { name: 'Interface language' }).getByText('اردو').click()
    await expect.poll(async () => (await groups(app)).includes('فائل')).toBe(true)
    expect(await menuItem(app, 'file.open')).toMatchObject({ label: 'کتاب کھولیں…' })
    await page.getByRole('radiogroup', { name: 'انٹرفیس کی زبان' }).getByText('English').click()

    await createBook(launched, work)
    await expect.poll(() => menuItem(app, 'file.save')).toMatchObject({ enabled: true })
    expect(await menuItem(app, 'view.binder')).toMatchObject({ checked: true })
  })

  test('Given an open book, File › Save writes the text and File › Close Book returns to the library', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    const { app, page } = launched
    await editor(page).click()
    await page.keyboard.type('یہ متن محفوظ ہوا۔')
    await clickMenu(app, 'file.save')
    await savedChapter(folder, 1, 'یہ متن محفوظ ہوا۔')
    await clickMenu(app, 'file.close')
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    await expect.poll(() => menuItem(app, 'file.save')).toMatchObject({ enabled: false })
  })

  test('Given an English book, Format › Typography › English Font changes the book font, and the toolbar has no font select', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    const { app, page } = launched
    await expect(
      page.getByRole('toolbar', { name: 'Formatting' }).getByRole('combobox')
    ).toHaveCount(1)
    await expect(page.getByLabel('Font for English text')).toHaveCount(0)
    await expect
      .poll(async () => (await menuItem(app, 'format.font'))?.submenu)
      .toEqual([
        { label: 'Lora', checked: true },
        { label: 'Noto Nastaliq Urdu', checked: false }
      ])

    await clickMenu(app, 'format.font', 1)
    await expect
      .poll(async () => JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).font)
      .toBe('Noto Nastaliq Urdu')
    await expect(page.locator('.app')).toHaveAttribute('style', /--font-en: 'Noto Nastaliq Urdu'/)
    await expect
      .poll(async () => (await menuItem(app, 'format.font'))?.submenu?.[1].checked)
      .toBe(true)
  })

  test('Given mixed text, Insert › Scene Break saves a break between the paragraphs', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work, { lang: 'Urdu' })
    const { app, page } = launched
    await editor(page).click()
    await page.keyboard.type('پہلا منظر')
    await clickMenu(app, 'insert.sceneBreak')
    // The menu click reaches the renderer over IPC: typing before the break lands would race it.
    await expect(editor(page).locator('hr')).toHaveCount(1)
    await page.keyboard.type('Second scene')
    const text = await savedChapter(folder, 1, 'Second scene')
    expect(text).toMatch(/پہلا منظر\n\n---\n\n<!-- rw lang=en dir=ltr -->\nSecond scene\n$/)
  })

  test('Given two chapters, the Navigate menu and its keys move between them', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    await createBook(launched, work)
    const { app, page } = launched
    await page.getByRole('button', { name: 'New chapter' }).click()
    const binder = page.getByRole('complementary', { name: 'Book Navigator' })
    await expect(binder.getByRole('treeitem', { name: 'Chapter 2' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect.poll(() => menuItem(app, 'navigate.next')).toMatchObject({ enabled: false })
    await clickMenu(app, 'navigate.previous')
    await expect(binder.getByRole('treeitem', { name: 'Chapter 1' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await editor(page).click()
    await page.keyboard.press('ControlOrMeta+PageDown')
    await expect(binder.getByRole('treeitem', { name: 'Chapter 2' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await clickMenu(app, 'navigate.goto', 0)
    await expect(binder.getByRole('treeitem', { name: 'Chapter 1' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })
})

test.describe('Command palette', () => {
  test('Given an open book, the writer finds and runs a command by keyboard, and Escape returns to the text', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    await createBook(launched, work)
    const { page } = launched
    await editor(page).click()
    await page.keyboard.press('ControlOrMeta+Shift+P')
    const palette = page.getByRole('dialog', { name: 'Commands' })
    await expect(palette).toBeVisible()
    await expect(palette.getByRole('combobox')).toBeFocused()
    await page.keyboard.type('focus')
    await expect(palette.getByRole('option')).toHaveCount(1)
    await expect(palette.getByRole('option', { selected: true })).toContainText('Focus Mode')
    await page.keyboard.press('Enter')
    await expect(palette).toBeHidden()
    await expect(page.getByRole('banner').getByRole('button', { name: /^Focus mode/ })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(
      page.getByRole('banner').getByRole('button', { name: /^Focus mode/ })
    ).toBeVisible()

    // Disabled commands are listed but do not run; Escape gives focus back to the text.
    await editor(page).click()
    await page.keyboard.press('ControlOrMeta+Shift+P')
    await page.keyboard.type('next chapter')
    await expect(palette.getByRole('option', { name: /Next Chapter/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
    await page.keyboard.press('Enter')
    await expect(palette).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()
    await expect(editor(page)).toBeFocused()
  })

  test('Given the Urdu interface, the palette lists Urdu labels and still finds English words', async ({
    launch
  }) => {
    const { page } = await launch()
    await page.getByRole('radiogroup', { name: 'Interface language' }).getByText('اردو').click()
    await page.keyboard.press('ControlOrMeta+Shift+P')
    const palette = page.getByRole('dialog', { name: 'کمانڈز' })
    await page.keyboard.type('settings')
    const mod = process.platform === 'darwin' ? '⌘' : 'Ctrl+'
    await expect(palette.getByRole('option')).toHaveText([`ترتیبات…${mod},`])
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'ترتیبات' })).toBeVisible()
  })

  test('the keyboard shortcuts reference lists commands with their keys @a11y', async ({
    launch
  }) => {
    const { page } = await launch()
    // A key pressed before the page is up is lost.
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+/')
    const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
    await expect(list.getByRole('option', { name: /Command Palette/ })).toContainText(
      process.platform === 'darwin' ? '⌘⇧P' : 'Ctrl+Shift+P'
    )
    await expect(list.getByRole('option', { name: /Move the chapter/ })).toBeVisible()
    await page.keyboard.type('bold')
    await expect(list.getByRole('option')).toHaveCount(1)
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .setLegacyMode()
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
  })
})

// Context menus are native on macOS: recorded in main and clicked there. Elsewhere the page draws
// them, and the test uses them as the writer would.
const mac = process.platform === 'darwin'

async function recordPopups(app: ElectronApplication): Promise<void> {
  if (!mac) return
  await app.evaluate(({ Menu }) => {
    Menu.prototype.popup = function (this: Electron.Menu) {
      ;(globalThis as { popup?: Electron.Menu }).popup = this
    }
  })
}

// The labels of the open context menu and whether each is enabled.
const popupItems = ({ app, page }: Launched): Promise<[string, boolean][]> =>
  mac
    ? app.evaluate(() =>
        ((globalThis as { popup?: Electron.Menu }).popup?.items ?? [])
          .filter((item) => item.type !== 'separator')
          .map((item) => [item.label, item.enabled] as [string, boolean])
      )
    : page
        .locator('.menu')
        .first()
        .locator(':scope > * > [data-index]')
        .evaluateAll((items) =>
          items.map((item) => [
            item.querySelector('.menu-label')!.textContent!,
            !item.hasAttribute('aria-disabled')
          ])
        )

async function clickPopup({ app, page }: Launched, ...path: string[]): Promise<void> {
  if (!mac) {
    for (const label of path) {
      await page
        .locator('.menu-item')
        .filter({ has: page.locator('.menu-label').getByText(label, { exact: true }) })
        .click()
    }
    await expect(page.getByRole('menu')).toHaveCount(0)
    return
  }
  await app.evaluate((_, path) => {
    let items = (globalThis as { popup?: Electron.Menu }).popup!.items
    for (const label of path.slice(0, -1))
      items = items.find((i) => i.label === label)!.submenu!.items
    items.find((i) => i.label === path[path.length - 1])!.click()
    delete (globalThis as { popup?: Electron.Menu }).popup
  }, path)
}

test.describe('Context menus', () => {
  test('Given Urdu text, the editor context menu makes it bold and turns its direction', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work, { lang: 'Urdu' })
    const { app, page } = launched
    await recordPopups(app)
    await editor(page).click()
    await page.keyboard.type('اردو متن')
    await page.keyboard.press('ControlOrMeta+A')
    await editor(page).click({ button: 'right' })
    await expect
      .poll(() => popupItems(launched))
      .toEqual(
        expect.arrayContaining([
          ['Copy', true],
          ['Bold', true],
          ['Paragraph Direction', true]
        ])
      )
    await clickPopup(launched, 'Bold')
    await savedChapter(folder, 1, '**اردو متن**')

    await editor(page).click({ button: 'right' })
    await expect.poll(() => popupItems(launched)).not.toEqual([])
    await clickPopup(launched, 'Paragraph Direction', 'Left to Right')
    await expect(editor(page).locator('p').first()).toHaveAttribute('dir', 'ltr')
    await savedChapter(folder, 1, 'dir=ltr -->\n**اردو متن**')
  })

  test('Given three chapters, a chapter context menu acts on the chapter clicked, not the open one', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    const { app, page } = launched
    await recordPopups(app)
    const binder = page.getByRole('complementary', { name: 'Book Navigator' })
    for (const n of [2, 3]) {
      await page.getByRole('button', { name: 'New chapter' }).click()
      await expect(binder.getByRole('treeitem', { name: `Chapter ${n}` })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    }
    const chapters = async (): Promise<number[]> =>
      JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).chapters

    await binder.getByRole('treeitem', { name: 'Chapter 1' }).click({ button: 'right' })
    await expect
      .poll(() => popupItems(launched))
      .toEqual([
        ['Open Chapter', true],
        ['Edit Synopsis', true],
        ['New Scene', true],
        ['Rename Chapter', true],
        ['Move Chapter Earlier', false],
        ['Move Chapter Later', true],
        ['New Chapter', true]
      ])
    await clickPopup(launched, 'Move Chapter Later')
    await expect.poll(chapters).toEqual([2, 1, 3])
    // The open chapter stays the third one.
    await expect(binder.getByRole('treeitem', { name: 'Chapter 3' })).toHaveAttribute(
      'aria-selected',
      'true'
    )

    await binder.getByRole('treeitem', { name: 'Chapter 2' }).click({ button: 'right' })
    await expect.poll(() => popupItems(launched)).not.toEqual([])
    await clickPopup(launched, 'Rename Chapter')
    const title = binder.getByRole('textbox', { name: 'Chapter 2 title' })
    await expect(title).toBeFocused()
    await title.fill('دوسرا باب')
    await page.keyboard.press('Enter')
    await expect(binder.getByRole('treeitem', { name: /دوسرا باب/ })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect
      .poll(() => readFile(join(folder, 'chapters', '0001.md'), 'utf8'))
      .toContain('title: "دوسرا باب"')
  })

  test('Given three scenes, Move Scene Earlier is off at the first and Later at the last, by menu and keys', async ({
    launch,
    work
  }) => {
    const body = ['aaa', 'bbb', 'ccc']
      .map((id) => `<!-- rw scene id=${id} title="${id.toUpperCase()}" -->\n\nText ${id}.`)
      .join('\n\n')
    await createTestBook(work, {
      lang: 'en',
      chapters: [{ title: 'One', body, lang: 'en', dir: 'ltr' }]
    })
    const launched = await launch(`--book=${work}`)
    const { app, page } = launched
    await recordPopups(app)
    const rows = page
      .getByRole('complementary', { name: 'Book Navigator' })
      .getByRole('tree', { name: 'Manuscript' })
      .getByRole('treeitem')
    const moves = async (name: string): Promise<[string, boolean][]> => {
      await rows.filter({ hasText: name }).click({ button: 'right' })
      await expect.poll(() => popupItems(launched)).not.toEqual([])
      const items = (await popupItems(launched)).filter(([label]) => label.startsWith('Move'))
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
      return items
    }
    expect(await moves('AAA')).toEqual([
      ['Move Scene Earlier', false],
      ['Move Scene Later', true]
    ])
    expect(await moves('BBB')).toEqual([
      ['Move Scene Earlier', true],
      ['Move Scene Later', true]
    ])
    expect(await moves('CCC')).toEqual([
      ['Move Scene Earlier', true],
      ['Move Scene Later', false]
    ])
    // Alt+↑ at the first scene and Alt+↓ at the last change nothing.
    const file = join(work, 'chapters', '0001.md')
    const before = await readFile(file, 'utf8')
    await rows.filter({ hasText: 'AAA' }).focus()
    await page.keyboard.press('Alt+ArrowUp')
    await rows.filter({ hasText: 'CCC' }).focus()
    await page.keyboard.press('Alt+ArrowDown')
    await expect(rows).toHaveText(['One', 'AAA', 'BBB', 'CCC'])
    await rows.filter({ hasText: 'AAA' }).click({ button: 'right' })
    await expect.poll(() => popupItems(launched)).not.toEqual([])
    await clickPopup(launched, 'Move Scene Later')
    await expect(rows).toHaveText(['One', 'BBB', 'AAA', 'CCC'])
    await expect.poll(() => readFile(file, 'utf8')).not.toBe(before)
    expect(await readFile(file, 'utf8')).toMatch(/id=bbb[\s\S]*id=aaa[\s\S]*id=ccc/)
  })

  test('Given selected text, Copy and Paste from the context menu act on the text', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const folder = await createBook(launched, work)
    const { app, page } = launched
    await recordPopups(app)
    await editor(page).click()
    await page.keyboard.type('Ink')
    await page.keyboard.press('ControlOrMeta+A')
    await editor(page).click({ button: 'right' })
    await expect.poll(() => popupItems(launched)).toContainEqual(['Copy', true])
    await clickPopup(launched, 'Copy')
    await page.keyboard.press(keys.lineEnd)
    await editor(page).click({ button: 'right' })
    await expect.poll(() => popupItems(launched)).toContainEqual(['Paste', true])
    await clickPopup(launched, 'Paste')
    // The copy was the whole paragraph, so it comes back as one.
    await savedChapter(folder, 1, 'Ink\n\nInk\n')
  })
})
