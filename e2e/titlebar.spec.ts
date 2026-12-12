import type { ElectronApplication, Page } from '@playwright/test'
import { createBook, expect, test } from './fixtures'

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

// Records each popup in main instead of showing it; the last one stays reachable to click.
async function recordPopups(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ Menu }) => {
    const shown: { labels: string[]; x?: number; y?: number }[] = []
    Object.assign(globalThis, { shown })
    Menu.prototype.popup = function (this: Electron.Menu, options = {}) {
      shown.push({ labels: this.items.map((item) => item.label), x: options.x, y: options.y })
      Object.assign(globalThis, { lastMenu: this })
    }
  })
}

const popups = (
  app: ElectronApplication
): Promise<{ labels: string[]; x?: number; y?: number }[]> =>
  app.evaluate(() => (globalThis as unknown as { shown: [] }).shown)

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
  test('its menus pop up the menu bar groups under their buttons, from a click or Alt and a letter, and run commands', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { app, page } = launched
    await createBook(launched, work)
    await recordPopups(app)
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

    const file = bar.getByRole('menuitem', { name: 'File' })
    await file.click()
    const box = (await file.boundingBox())!
    const [first] = await popups(app)
    expect(first.labels).toEqual(expect.arrayContaining(['New Book', 'Open Book…', 'Export']))
    expect(first.x).toBe(Math.round(box.x))
    expect(first.y).toBe(Math.round(box.y + box.height))

    // Alt+T by physical key, as an Urdu keyboard layout would send it.
    await page.keyboard.press('Alt+KeyT')
    const tools = (await popups(app))[1]
    expect(tools.labels).toEqual(['Command Palette…', 'Keyboard Shortcuts', 'Settings…'])
    await app.evaluate(() => {
      const menu = (globalThis as unknown as { lastMenu: Electron.Menu }).lastMenu
      menu.items[0].click()
    })
    await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible()
    await page.keyboard.press('Escape')

    // ← and → walk the bar.
    await file.focus()
    await page.keyboard.press('ArrowRight')
    await expect(bar.getByRole('menuitem', { name: 'Edit' })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(bar.getByRole('menuitem', { name: 'Help' })).toBeFocused()
  })

  test('its empty parts move the window and everything that can be clicked does not', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    await createBook(launched, work, { title: 'My Novel' })
    const banner = page.getByRole('banner')
    await expect(banner).toContainText('My Novel — Chapter 1')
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

    await clearOfWindowButtons(page)
    await win('maximize')
    await clearOfWindowButtons(page)
    await win('unmaximize')
    await win('full')
    await expect
      .poll(() => page.evaluate(() => navigator.windowControlsOverlay.visible))
      .toBe(false)
    await clearOfWindowButtons(page)
    await win('window')
    await expect.poll(() => page.evaluate(() => navigator.windowControlsOverlay.visible)).toBe(true)

    // Narrow: one menu button holds every group.
    await resize(app, 760, 600)
    const all = page.getByRole('menuitem', { name: 'Application menu' })
    await expect(all).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'File' })).toBeHidden()
    await clearOfWindowButtons(page)
    await recordPopups(app)
    await all.click()
    expect((await popups(app))[0].labels).toEqual(expect.arrayContaining(['&File', '&Help']))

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
