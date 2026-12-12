import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { resolve } from 'path'
import type { OpenedBook, RecentBook } from '../shared/types'
import * as files from './bookFiles'
import { openIndex, updateIndex } from './search'
import { getSettings, updateSettings } from './settings'

// The renderer never sends a path of its own: the folder comes from the dialog, the command line
// or the recent books list.
let root: string | null = null

async function load(
  folder: string,
  read: (folder: string) => Promise<OpenedBook>
): Promise<OpenedBook> {
  const opened = await read(folder)
  // Only after a successful load, so a failure keeps the current book.
  root = folder
  // In the background: opening never waits for the search index, and its errors are only logged.
  openIndex(folder).catch(() => {})
  // A failed write only loses the recent list entry, so opening goes on.
  updateSettings((old) => ({ ...old, recent: [folder, ...old.recent] })).catch(() => {})
  return opened
}

async function choose(
  event: IpcMainInvokeEvent,
  title: string,
  read: (folder: string) => Promise<OpenedBook>
): Promise<OpenedBook | null> {
  const window = BrowserWindow.fromWebContents(event.sender)!
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title,
    properties: ['openDirectory', 'createDirectory']
  })
  return canceled || !filePaths[0] ? null : load(filePaths[0], read)
}

// An operation on the open book. bookFiles validates every argument.
function handle<A extends unknown[]>(
  channel: string,
  run: (folder: string, ...args: A) => Promise<unknown>
): void {
  ipcMain.handle(channel, (_, ...args) => {
    if (!root) throw new Error('No book is open')
    return run(root, ...(args as A))
  })
}

// An operation that changes the book; the search index follows it.
function handleChange<A extends unknown[]>(
  channel: string,
  run: (folder: string, ...args: A) => Promise<unknown>
): void {
  handle(channel, async (folder, ...args: A) => {
    const result = await run(folder, ...args)
    updateIndex().catch(() => {})
    return result
  })
}

export function registerBookHandlers(): void {
  // `--book=<folder>` opens that book on start.
  ipcMain.handle('book:startup', () => {
    const folder = app.commandLine.getSwitchValue('book')
    return folder ? load(resolve(folder), files.openBook) : null
  })
  ipcMain.handle('book:create', (event, lang: string, title: unknown, font: unknown) =>
    choose(event, 'New book: choose an empty folder', (folder) =>
      files.createBook(folder, lang, title, font)
    )
  )
  ipcMain.handle('book:open', (event) => choose(event, 'Open book folder', files.openBook))
  ipcMain.handle('book:openRecent', async (_, folder: string) => {
    if (!(await getSettings()).recent.includes(folder)) throw new Error('Not a recent book')
    try {
      return await load(folder, files.openBook)
    } catch {
      await updateSettings((old) => ({ ...old, recent: old.recent.filter((f) => f !== folder) }))
      throw new Error(`Could not open ${folder}, so it was removed from recent books.`)
    }
  })
  // Title and language of each recent book, for the welcome screen. Reads only; a book that cannot
  // be read is listed as broken and left as it is.
  ipcMain.handle('book:recentInfo', async (): Promise<RecentBook[]> =>
    Promise.all(
      (await getSettings()).recent.map(async (folder) => {
        try {
          const { title, lang } = await files.readBook(folder)
          return { folder, title, lang }
        } catch {
          return { folder, broken: true as const }
        }
      })
    )
  )
  handle('book:readChapter', files.readChapter)
  handleChange('book:writeChapter', files.writeChapter)
  handleChange('book:renameChapter', files.renameChapter)
  handleChange('book:addChapter', files.addChapter)
  handleChange('book:setChapters', files.setChapters)
  handle('book:setFont', files.setFont)
}
