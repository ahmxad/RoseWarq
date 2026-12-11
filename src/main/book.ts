import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { OpenedBook } from '../shared/types'
import { createBook, openBook, writeChapter } from './bookFiles'

// The renderer never sends a path: the folder comes from the native dialog and stays here.
let root: string | null = null

async function choose(
  event: IpcMainInvokeEvent,
  title: string,
  load: (folder: string) => Promise<OpenedBook>
): Promise<OpenedBook | null> {
  const window = BrowserWindow.fromWebContents(event.sender)!
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title,
    properties: ['openDirectory', 'createDirectory']
  })
  if (canceled || !filePaths[0]) return null
  const opened = await load(filePaths[0])
  // Only after a successful load, so a failure keeps the current book.
  root = filePaths[0]
  return opened
}

export function registerBookHandlers(): void {
  ipcMain.handle('book:create', (event, lang: string) =>
    choose(event, 'New book: choose an empty folder', (folder) => createBook(folder, lang))
  )
  ipcMain.handle('book:open', (event) => choose(event, 'Open book folder', openBook))
  ipcMain.handle(
    'book:writeChapter',
    (_, id: number, text: string, font: string, keepOriginal: boolean) => {
      if (!root) throw new Error('No book is open')
      return writeChapter(root, id, text, font, keepOriginal === true)
    }
  )
}
