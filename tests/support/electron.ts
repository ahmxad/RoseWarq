// A stand-in for the `electron` module, so main-process code runs in Vitest with real files and
// SQLite. Only the parts main uses. Use it with:
//   const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
//   vi.mock('electron', () => electron.module)
import type { MenuItemConstructorOptions } from 'electron'
import { rename } from 'fs/promises'
import { basename, join } from 'path'
import { pathToFileURL } from 'url'
import { type Mock, vi } from 'vitest'

type Handler = (event: FakeEvent, ...args: unknown[]) => unknown

export interface FakeEvent {
  // `window: false`: web contents that belong to no BrowserWindow.
  sender: {
    printToPDF: () => Promise<Uint8Array>
    send: Mock<(channel: string, ...args: unknown[]) => void>
    isDestroyed: () => boolean
    // The edit commands a menu item can run in the page.
    copy?: Mock<() => void>
    window?: false
  }
  senderFrame: { url: string; parent: object | null } | null
}

// What the app's own window sends: its top frame showing src/renderer/index.html, where
// src/main/ipc.ts expects the page when it runs from source.
export const appEvent = (): FakeEvent => ({
  sender: {
    printToPDF: async () => new TextEncoder().encode('%PDF-'),
    send: vi.fn(),
    isDestroyed: () => false,
    copy: vi.fn()
  },
  senderFrame: {
    url: `${pathToFileURL(join(__dirname, '../../src/renderer/index.html')).href}?theme=light`,
    parent: null
  }
})

export interface FakeElectron {
  module: Record<string, unknown>
  // Set before main code asks for it; normally a tempDir().
  userData: string
  // `--name=value` command line switches.
  switches: Record<string, string>
  handlers: Map<string, Handler>
  openDialog: Mock<(...args: unknown[]) => Promise<unknown>>
  saveDialog: Mock<(...args: unknown[]) => Promise<unknown>>
  // shell.trashItem: by default it moves the folder into `trash`, like a system Trash.
  trashItem: Mock<(path: string) => Promise<void>>
  trash: string
  showItemInFolder: Mock<(path: string) => void>
  clipboardText: string
  // app.getPath('home'); desktop and downloads are fixed paths no test uses.
  home: string
  // What the preload gave the renderer, and the channels it invoked.
  exposed: Record<string, unknown>
  rendererInvoke: Mock<(channel: string, ...args: unknown[]) => Promise<unknown>>
  // Calls a registered handler the way ipcRenderer.invoke would, from the app's window.
  invoke: <T = unknown>(channel: string, ...args: unknown[]) => Promise<T>
  invokeFrom: <T = unknown>(event: FakeEvent, channel: string, ...args: unknown[]) => Promise<T>
  // The last application menu's template and the context menus shown, newest last.
  menu: MenuItemConstructorOptions[] | null
  popups: MenuItemConstructorOptions[][]
  // Where each of `popups` was shown (x and y are only given for title bar menus).
  popupAt: { x?: number; y?: number }[]
  menuBarVisible: boolean | null
  // Window and app actions run by menu items.
  fullScreen: boolean
  quit: Mock<() => void>
  // The window buttons' colors last set with setTitleBarOverlay, and how many times.
  overlay: { color?: string; symbolColor?: string } | null
  overlaySets: number
  // What the preload subscribed to with ipcRenderer.on.
  listeners: Map<string, (event: unknown, ...args: unknown[]) => void>
  // The dialogs answer with this folder or file next time.
  chooseFolder: (folder: string | null) => void
  chooseFile: (file: string | null) => void
}

export function fakeElectron(): FakeElectron {
  const handlers = new Map<string, Handler>()
  const fake: FakeElectron = {
    userData: '',
    switches: {},
    handlers,
    openDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })),
    saveDialog: vi.fn(async () => ({ canceled: true })),
    trash: '',
    trashItem: vi.fn(async (path: string) => {
      if (!fake.trash) throw new Error('No test trash')
      await rename(path, join(fake.trash, basename(path)))
    }),
    showItemInFolder: vi.fn(),
    clipboardText: '',
    home: '/test-home',
    exposed: {},
    menu: null,
    popups: [],
    popupAt: [],
    menuBarVisible: null,
    fullScreen: false,
    quit: vi.fn(),
    overlay: null,
    overlaySets: 0,
    listeners: new Map(),
    rendererInvoke: vi.fn(async () => undefined),
    module: {},
    invoke: <T>(channel: string, ...args: unknown[]): Promise<T> =>
      fake.invokeFrom<T>(appEvent(), channel, ...args),
    invokeFrom: async <T>(event: FakeEvent, channel: string, ...args: unknown[]): Promise<T> => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`No handler for ${channel}`)
      return (await handler(event, ...args)) as T
    },
    chooseFolder: (folder) =>
      fake.openDialog.mockResolvedValueOnce({
        canceled: !folder,
        filePaths: folder ? [folder] : []
      }),
    chooseFile: (file) =>
      fake.saveDialog.mockResolvedValueOnce({ canceled: !file, filePath: file ?? undefined })
  }
  fake.module = {
    app: {
      isPackaged: false,
      quit: () => fake.quit(),
      getPath: (name: string) => {
        // Documents only seeds the folder picker, which tests answer themselves.
        if (name === 'documents') return '/documents'
        // Folders a book is never trashed with; none holds a test book.
        if (name === 'home') return fake.home
        if (name === 'desktop' || name === 'downloads') return `/test-${name}`
        if (name !== 'userData' || !fake.userData) throw new Error(`No test path for ${name}`)
        return fake.userData
      },
      commandLine: { getSwitchValue: (name: string) => fake.switches[name] ?? '' }
    },
    ipcMain: {
      handle: (channel: string, handler: Handler) => {
        if (handlers.has(channel)) throw new Error(`Second handler for ${channel}`)
        handlers.set(channel, handler)
      }
    },
    dialog: {
      showOpenDialog: (...args: unknown[]) => fake.openDialog(...args),
      showSaveDialog: (...args: unknown[]) => fake.saveDialog(...args)
    },
    BrowserWindow: {
      fromWebContents: (sender: FakeEvent['sender']) =>
        sender.window === false
          ? null
          : {
              setMenuBarVisibility: (visible: boolean) => (fake.menuBarVisible = visible),
              isFullScreen: () => fake.fullScreen,
              setFullScreen: (full: boolean) => (fake.fullScreen = full),
              setTitleBarOverlay: (colors: FakeElectron['overlay']) => {
                fake.overlay = colors
                fake.overlaySets++
              }
            }
    },
    Menu: {
      buildFromTemplate: (template: MenuItemConstructorOptions[]) => ({
        template,
        popup: ({ x, y }: { x?: number; y?: number } = {}) => {
          fake.popups.push(template)
          fake.popupAt.push({ x, y })
        }
      }),
      setApplicationMenu: (menu: { template: MenuItemConstructorOptions[] }) =>
        (fake.menu = menu.template)
    },
    shell: {
      trashItem: (path: string) => fake.trashItem(path),
      showItemInFolder: (path: string) => fake.showItemInFolder(path)
    },
    clipboard: { writeText: (text: string) => (fake.clipboardText = text) },
    contextBridge: {
      exposeInMainWorld: (name: string, value: unknown) => (fake.exposed[name] = value)
    },
    ipcRenderer: {
      invoke: (...args: [string, ...unknown[]]) => fake.rendererInvoke(...args),
      on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) =>
        fake.listeners.set(channel, listener),
      removeListener: (channel: string, listener: unknown) =>
        fake.listeners.get(channel) === listener && fake.listeners.delete(channel)
    }
  }
  return fake
}
