import { spawn } from 'child_process'
import electron from 'electron'
import type { Locator, Page } from '@playwright/test'
import { existsSync } from 'fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'fs/promises'
import { join, sep } from 'path'
import { createTestBook } from '../tests/support/factories'
import {
  answerFolder,
  answerTrash,
  clickPopup,
  createBook,
  editor,
  expect,
  type Launched,
  mac,
  popupItems,
  recordPopups,
  test
} from './fixtures'

test.describe('First launch @smoke', () => {
  test('Given a new profile, when the app starts, then the welcome screen shows with no recent books', async ({
    launch,
    errors
  }) => {
    const { page } = await launch()
    await expect(page).toHaveTitle('RoseWarq')
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    await expect(page.getByText('Books you create or open will be listed here.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Create book…' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Open book…' })).toBeEnabled()
    expect(errors).toEqual([])
  })

  test('Given no title, when the writer clicks Create book, then the form asks for one and nothing is created', async ({
    launch,
    work
  }) => {
    const { app, page } = await launch()
    await answerFolder(app, work)
    await page.getByRole('button', { name: 'Create book…' }).click()
    await expect(page.getByLabel('Title')).toBeFocused()
    expect(
      await page
        .getByLabel('Title')
        .evaluate((input: HTMLInputElement) => input.validity.valueMissing)
    ).toBe(true)
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    expect(await readdir(work)).toEqual([])
  })
})

test('Given the app is open, when it is started again, then the second copy quits and the first stays', async ({
  launch,
  profile
}) => {
  const { app } = await launch()
  const signalled = app.evaluate(
    ({ app }) => new Promise<boolean>((done) => app.once('second-instance', () => done(true)))
  )
  // The same command a desktop shortcut runs, with the same profile.
  const second = spawn(
    electron as unknown as string,
    [join(__dirname, '../out/main/index.js'), `--user-data-dir=${profile}`],
    { env: { ...process.env, ELECTRON_RENDERER_URL: '' }, stdio: 'ignore' }
  )
  const exitCode = await new Promise<number | null>((done) => second.on('exit', done))
  expect(exitCode).toBe(0)
  expect(await signalled).toBe(true)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})

// Books on disk and in the profile's recent list, as if opened before. Each has notes, an asset
// and a snapshot, so a move to the Trash can be checked for all of them.
async function seed(
  profile: string,
  work: string,
  books: { title: string; lang?: 'ur' | 'en' }[]
): Promise<string[]> {
  const folders: string[] = []
  for (const { title, lang = 'en' } of books) {
    const folder = join(work, title)
    await mkdir(join(folder, 'notes'), { recursive: true })
    await createTestBook(folder, { title, lang })
    await writeFile(join(folder, 'notes', 'book.md'), 'notes')
    await mkdir(join(folder, 'assets'))
    await writeFile(join(folder, 'assets', 'map.png'), 'png')
    await mkdir(join(folder, '.rosewarq', 'snapshots', '0001'), { recursive: true })
    await writeFile(join(folder, '.rosewarq', 'snapshots', '0001', 'first.md'), 'old')
    folders.push(folder)
  }
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ recent: folders }))
  return folders
}

const tree = async (folder: string): Promise<string[]> =>
  (await readdir(folder, { recursive: true })).map((path) => path.replaceAll(sep, '/')).sort()

const recentRow = (page: Page, title: string): Locator =>
  page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Actions for ${title}` }) })

// Opens a recent book's menu and returns its items; `choose` also picks one.
async function openActions(launched: Launched, title: string): Promise<[string, boolean][]> {
  await recordPopups(launched.app)
  await launched.page.getByRole('button', { name: `Actions for ${title}` }).click()
  await expect.poll(() => popupItems(launched)).not.toEqual([])
  return popupItems(launched)
}

async function choose(launched: Launched, title: string, item: string): Promise<void> {
  await openActions(launched, title)
  await clickPopup(launched, item)
}

test.describe('New book', () => {
  test('Given the New Book form, it asks only for a title; the book is Urdu in Lora until changed in Settings', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    const form = page.getByRole('form', { name: 'New book' })
    await expect(form.getByRole('textbox')).toHaveCount(1)
    await expect(form.getByRole('radio')).toHaveCount(0)
    await expect(form.getByRole('combobox')).toHaveCount(0)
    await expect(form.locator('select, summary')).toHaveCount(0)
    await expect(form).toContainText('Also the name of the book’s folder')
    // No editor tools on the welcome screen.
    await expect(page.getByRole('toolbar')).toHaveCount(0)
    // The interface language is not the book's: switching it changes the labels only.
    await page.getByRole('radiogroup', { name: 'Interface language' }).getByText('اردو').click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await page.getByRole('radiogroup').getByText('English', { exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    // The preview shows each script in the font the new book gets.
    const previewFont = (lang: string): Promise<string> =>
      form.locator(`p[lang=${lang}]`).evaluate((line) => getComputedStyle(line).fontFamily)
    const preview = { en: await previewFont('en'), ur: await previewFont('ur') }
    const folder = await createBook(launched, work, { title: 'Default', lang: 'Urdu' })
    const book = JSON.parse(await readFile(join(folder, 'book.json'), 'utf8'))
    expect(book).toMatchObject({ lang: 'ur', dir: 'rtl', font: 'Lora Variable' })
    expect(preview).toEqual({
      en: `"${book.font}", "Noto Nastaliq Urdu"`,
      ur: '"Noto Nastaliq Urdu"'
    })
    expect(await readFile(join(folder, 'chapters', '0001.md'), 'utf8')).toContain('lang: ur')
  })

  test('Given a window of any height, the welcome screen scrolls only when it must, inside the app', async ({
    launch
  }) => {
    const { page } = await launch()
    const scroller = page.locator('.welcome')
    // The page's size, not the window's: macOS keeps a window as short as its screen.
    const cdp = await page.context().newCDPSession(page)
    const size = async (width: number, height: number): Promise<void> => {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 0,
        mobile: false
      })
      await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(height)
    }
    const overflow = (): Promise<{ down: number; sideways: number; page: number }> =>
      scroller.evaluate((el) => ({
        down: el.scrollHeight - el.clientHeight,
        sideways: el.scrollWidth - el.clientWidth,
        page: document.documentElement.scrollHeight - window.innerHeight
      }))
    await size(1280, 800)
    expect(await overflow()).toEqual({ down: 0, sideways: 0, page: 0 })
    await size(720, 500)
    const short = await overflow()
    expect(short.down).toBeGreaterThan(0)
    expect([short.sideways, short.page]).toEqual([0, 0])
    // Every control can still be reached; the content ends at its quiet line.
    const create = page.getByRole('button', { name: 'Create book…' })
    await create.scrollIntoViewIfNeeded()
    await expect(create).toBeInViewport()
    await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(page.locator('.welcome hr')).toBeInViewport()
  })
})

test.describe('Recent books', () => {
  test('Given a recent book, when its row is clicked, then it opens; its menu button never opens it', async ({
    launch,
    profile,
    work
  }) => {
    await seed(profile, work, [{ title: 'Rain' }])
    const launched = await launch()
    const { page } = launched
    expect(await openActions(launched, 'Rain')).toEqual([
      ['Open', true],
      ['Show in Folder', true],
      ['Copy Path', true],
      ['Remove from Recent Books', true],
      ['Delete Book…', true]
    ])
    if (!mac) {
      const button = page.getByRole('button', { name: 'Actions for Rain' })
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toBeHidden()
      await expect(button).toBeFocused()
    }
    await expect(editor(page)).toBeHidden()
    await page.getByRole('button', { name: /^Rain/ }).click()
    await expect(editor(page)).toBeVisible()
  })

  test('Given the keyboard, the menu opens on its first item, moves with arrows and opens the book', async ({
    launch,
    profile,
    work
  }) => {
    test.skip(mac, 'macOS shows its menus natively')
    await seed(profile, work, [{ title: 'Rain' }])
    const { page } = await launch()
    await page.getByRole('button', { name: 'Actions for Rain' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Open' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Show in Folder' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expect(editor(page)).toBeVisible()
  })

  test('Given a recent book, Show in Folder and Copy Path act on its folder', async ({
    launch,
    profile,
    work
  }) => {
    const [folder] = await seed(profile, work, [{ title: 'Rain' }])
    const launched = await launch()
    const { app, page } = launched
    await app.evaluate(({ shell }) => {
      shell.showItemInFolder = (path) => void ((globalThis as { shown?: string }).shown = path)
    })
    await choose(launched, 'Rain', 'Show in Folder')
    expect(await app.evaluate(() => (globalThis as { shown?: string }).shown)).toBe(folder)
    await choose(launched, 'Rain', 'Copy Path')
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(folder)
    await expect(editor(page)).toBeHidden()
  })

  test('Given a recent book, when it is removed from recent books, then its folder is untouched, also after a restart', async ({
    launch,
    profile,
    work
  }) => {
    const [folder, other] = await seed(profile, work, [{ title: 'Rain' }, { title: 'Sun' }])
    const before = await tree(folder)
    const launched = await launch()
    const { app, page } = launched
    await choose(launched, 'Rain', 'Remove from Recent Books')
    await expect(recentRow(page, 'Rain')).toHaveCount(0)
    await expect(recentRow(page, 'Sun')).toBeVisible()
    expect(await tree(folder)).toEqual(before)
    await app.close()
    const second = await launch()
    await expect(recentRow(second.page, 'Sun')).toBeVisible()
    await expect(recentRow(second.page, 'Rain')).toHaveCount(0)
    expect(JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8')).recent).toEqual([
      other
    ])
  })
})

test.describe('Delete book', () => {
  test('Given the confirmation, Cancel, Escape and Enter keep the book and its entry', async ({
    launch,
    profile,
    work
  }) => {
    const [folder] = await seed(profile, work, [{ title: 'Rain' }])
    const before = await tree(folder)
    const launched = await launch()
    const { app, page } = launched
    await answerTrash(app, work)
    const dialog = page.getByRole('dialog', { name: 'Delete book?' })
    for (const answer of ['Cancel', 'Escape', 'Enter']) {
      await choose(launched, 'Rain', 'Delete Book…')
      await expect(dialog).toContainText('Are you sure you want to delete Rain?')
      await expect(dialog).toContainText(folder)
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
      if (answer === 'Cancel') await dialog.getByRole('button', { name: 'Cancel' }).click()
      else await page.keyboard.press(answer)
      await expect(dialog).toBeHidden()
      await expect(page.getByRole('button', { name: 'Actions for Rain' })).toBeFocused()
    }
    expect(await tree(folder)).toEqual(before)
    await expect(recentRow(page, 'Rain')).toBeVisible()
  })

  test('Given Move to Trash, then the whole folder goes to the Trash together and its entry goes', async ({
    launch,
    profile,
    work
  }) => {
    const [folder] = await seed(profile, work, [{ title: 'Rain' }, { title: 'Sun' }])
    const before = await tree(folder)
    const trash = join(work, '.trash')
    await mkdir(trash)
    const launched = await launch()
    const { app, page } = launched
    await answerTrash(app, trash)
    await choose(launched, 'Rain', 'Delete Book…')
    await page.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(page.getByRole('dialog', { name: 'Delete book?' })).toBeHidden()
    await expect(recentRow(page, 'Rain')).toHaveCount(0)
    await expect(recentRow(page, 'Sun')).toBeVisible()
    expect(existsSync(folder)).toBe(false)
    expect(await tree(join(trash, 'Rain'))).toEqual(before)
    expect(before).toEqual(
      expect.arrayContaining([
        'chapters/0001.md',
        'notes/book.md',
        'assets/map.png',
        '.rosewarq/snapshots/0001/first.md'
      ])
    )
  })

  test('Given the book was open before returning to the welcome screen, it can still go to the Trash', async ({
    launch,
    profile,
    work
  }) => {
    const [folder] = await seed(profile, work, [{ title: 'Rain' }])
    const trash = join(work, '.trash')
    await mkdir(trash)
    const launched = await launch()
    const { app, page } = launched
    await answerTrash(app, trash)
    await page.getByRole('button', { name: /^Rain/ }).click()
    await expect(editor(page)).toBeVisible()
    await page.getByRole('button', { name: 'Library' }).click()
    await choose(launched, 'Rain', 'Delete Book…')
    await page.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(recentRow(page, 'Rain')).toHaveCount(0)
    expect(existsSync(folder)).toBe(false)
    expect(existsSync(join(trash, 'Rain', 'book.json'))).toBe(true)
  })

  test('Given the Trash fails, then the dialog says why and the book and its entry stay', async ({
    launch,
    profile,
    work
  }) => {
    const [folder] = await seed(profile, work, [{ title: 'Rain' }])
    const before = await tree(folder)
    const launched = await launch()
    const { app, page } = launched
    await answerTrash(app, null)
    await choose(launched, 'Rain', 'Delete Book…')
    const dialog = page.getByRole('dialog', { name: 'Delete book?' })
    await dialog.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(dialog.getByRole('alert')).toHaveText(
      'Could not move "Rain" to the Trash: The Trash is not available. Nothing was deleted.'
    )
    await page.keyboard.press('Escape')
    await expect(recentRow(page, 'Rain')).toBeVisible()
    expect(await tree(folder)).toEqual(before)
  })

  test('Given a recent book whose folder is gone, then it cannot be deleted or opened, only removed', async ({
    launch,
    profile,
    work
  }) => {
    const [folder] = await seed(profile, work, [{ title: 'Rain' }])
    await rm(folder, { recursive: true })
    const launched = await launch()
    const { page } = launched
    await expect(recentRow(page, 'Rain')).toContainText('Cannot be read')
    expect(await openActions(launched, 'Rain')).toEqual([
      ['Open', false],
      ['Show in Folder', false],
      ['Copy Path', true],
      ['Remove from Recent Books', true],
      ['Delete Book…', false]
    ])
    await clickPopup(launched, 'Remove from Recent Books')
    await expect(page.getByText('Books you create or open will be listed here.')).toBeVisible()
  })
})

test('Given each theme, both interface languages and a narrow window, the welcome screen fits and its menu stays inside', async ({
  launch,
  profile,
  work
}) => {
  const long = 'A very long book title that goes on and on beyond the width of any row'
  const recent = await seed(profile, work, [
    { title: 'بستی کی کہانیاں', lang: 'ur' },
    { title: long }
  ])
  for (const theme of ['light', 'sepia', 'dark', 'blush']) {
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ theme, recent }))
    const { app, page } = await launch()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    for (const lang of ['English', 'اردو']) {
      await page.getByRole('radiogroup').getByText(lang, { exact: true }).click()
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'اردو' ? 'rtl' : 'ltr')
      for (const width of [1280, 720]) {
        const at = `${theme}, ${lang}, ${width}px`
        await app.evaluate(
          ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 800),
          width
        )
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        )
        expect(sideways, at).toBeLessThanOrEqual(0)
        // One column when narrow: the recent books come under the form.
        const form = (await page.locator('form').boundingBox())!
        const list = (await page.getByRole('list').boundingBox())!
        expect(list.y >= form.y + form.height, at).toBe(width < 768)
        // Long titles are cut, never pushing the menu button out of the row.
        const row = (await page.getByRole('listitem').nth(1).boundingBox())!
        const more = page
          .getByRole('listitem')
          .nth(1)
          .getByRole('button', { name: /Actions for|اقدامات/ })
        const box = (await more.boundingBox())!
        expect(box.x >= row.x && box.x + box.width <= row.x + row.width, at).toBe(true)
        // macOS places its native menu itself.
        if (mac) continue
        await more.click()
        const menu = (await page.getByRole('menu').boundingBox())!
        expect(menu.x >= 0 && menu.x + menu.width <= width, at).toBe(true)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('menu')).toBeHidden()
      }
    }
    await app.close()
  }
})
