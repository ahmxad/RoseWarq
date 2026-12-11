import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { resolve } from 'path'
import type { OpenedBook } from '../shared/types'
import * as files from './bookFiles'

// The renderer never sends a path: the folder comes from the dialog or the command line.
let root: string | null = null

async function load(
  folder: string,
  read: (folder: string) => Promise<OpenedBook>
): Promise<OpenedBook> {
  const opened = await read(folder)
  // Only after a successful load, so a failure keeps the current book.
  root = folder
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

export function registerBookHandlers(): void {
  // `--book=<folder>` opens that book on start.
  ipcMain.handle('book:startup', () => {
    const folder = app.commandLine.getSwitchValue('book')
    return folder ? load(resolve(folder), files.openBook) : null
  })
  ipcMain.handle('book:create', (event, lang: string) =>
    choose(event, 'New book: choose an empty folder', (folder) => files.createBook(folder, lang))
  )
  ipcMain.handle('book:open', (event) => choose(event, 'Open book folder', files.openBook))
  handle('book:readChapter', files.readChapter)
  handle('book:writeChapter', files.writeChapter)
  handle('book:renameChapter', files.renameChapter)
  handle('book:addChapter', files.addChapter)
  handle('book:setChapters', files.setChapters)
  handle('book:setFont', files.setFont)
}
