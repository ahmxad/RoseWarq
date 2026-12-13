import { spawn } from 'child_process'
import electron from 'electron'
import type { Locator, Page } from '@playwright/test'
import { existsSync } from 'fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook } from '../tests/support/factories'
import { answerFolder, answerTrash, createBook, editor, expect, test } from './fixtures'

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
  (await readdir(folder, { recursive: true })).map(String).sort()

const recentRow = (page: Page, title: string): Locator =>
  page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Actions for ${title}` }) })

async function openActions(page: Page, title: string): Promise<Locator> {
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  const menu = page.getByRole('menu', { name: title })
  await expect(menu).toBeVisible()
  return menu
}

test.describe('New book', () => {
  test('Given nothing changed under Typography, when a book is created, then it keeps the default English font', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    await expect(launched.page.locator('summary')).toHaveText(/Typography\s*Lora/)
    const folder = await createBook(launched, work, { title: 'Default' })
    expect(JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).font).toBe('Lora Variable')
  })

  test('Given another English font chosen under Typography, then the preview uses it and the book keeps it', async ({
    launch,
    work
  }) => {
    const launched = await launch()
    const { page } = launched
    await expect(page.getByLabel('Font for English text')).toBeHidden()
    await page.getByText('Typography').click()
    await page.getByLabel('Font for English text').selectOption('Noto Nastaliq Urdu')
    await expect(page.locator('[data-preview-font]')).toHaveCSS(
      'font-family',
      /^"Noto Nastaliq Urdu"/
    )
    const folder = await createBook(launched, work, { title: 'Custom' })
    expect(JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).font).toBe(
      'Noto Nastaliq Urdu'
    )
  })
})

test.describe('Recent books', () => {
  test('Given a recent book, when its row is clicked, then it opens; its menu button never opens it', async ({
    launch,
    profile,
    work
  }) => {
    await seed(profile, work, [{ title: 'Rain' }])
    const { page } = await launch()
    const menu = await openActions(page, 'Rain')
    await expect(menu.getByRole('menuitem')).toHaveText([
      'Open',
      'Show in Folder',
      'Copy Path',
      'Remove from Recent Books',
      'Delete Book…'
    ])
    await expect(page.getByRole('button', { name: 'Actions for Rain' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(page.getByRole('button', { name: 'Actions for Rain' })).toBeFocused()
    await expect(editor(page)).toBeHidden()
    await page.getByRole('button', { name: /^Rain/ }).click()
    await expect(editor(page)).toBeVisible()
  })

  test('Given the keyboard, the menu opens on its first item, moves with arrows and opens the book', async ({
    launch,
    profile,
    work
  }) => {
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
    const { app, page } = await launch()
    await app.evaluate(({ shell }) => {
      shell.showItemInFolder = (path) => void ((globalThis as { shown?: string }).shown = path)
    })
    await (
      await openActions(page, 'Rain')
    )
      .getByRole('menuitem', { name: 'Show in Folder' })
      .click()
    expect(await app.evaluate(() => (globalThis as { shown?: string }).shown)).toBe(folder)
    await (await openActions(page, 'Rain')).getByRole('menuitem', { name: 'Copy Path' }).click()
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
    const { app, page } = await launch()
    await (
      await openActions(page, 'Rain')
    )
      .getByRole('menuitem', { name: 'Remove from Recent Books' })
      .click()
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
    const { app, page } = await launch()
    await answerTrash(app, work)
    const dialog = page.getByRole('dialog', { name: 'Delete book?' })
    for (const answer of ['Cancel', 'Escape', 'Enter']) {
      await (
        await openActions(page, 'Rain')
      )
        .getByRole('menuitem', { name: 'Delete Book…' })
        .click()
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
    const { app, page } = await launch()
    await answerTrash(app, trash)
    await (await openActions(page, 'Rain')).getByRole('menuitem', { name: 'Delete Book…' }).click()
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
    const { app, page } = await launch()
    await answerTrash(app, trash)
    await page.getByRole('button', { name: /^Rain/ }).click()
    await expect(editor(page)).toBeVisible()
    await page.getByRole('button', { name: 'Library' }).click()
    await (await openActions(page, 'Rain')).getByRole('menuitem', { name: 'Delete Book…' }).click()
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
    const { app, page } = await launch()
    await answerTrash(app, null)
    await (await openActions(page, 'Rain')).getByRole('menuitem', { name: 'Delete Book…' }).click()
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
    const { page } = await launch()
    await expect(recentRow(page, 'Rain')).toContainText('Cannot be read')
    const menu = await openActions(page, 'Rain')
    for (const name of ['Open', 'Show in Folder', 'Delete Book…']) {
      await expect(menu.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true')
    }
    await menu.getByRole('menuitem', { name: 'Remove from Recent Books' }).click()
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
  for (const theme of ['light', 'sepia', 'dark']) {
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
