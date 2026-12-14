import { app, BrowserWindow, dialog, type IpcMainInvokeEvent, shell } from 'electron'
import { lstat } from 'fs/promises'
import { isAbsolute, relative, resolve } from 'path'
import type { OpenedBook, RecentBook } from '../shared/types'
import * as files from './bookFiles'
import { importChapters, readSources } from './importFiles'
import * as compile from './compile'
import * as plan from './plan'
import * as references from './references'
import * as snapshots from './snapshots'
import * as ipc from './ipc'
import { openIndex, removeIndex, updateIndex } from './search'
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

// The folder the writer picks, or null if they cancel.
async function pick(
  event: IpcMainInvokeEvent,
  options: Electron.OpenDialogOptions
): Promise<string | null> {
  const window = BrowserWindow.fromWebContents(event.sender)!
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    ...options,
    properties: ['openDirectory', 'createDirectory']
  })
  return canceled || !filePaths[0] ? null : filePaths[0]
}

// An operation on the open book. bookFiles validates every argument.
function handle<A extends unknown[]>(
  channel: string,
  run: (folder: string, ...args: A) => Promise<unknown>
): void {
  ipc.handle(channel, (_, ...args) => {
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

const dropRecent = (folder: string): Promise<unknown> =>
  updateSettings((old) => ({ ...old, recent: old.recent.filter((f) => f !== folder) }))

async function recentFolder(folder: unknown): Promise<string> {
  if (typeof folder !== 'string' || !(await getSettings()).recent.includes(folder)) {
    throw new Error('Not a recent book')
  }
  return folder
}

// Folders that hold far more than a book: never trashed, nor any folder that contains one.
const keep = ['home', 'documents', 'desktop', 'downloads', 'userData'] as const

// Moves a recent book's whole folder to the system Trash, after checking it is a real book folder
// and nothing more. The recent entry and the search index go only once the move worked.
async function trashBook(value: unknown): Promise<void> {
  const folder = await recentFolder(value)
  if (!isAbsolute(folder) || resolve(folder) !== folder) throw new Error('Not a book folder path')
  const info = await lstat(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    throw new Error(
      `The book folder is no longer at ${folder}. Remove it from recent books instead.`,
      { cause: error }
    )
  })
  // Trashing a link would leave the book where it is.
  if (info.isSymbolicLink() || !info.isDirectory())
    throw new Error(`${folder} is not a book folder`)
  for (const name of keep) {
    if (!files.leaves(relative(folder, resolve(app.getPath(name))))) {
      throw new Error(`${folder} holds more than a book, so RoseWarq will not delete it`)
    }
  }
  const { title } = await files.readBook(folder)
  // A book shown on the welcome screen may still be the one main reads; nothing may touch it now.
  if (root === folder) root = null
  try {
    await shell.trashItem(folder)
  } catch (error) {
    throw new Error(
      `Could not move "${title}" to the Trash: ${(error as Error).message} Nothing was deleted.`,
      { cause: error }
    )
  }
  await dropRecent(folder)
  await removeIndex(folder).catch(() => {})
}

export function registerBookHandlers(): void {
  // `--book=<folder>` opens that book on start.
  ipc.handle('book:startup', () => {
    const folder = app.commandLine.getSwitchValue('book')
    return folder ? load(resolve(folder), files.openBook) : null
  })
  ipc.handle('book:create', async (event, lang: string, title: unknown, font: unknown) => {
    const parent = await pick(event, {
      title: 'Choose where to keep the new book',
      buttonLabel: 'Create book here',
      defaultPath: app.getPath('documents')
    })
    if (!parent) return null
    const { folder, opened } = await files.createBookIn(parent, lang, title, font)
    return load(folder, async () => opened)
  })
  ipc.handle('book:open', async (event) => {
    const folder = await pick(event, { title: 'Open book folder' })
    return folder ? load(folder, files.openBook) : null
  })
  ipc.handle('book:openRecent', async (_, value: unknown) => {
    const folder = await recentFolder(value)
    try {
      return await load(folder, files.openBook)
    } catch (error) {
      await dropRecent(folder)
      // The reason stays: it often says how to fix the book.
      throw new Error(
        `Could not open ${folder}: ${(error as Error).message} It was removed from recent books.`,
        { cause: error }
      )
    }
  })
  // Title and language of each recent book, for the welcome screen. Reads only; a book that cannot
  // be read is listed as broken and left as it is.
  ipc.handle('book:recentInfo', async (): Promise<RecentBook[]> =>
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
  // Only the list entry; the book folder stays as it is.
  ipc.handle('book:removeRecent', async (_, value: unknown) => {
    await dropRecent(await recentFolder(value))
  })
  ipc.handle('book:trash', (_, folder: unknown) => trashBook(folder))
  handle('book:readChapter', files.readChapter)
  handleChange('book:writeChapter', files.writeChapter)
  handleChange('book:renameChapter', files.renameChapter)
  handleChange('book:addChapter', async (folder) => {
    const id = await files.addChapter(folder)
    // The chapter is made; a damaged planning file only keeps an old entry, so it is not an error.
    await plan.forget(folder, [id]).catch(() => {})
    return id
  })
  handleChange('book:setChapters', files.setChapters)
  handle('book:setFont', files.setFont)
  handle('book:setLang', files.setLang)
  handle('book:readNote', files.readNote)
  handle('book:writeNote', files.writeNote)
  handleChange('book:replaceChapters', snapshots.replaceChapters)
  handle('book:listSnapshots', snapshots.listSnapshots)
  handle('book:readSnapshot', snapshots.readSnapshot)
  handle('book:createSnapshot', snapshots.createSnapshot)
  handleChange('book:restoreSnapshot', snapshots.restoreSnapshot)
  handle('book:removeSnapshot', snapshots.removeSnapshot)
  // The renderer gets names and text only; [] when the writer cancels.
  ipc.handle('import:choose', async (event) => {
    if (!root) throw new Error('No book is open')
    const window = BrowserWindow.fromWebContents(event.sender)!
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Import Markdown or text files',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Markdown and text', extensions: ['md', 'markdown', 'txt'] }]
    })
    return canceled ? [] : readSources(filePaths)
  })
  handleChange('book:importChapters', async (folder, texts: unknown) => {
    const ids = await importChapters(folder, texts)
    await plan.forget(folder, ids).catch(() => {})
    return ids
  })
  // Planning is not the book's text, so the search index never follows it.
  handle('book:readPlan', plan.readPlan)
  handle('book:writePlan', plan.writePlan)
  // Nor are compile settings: they shape the exports, not the text.
  handle('book:readCompile', compile.readCompile)
  handle('book:writeCompile', compile.writeCompile)
  handle('book:resetCompile', compile.resetCompile)
  // Nor are references: notes about the book, linked to it by ids.
  handle('book:readReferences', references.readReferences)
  handle('book:writeReferences', references.writeReferences)
}
