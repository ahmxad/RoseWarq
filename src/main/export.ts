import { randomUUID } from 'crypto'
import { BrowserWindow, dialog } from 'electron'
import { rename, rm, writeFile } from 'fs/promises'
import type { ExportKind } from '../shared/types'
import * as ipc from './ipc'

const filters: Record<ExportKind, Electron.FileFilter> = {
  pdf: { name: 'PDF', extensions: ['pdf'] },
  docx: { name: 'Word document', extensions: ['docx'] },
  epub: { name: 'EPUB e-book', extensions: ['epub'] }
}

// The renderer never sends a path: it comes from the save dialog and stays here.
let target: { path: string; kind: ExportKind } | null = null

// Writes to the file chosen for this kind of export. A failed write must not leave half a file in
// place of an older one.
async function writeChosen(kind: ExportKind, data: Uint8Array): Promise<void> {
  const chosen = target
  target = null
  if (chosen?.kind !== kind) throw new Error('No file chosen')
  const temporary = `${chosen.path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, data, { flag: 'wx' })
    await rename(temporary, chosen.path)
  } finally {
    await rm(temporary, { force: true })
  }
}

export function registerExportHandlers(): void {
  ipc.handle('export:choose', async (event, title: string, kind: ExportKind) => {
    if (!Object.hasOwn(filters, kind)) throw new Error('Unknown export')
    const name =
      String(title)
        .replace(/[\\/:*?"<>|]/g, '')
        .trim() || 'book'
    const { canceled, filePath } = await dialog.showSaveDialog(
      BrowserWindow.fromWebContents(event.sender)!,
      { defaultPath: `${name}.${kind}`, filters: [filters[kind]] }
    )
    target = canceled || !filePath ? null : { path: filePath, kind }
    return target !== null
  })

  // Prints the page as it is now: the renderer shows only the compiled pages while printing, and
  // sets the page size with an @page rule. Margins and backgrounds are the pages' own.
  ipc.handle('export:pdf', async (event) =>
    writeChosen(
      'pdf',
      await event.sender.printToPDF({
        preferCSSPageSize: true,
        printBackground: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 }
      })
    )
  )

  // The renderer builds the document; only its bytes come here.
  for (const kind of ['docx', 'epub'] as const) {
    ipc.handle(`export:${kind}`, (_, data: unknown) => {
      if (!(data instanceof Uint8Array)) throw new Error('Not a document')
      return writeChosen(kind, data)
    })
  }
}
