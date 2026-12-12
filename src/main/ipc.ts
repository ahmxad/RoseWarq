import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'

// The only page that may call main: the app's own, from the dev server or as index.ts loads it.
// As index.ts decides (is.dev is !app.isPackaged).
const devServer = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
export const appPage = devServer
  ? new URL(devServer).origin
  : pathToFileURL(join(__dirname, '../renderer/index.html')).href

// Windows paths, so file URLs, ignore case.
const same = (a: string, b: string): boolean =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b

// Electron's checklist: validate the sender of every IPC message. Our window's top frame, showing
// our page; the query (?theme=) and hash may differ.
function trusted({ sender, senderFrame }: IpcMainInvokeEvent): boolean {
  if (!senderFrame || senderFrame.parent !== null || !BrowserWindow.fromWebContents(sender)) {
    return false
  }
  try {
    const url = new URL(senderFrame.url)
    if (devServer) return url.origin === appPage
    url.search = ''
    url.hash = ''
    return same(url.href, appPage)
  } catch {
    return false
  }
}

// ipcMain.handle for every channel, refusing calls from any other sender.
export function handle(channel: string, listener: Parameters<typeof ipcMain.handle>[1]): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error(`Refused ${channel} from an unexpected sender`)
    return listener(event, ...args)
  })
}
