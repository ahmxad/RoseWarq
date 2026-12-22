import type { ElectronApplication, Locator, Page } from '@playwright/test'
import { createBook, editor, expect, settled, test } from './fixtures'
import { createTestBook } from '../tests/support/factories'

// The title bar the page draws, with the system's window buttons over its far corner. Playwright
// cannot press those buttons or drag the window (both happen outside the page), so these tests
// drive the window from main and check the page's side: hit regions, layout and menus.
// Chromium's Window Controls Overlay API, not yet in TypeScript's DOM types.
declare global {
  interface Navigator {
    windowControlsOverlay: { visible: boolean; getTitlebarAreaRect: () => DOMRect }
  }
}

test.skip(process.platform === 'darwin', 'macOS keeps its menus in the system menu bar')

// The labels of the open menus' items, top level first, without their keys.
const labels = (menu: Locator): Promise<string[]> =>
  menu.locator(':scope > * > [data-index] .menu-label').allTextContents()

// Every open menu lies inside the window.
const insideWindow = (page: Page): Promise<boolean> =>
  page.evaluate(() =>
    [...document.querySelectorAll('.menu')].every((menu) => {
      const box = menu.getBoundingClientRect()
      return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
    })
  )

const resize = (app: ElectronApplication, width: number, height: number): Promise<void> =>
  app.evaluate(
    ({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setSize(width, height),
    [width, height]
  )

// Every control of the title bar lies inside the part the window buttons leave free, and the bar
// never scrolls.
async function clearOfWindowButtons(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const overlay = navigator.windowControlsOverlay
        const free = overlay.visible ? overlay.getTitlebarAreaRect() : null
        const area = document.querySelector('.titlebar-area')!
        const shown = [...document.querySelectorAll('.titlebar :is(button, img)')]
          .map((el) => el.getBoundingClientRect())
          .filter((rect) => rect.width > 0)
        return (
          area.scrollWidth <= area.clientWidth &&
          shown.every((rect) => !free || (rect.left >= free.left && rect.right <= free.right))
        )
      })
    )
    .toBe(true)
}

test.describe('Title bar', () => {
  test('its menus open under their buttons, from a click or Alt and a letter, and run commands', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    await createBook(launched, work)
    const bar = page.getByRole('menubar', { name: 'Menu bar' })
    // The one menu button for narrow windows is hidden.
    await expect(bar.getByRole('menuitem')).toHaveText([
      'File',
      'Edit',
      'View',
      'Insert',
      'Format',
      'Book',
      'Navigate',
      'Tools',
      'Window',
      'Help'
    ])

    // A click opens the group below the bar, lined up with its button; the text keeps the focus.
    await editor(page).click()
    const file = bar.getByRole('menuitem', { name: 'File' })
    await file.click()
    const menu = page.getByRole('menu', { name: 'File' })
    await expect(file).toHaveAttribute('aria-expanded', 'true')
    expect(await labels(menu)).toEqual(expect.arrayContaining(['New Book', 'Open Book…', 'Export']))
    await expect(menu.getByRole('menuitem', { name: 'Open Book…' })).toContainText('Ctrl+O')
    const button = (await file.boundingBox())!
    // Under the menu bar itself, over the workspace toolbar.
    const menuBar = (await page.locator('.titlebar').boundingBox())!
    const box = (await (await settled(menu)).boundingBox())!
    expect(box.x).toBeCloseTo(button.x, 0)
    expect(box.y).toBeCloseTo(menuBar.y + menuBar.height, 0)
    // The same button closes it, and the focus is still in the text.
    await file.click()
    await expect(menu).toBeHidden()
    await expect(file).toHaveAttribute('aria-expanded', 'false')
    await expect(editor(page)).toBeFocused()

    // Alt+T by physical key, as an Urdu keyboard layout would send it; Enter runs the first item.
    await page.keyboard.press('Alt+KeyT')
    const tools = page.getByRole('menu', { name: 'Tools' })
    expect(await labels(tools)).toEqual(['Command Palette…', 'Keyboard Shortcuts', 'Settings…'])
    await expect(tools.getByRole('menuitem').first()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(tools).toBeHidden()
    await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible()
    await page.keyboard.press('Escape')

    // A click runs a command too, and checked items show it.
    await bar.getByRole('menuitem', { name: 'View' }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Typewriter Mode' }).click()
    await expect(page.locator('.app')).toHaveClass(/typewriter/)
    await bar.getByRole('menuitem', { name: 'View' }).click()
    await expect(page.getByRole('menuitemcheckbox', { name: 'Typewriter Mode' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect(page.getByRole('menuitemcheckbox', { name: 'Book Navigator' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await page.keyboard.press('Escape')

    // ← and → walk the bar; ↓ opens a group.
    await file.focus()
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('menuitem', { name: 'Edit' })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(bar.getByRole('menuitem', { name: 'Help' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(
      page.getByRole('menu', { name: 'Help' }).getByRole('menuitem').first()
    ).toBeFocused()
    // Escape gives the focus back to the button the menu came from.
    await page.keyboard.press('Escape')
    await expect(bar.getByRole('menuitem', { name: 'Help' })).toBeFocused()
  })

  test('its menus follow the keyboard: arrows, submenus, letters, neighbours, disabled items', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    await createBook(launched, work)
    await editor(page).click()
    await page.keyboard.press('Alt+KeyV')
    const view = page.getByRole('menu', { name: 'View' })
    const focused = (name: string): Promise<void> =>
      expect(page.locator('.menu-item:focus .menu-label')).toHaveText(name)
    await focused('Editor')
    // ↑ from the first item wraps to the last; Home and End.
    await page.keyboard.press('ArrowUp')
    await focused('Theme')
    await page.keyboard.press('Home')
    await focused('Editor')
    await page.keyboard.press('End')
    await focused('Theme')
    // → opens the submenu beside its item, ← closes it again.
    await page.keyboard.press('ArrowRight')
    const theme = page.getByRole('menu', { name: 'Theme' })
    await expect(theme.getByRole('menuitemradio', { name: 'Paper' })).toBeFocused()
    await expect(theme.getByRole('menuitemradio', { name: 'Paper' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    const [outer, inner] = [(await view.boundingBox())!, (await theme.boundingBox())!]
    expect(inner.x).toBeGreaterThanOrEqual(outer.x + outer.width - 1)
    await page.keyboard.press('ArrowLeft')
    await expect(theme).toBeHidden()
    await focused('Theme')
    // A letter goes to the next item starting with it.
    await page.keyboard.press('z')
    await focused('Zoom In')
    await page.keyboard.press('z')
    await focused('Zoom Out')
    // A disabled item can be reached but not run: the zoom is already at its actual size.
    await page.keyboard.press('ArrowDown')
    await focused('Actual Size')
    await expect(page.locator('.menu-item:focus')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Enter')
    await expect(view).toBeVisible()
    // → on an item without a submenu goes on to the next group, ← back.
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menu', { name: 'Insert' })).toBeVisible()
    await expect(view).toBeHidden()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible()
    // Escape closes it, and the text has the focus again.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(editor(page)).toBeFocused()
  })

  test('its menus follow the mouse: hover moves along the bar and opens submenus, a click outside closes', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    await createBook(launched, work)
    // Wide enough for the title, which a narrow bar hides: CI's Windows screen is 1024 px.
    await resize(launched.app, 1280, 720)
    await expect(page.locator('.titlebar-title')).toBeVisible()
    const bar = page.getByRole('menubar', { name: 'Menu bar' })
    const region = (): Promise<string> =>
      page.evaluate(() =>
        getComputedStyle(document.querySelector('.titlebar')!).getPropertyValue('app-region')
      )
    await bar.getByRole('menuitem', { name: 'File' }).click()
    // While a menu is open the bar takes clicks instead of moving the window.
    expect(await region()).toBe('no-drag')
    await bar.getByRole('menuitem', { name: 'Edit' }).hover()
    await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible()
    await expect(page.getByRole('menu', { name: 'File' })).toBeHidden()
    await bar.getByRole('menuitem', { name: 'File' }).hover()
    const exportItem = page.getByRole('menuitem', { name: 'Export', exact: true })
    await exportItem.hover()
    await expect(page.getByRole('menu', { name: 'Export' })).toBeVisible()
    await expect(exportItem).toHaveAttribute('aria-expanded', 'true')
    // A disabled item does nothing when clicked: the zoom is already at its actual size.
    await bar.getByRole('menuitem', { name: 'View' }).hover()
    const actual = page.getByRole('menuitem', { name: 'Actual Size' })
    await expect(actual).toHaveAttribute('aria-disabled', 'true')
    // Playwright waits for enabled elements; a writer's click does not.
    await actual.click({ force: true })
    await expect(page.getByRole('menu', { name: 'View' })).toBeVisible()
    // The title closes the menu, and the bar moves the window again.
    await page.locator('.titlebar-title').click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    expect(await region()).toBe('drag')
    // A click in the text closes it too, and does not run anything.
    await bar.getByRole('menuitem', { name: 'View' }).click()
    await editor(page).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('complementary', { name: 'Book Navigator' })).toBeVisible()
  })

  test('its menus stay inside the window and open toward the end of the line, also narrow and in Urdu', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { app, page } = launched
    await createBook(launched, work)
    await resize(app, 1280, 720)
    const bar = page.getByRole('menubar')
    // The last group's menu and a context menu in the far corner are moved inside.
    await bar.getByRole('menuitem', { name: 'Help' }).click()
    expect(await insideWindow(page)).toBe(true)
    await page.keyboard.press('Escape')
    const paper = (await page.locator('.paper').boundingBox())!
    const corner = Math.min(
      paper.y + paper.height,
      (await page.locator('.canvas').boundingBox())!.y +
        (await page.locator('.canvas').boundingBox())!.height
    )
    await page.mouse.click(paper.x + paper.width - 5, corner - 5, { button: 'right' })
    await expect(page.getByRole('menu')).toBeVisible()
    expect(await insideWindow(page)).toBe(true)
    await page.keyboard.press('Escape')

    // Urdu: the menu lines up with its button's right edge, submenus open to the left, and the
    // keys sit on the left.
    await page.getByRole('button', { name: /^Settings/ }).click()
    await page.getByRole('dialog', { name: 'Settings' }).getByText('اردو', { exact: true }).click()
    await page.keyboard.press('Escape')
    const format = bar.getByRole('menuitem', { name: 'فارمیٹ' })
    await format.click()
    const menu = page.getByRole('menu', { name: 'فارمیٹ' })
    const [button, box] = [
      (await format.boundingBox())!,
      (await (await settled(menu)).boundingBox())!
    ]
    const menuBar = (await page.locator('.titlebar').boundingBox())!
    expect(box.x + box.width).toBeCloseTo(button.x + button.width, 0)
    expect(box.y).toBeCloseTo(menuBar.y + menuBar.height, 0)
    const bold = menu.getByRole('menuitemcheckbox', { name: 'جلی' })
    const keys = (await bold.locator('.menu-keys').boundingBox())!
    const label = (await bold.locator('.menu-label').boundingBox())!
    expect(keys.x + keys.width).toBeLessThan(label.x)
    await menu.getByRole('menuitem', { name: 'پیراگراف کی سمت' }).hover()
    const direction = page.getByRole('menu', { name: 'پیراگراف کی سمت' })
    await expect(direction).toBeVisible()
    expect(
      (await direction.boundingBox())!.x + (await direction.boundingBox())!.width
    ).toBeLessThanOrEqual(box.x + 1)
    // ← opens a submenu in Urdu, → closes it.
    await menu.getByRole('menuitem', { name: 'ٹائپوگرافی' }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('menu', { name: 'ٹائپوگرافی' })).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menu', { name: 'ٹائپوگرافی' })).toBeHidden()
    await page.keyboard.press('Escape')

    // Narrow: the one menu button's groups and their submenus fit.
    await resize(app, 760, 600)
    await page.getByRole('menuitem', { name: 'ایپ کا مینو' }).click()
    await page.getByRole('menuitem', { name: 'دیکھیں' }).hover()
    await page.getByRole('menuitem', { name: 'تھیم' }).hover()
    await expect(page.getByRole('menu', { name: 'تھیم' })).toBeVisible()
    expect(await insideWindow(page)).toBe(true)
    // The window changing size closes the menus.
    await resize(app, 800, 600)
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('its empty parts move the window and everything that can be clicked does not', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    await createBook(launched, work, { title: 'My Novel' })
    // The book's title in the bar, the chapter in the workspace toolbar under it.
    await expect(page.locator('.titlebar-title')).toHaveText('My Novel')
    await expect(page.getByRole('toolbar', { name: 'Workspace' })).toContainText('Chapter 1')
    const regions = await page.evaluate(() => {
      const region = (el: Element): string =>
        getComputedStyle(el).getPropertyValue('-webkit-app-region') ||
        getComputedStyle(el).getPropertyValue('app-region')
      return {
        bar: region(document.querySelector('.titlebar')!),
        title: region(document.querySelector('.titlebar-title')!),
        controls: [...document.querySelectorAll('.titlebar button, .titlebar [role=menubar]')].map(
          region
        )
      }
    })
    expect(regions.bar).toBe('drag')
    expect(regions.title).toBe('drag')
    expect(regions.controls.length).toBeGreaterThan(10)
    expect(new Set(regions.controls)).toEqual(new Set(['no-drag']))
  })

  test('the window buttons never cover it: restored, maximized, full screen, narrow and in Urdu', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { app, page } = launched
    await createBook(launched, work)
    const win = (action: 'maximize' | 'unmaximize' | 'full' | 'window'): Promise<void> =>
      app.evaluate(({ BrowserWindow }, action) => {
        const window = BrowserWindow.getAllWindows()[0]
        if (action === 'full') window.setFullScreen(true)
        else if (action === 'window') window.setFullScreen(false)
        else window[action]()
      }, action)

    const isFull = (): Promise<boolean> =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())

    await clearOfWindowButtons(page)
    await win('maximize')
    await clearOfWindowButtons(page)
    await win('unmaximize')
    await win('full')
    // Not the overlay's own `visible`: it stays true in full screen on Windows.
    await expect.poll(isFull).toBe(true)
    await clearOfWindowButtons(page)
    await win('window')
    await expect.poll(isFull).toBe(false)
    await expect.poll(() => page.evaluate(() => navigator.windowControlsOverlay.visible)).toBe(true)

    // Narrow: one menu button holds every group.
    await resize(app, 760, 600)
    const all = page.getByRole('menuitem', { name: 'Application menu' })
    await expect(all).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'File' })).toBeHidden()
    await clearOfWindowButtons(page)
    await all.click()
    expect(await labels(page.getByRole('menu', { name: 'Application menu' }))).toEqual(
      expect.arrayContaining(['File', 'Help'])
    )
    await page.keyboard.press('Escape')

    // Urdu runs right to left, but the window buttons stay where the system puts them.
    await page.getByRole('button', { name: /^Settings/ }).click()
    await page.getByRole('dialog', { name: 'Settings' }).getByText('اردو', { exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menuitem', { name: 'ایپ کا مینو' })).toBeVisible()
    await clearOfWindowButtons(page)
    await resize(app, 1280, 720)
    await expect(page.getByRole('menuitem', { name: 'فائل' })).toBeVisible()
    await clearOfWindowButtons(page)
  })
})

test.describe('Workspace toolbar', () => {
  test('Given an open book, its toolbar under the menus runs each action and fits every width in English and Urdu', async ({
    launch,
    work
  }) => {
    await createTestBook(work, {
      lang: 'en',
      title: 'Toolbar',
      chapters: [
        {
          title:
            'A chapter title long enough to be cut short in a narrow window, as it goes on and on past every button in the row',
          lang: 'en',
          dir: 'ltr',
          body: 'Text'
        }
      ]
    })
    const { app, page } = await launch(`--book=${work}`)
    const bar = page.getByRole('toolbar', { name: 'Workspace' })
    const pressed = (name: RegExp): ReturnType<Page['locator']> => bar.getByRole('button', { name })
    await expect(bar).toContainText('A chapter title long enough')

    await pressed(/^Hide Book Navigator/).click()
    await expect(page.getByRole('complementary', { name: 'Book Navigator' })).toBeHidden()
    await pressed(/^Show Book Navigator/).click()
    await expect(page.getByRole('complementary', { name: 'Book Navigator' })).toBeVisible()
    await pressed(/^Show corkboard/).click()
    await expect(bar).toContainText('Corkboard')
    await pressed(/^Back to the manuscript/).click()
    await pressed(/^Show inspector/).click()
    await expect(pressed(/^Hide inspector/)).toHaveAttribute('aria-pressed', 'true')
    await pressed(/^Hide inspector/).click()
    await pressed(/^Settings/).click()
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
    await page.keyboard.press('Escape')
    await pressed(/^Export/).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await pressed(/^Focus mode/).click()
    await expect(bar).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(bar).toBeVisible()

    for (const lang of ['English', 'اردو']) {
      if (lang === 'اردو') {
        await page.keyboard.press('ControlOrMeta+Comma')
        await page.getByRole('dialog').getByText('اردو', { exact: true }).first().click()
        await page.keyboard.press('Escape')
      }
      for (const width of [1920, 1366, 1024, 900, 760, 720]) {
        await app.evaluate(
          ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 700),
          width
        )
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
        const at = `${lang}, ${width}px`
        // Every button inside the window, none over another; the place is cut, never pushing them out.
        const boxes = await page
          .locator('.workspace-bar button, .editor-toolbar :is(button, [role=combobox])')
          .evaluateAll((els) =>
            els.map((el) => {
              const r = el.getBoundingClientRect()
              return {
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
                row: el.closest('[role=toolbar]')!.className
              }
            })
          )
        expect(boxes.length, at).toBeGreaterThan(10)
        for (const [i, box] of boxes.entries()) {
          expect(box.left >= 0 && box.right <= width, `${at}, button ${i}`).toBe(true)
          for (const other of boxes.slice(i + 1)) {
            const apart =
              box.right <= other.left ||
              other.right <= box.left ||
              box.bottom <= other.top ||
              other.bottom <= box.top
            expect(apart, `${at}, buttons overlap`).toBe(true)
          }
        }
        const place = page.locator('.workspace-place')
        const cut = await place.evaluate((el) => el.scrollWidth > el.clientWidth)
        if (width === 720 || width === 1920) expect(cut, at).toBe(width === 720)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          at
        ).toBe(0)
      }
    }
  })
})
