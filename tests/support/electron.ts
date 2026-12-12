// A stand-in for the `electron` module, so main-process code runs in Vitest with real files and
// SQLite. Only the parts main uses. Use it with:
//   const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
//   vi.mock('electron', () => electron.module)
import { type Mock, vi } from 'vitest'

type Handler = (event: FakeEvent, ...args: unknown[]) => unknown

export interface FakeEvent {
  sender: { printToPDF: () => Promise<Uint8Array> }
}

export interface FakeElectron {
  module: Record<string, unknown>
  // Set before main code asks for it; normally a tempDir().
  userData: string
  // `--name=value` command line switches.
  switches: Record<string, string>
  handlers: Map<string, Handler>
  openDialog: Mock<(...args: unknown[]) => Promise<unknown>>
  saveDialog: Mock<(...args: unknown[]) => Promise<unknown>>
  // What the preload gave the renderer, and the channels it invoked.
  exposed: Record<string, unknown>
  rendererInvoke: Mock<(channel: string, ...args: unknown[]) => Promise<unknown>>
  // Calls a registered handler the way ipcRenderer.invoke would.
  invoke: <T = unknown>(channel: string, ...args: unknown[]) => Promise<T>
  // The dialogs answer with this folder or file next time.
  chooseFolder: (folder: string | null) => void
  chooseFile: (file: string | null) => void
}

export function fakeElectron(): FakeElectron {
  const handlers = new Map<string, Handler>()
  const event: FakeEvent = { sender: { printToPDF: async () => new TextEncoder().encode('%PDF-') } }
  const fake: FakeElectron = {
    userData: '',
    switches: {},
    handlers,
    openDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })),
    saveDialog: vi.fn(async () => ({ canceled: true })),
    exposed: {},
    rendererInvoke: vi.fn(async () => undefined),
    module: {},
    invoke: async <T>(channel: string, ...args: unknown[]): Promise<T> => {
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
      getPath: (name: string) => {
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
    BrowserWindow: { fromWebContents: () => ({}) },
    contextBridge: {
      exposeInMainWorld: (name: string, value: unknown) => (fake.exposed[name] = value)
    },
    ipcRenderer: { invoke: (...args: [string, ...unknown[]]) => fake.rendererInvoke(...args) }
  }
  return fake
}
