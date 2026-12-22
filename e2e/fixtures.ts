// Launches the real app with its own profile folder, collects errors from both processes, and
// keeps a trace and screenshot of a failed test. Native dialogs are answered in the main process
// by replacing `dialog` methods for that run: nothing in the app changes for tests.
import {
  _electron,
  test as base,
  expect,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtemp, readFile, realpath, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

export { expect }

const main = join(__dirname, '../out/main/index.js')

export interface Launched {
  app: ElectronApplication
  page: Page
}

interface Fixtures {
  // The app's userData, kept across relaunches within one test.
  profile: string
  // A folder for this test's books and exports.
  work: string
  // Renderer exceptions, console errors and main-process JS errors.
  errors: string[]
  launch: (...args: string[]) => Promise<Launched>
}

async function folder(prefix: string): Promise<string> {
  return realpath(await mkdtemp(join(tmpdir(), prefix)))
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  profile: async ({}, provide) => {
    const dir = await folder('rw-e2e-profile-')
    await provide(dir)
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  },
  // eslint-disable-next-line no-empty-pattern
  work: async ({}, provide) => {
    const dir = await folder('rw-e2e-work-')
    await provide(dir)
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  },
  // eslint-disable-next-line no-empty-pattern
  errors: async ({}, provide) => {
    await provide([])
  },
  launch: async ({ profile, errors, work }, provide, testInfo) => {
    // Depending on `work` removes the test's folders only after its apps closed, so a save still
    // pending at the close finds its book.
    void work
    const running: Launched[] = []
    await provide(async (...args) => {
      const app = await _electron.launch({
        args: [main, `--user-data-dir=${profile}`, ...args],
        // Never a developer's renderer server.
        env: { ...process.env, ELECTRON_RENDERER_URL: '' }
      })
      // Uncaught errors and console.error in main, not Chromium's own log lines.
      app.process().stderr?.on('data', (data: Buffer) => {
        for (const line of String(data).split('\n')) {
          if (/\b\w*Error: |Uncaught/.test(line)) errors.push(`main: ${line}`)
        }
      })
      await app.context().tracing.start({ screenshots: true, snapshots: true })
      const page = await app.firstWindow()
      page.on('pageerror', (error) => errors.push(`renderer: ${error.message}`))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console: ${message.text()}`)
      })
      await page.waitForLoadState('domcontentloaded')
      running.push({ app, page })
      return { app, page }
    })
    const failed = testInfo.status !== testInfo.expectedStatus
    for (const [index, { app, page }] of running.entries()) {
      if (failed && !page.isClosed()) {
        await testInfo.attach(`screenshot-${index}`, {
          body: await page.screenshot(),
          contentType: 'image/png'
        })
      }
      const trace = testInfo.outputPath(`trace-${index}.zip`)
      await app
        .context()
        .tracing.stop(failed ? { path: trace } : undefined)
        .catch(() => {})
      await app.close().catch(() => {})
    }
    if (failed && errors.length) await testInfo.attach('errors', { body: errors.join('\n') })
  }
})

// The next folder dialog answers with `folder`, or is cancelled.
export async function answerFolder(app: ElectronApplication, folder: string | null): Promise<void> {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({
      canceled: !folder,
      filePaths: folder ? [folder] : []
    })) as typeof dialog.showOpenDialog
  }, folder)
}

// The next save dialog answers with `file`, or is cancelled.
export async function answerSave(app: ElectronApplication, file: string | null): Promise<void> {
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = (async () => ({
      canceled: !file,
      filePath: file ?? ''
    })) as typeof dialog.showSaveDialog
  }, file)
}

// shell.trashItem moves the item into `trash`, a test folder standing in for the system Trash, or
// fails as the Trash can (null). The real Trash would keep every test's books.
export async function answerTrash(app: ElectronApplication, trash: string | null): Promise<void> {
  await app.evaluate(({ shell }, trash) => {
    const { rename } = process.getBuiltinModule('fs/promises')
    const { basename, join } = process.getBuiltinModule('path')
    shell.trashItem = async (path: string) => {
      if (!trash) throw new Error('The Trash is not available.')
      await rename(path, join(trash, basename(path)))
    }
  }, trash)
}

// `locator` once its animations end: a menu drops into place as it opens (main.css `menu-in`), so
// its box is measured where it stays.
export async function settled(locator: Locator): Promise<Locator> {
  await locator.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)))
  return locator
}

// Context menus are native on macOS: recorded in main and clicked there. Elsewhere the page draws
// them, and the test uses them as the writer would.
export const mac = process.platform === 'darwin'

export async function recordPopups(app: ElectronApplication): Promise<void> {
  if (!mac) return
  await app.evaluate(({ Menu }) => {
    Menu.prototype.popup = function (this: Electron.Menu) {
      ;(globalThis as { popup?: Electron.Menu }).popup = this
    }
  })
}

// The labels of the open context menu and whether each is enabled.
export const popupItems = ({ app, page }: Launched): Promise<[string, boolean][]> =>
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

export async function clickPopup({ app, page }: Launched, ...path: string[]): Promise<void> {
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

// Moving and deleting by keyboard in the text. On macOS End only scrolls, and ⌘⌫ deletes the line.
export const keys = {
  lineEnd: mac ? 'Control+e' : 'End',
  textEnd: mac ? 'Meta+ArrowDown' : 'Control+End',
  selectToEnd: mac ? 'Shift+Meta+ArrowDown' : 'Control+Shift+End',
  deleteWord: mac ? 'Alt+Backspace' : 'Control+Backspace'
}

export const editor = (page: Page): Locator => page.getByLabel('Chapter text')

// Creates a book in `parent` through the welcome form, and returns the book's folder. A new book is
// Urdu; an English one is switched in Settings once it is open, as a writer would.
export async function createBook(
  { app, page }: Launched,
  parent: string,
  { title = 'Book', lang = 'English' }: { title?: string; lang?: 'English' | 'Urdu' } = {}
): Promise<string> {
  await answerFolder(app, parent)
  await page.getByLabel('Title').fill(title)
  await page.getByRole('button', { name: 'Create book…' }).click()
  await expect(editor(page)).toBeVisible()
  if (lang === 'English') {
    await page.keyboard.press('ControlOrMeta+Comma')
    const dialog = page.getByRole('dialog', { name: 'Settings' })
    await dialog.getByRole('group', { name: 'Writing language' }).getByText('English').click()
    await expect(editor(page).locator('p').first()).toHaveAttribute('dir', 'ltr')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(editor(page)).toBeVisible()
  }
  return join(parent, title)
}

// The chapter file on disk, once it contains `text`: the real end of a save, not a timer.
export async function savedChapter(folder: string, id: number, text: string): Promise<string> {
  const file = join(folder, 'chapters', `${String(id).padStart(4, '0')}.md`)
  await expect
    .poll(() => readFile(file, 'utf8').catch(() => ''), { message: `${file} has "${text}"` })
    .toContain(text)
  return readFile(file, 'utf8')
}
