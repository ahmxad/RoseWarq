import { randomUUID } from 'crypto'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { rename, rm, writeFile } from 'fs/promises'

// The renderer never sends a path: it comes from the save dialog and stays here.
let target: string | null = null

export function registerPdfHandlers(): void {
  ipcMain.handle('pdf:choose', async (event, title: string) => {
    const name =
      String(title)
        .replace(/[\\/:*?"<>|]/g, '')
        .trim() || 'book'
    const { canceled, filePath } = await dialog.showSaveDialog(
      BrowserWindow.fromWebContents(event.sender)!,
      { defaultPath: `${name}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] }
    )
    target = canceled || !filePath ? null : filePath
    return target !== null
  })

  // Prints the page as it is now: the renderer shows only the book while printing.
  ipcMain.handle('pdf:print', async (event) => {
    const path = target
    if (!path) throw new Error('No file chosen')
    target = null
    const pdf = await event.sender.printToPDF({ pageSize: 'A4', preferCSSPageSize: true })
    // A failed write must not leave half a PDF in place of an older one.
    const temporary = `${path}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, pdf, { flag: 'wx' })
      await rename(temporary, path)
    } finally {
      await rm(temporary, { force: true })
    }
  })
}
