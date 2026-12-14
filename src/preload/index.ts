import { contextBridge, ipcRenderer } from 'electron'
import { type CommandMessage, isCommandId } from '../shared/commands'
import type { Api } from '../shared/types'

// The only bridge between the renderer and the system. Add one typed method per need.
const call =
  (channel: string) =>
  <T>(...args: unknown[]): Promise<T> =>
    ipcRenderer.invoke(channel.includes(':') ? channel : `book:${channel}`, ...args)

const api: Api = {
  book: {
    startup: call('startup'),
    create: call('create'),
    open: call('open'),
    openRecent: call('openRecent'),
    recentInfo: call('recentInfo'),
    removeRecent: call('removeRecent'),
    trash: call('trash'),
    readChapter: call('readChapter'),
    writeChapter: call('writeChapter'),
    renameChapter: call('renameChapter'),
    addChapter: call('addChapter'),
    setChapters: call('setChapters'),
    setFont: call('setFont'),
    setLang: call('setLang'),
    readNote: call('readNote'),
    writeNote: call('writeNote'),
    replaceChapters: call('replaceChapters'),
    listSnapshots: call('listSnapshots'),
    readSnapshot: call('readSnapshot'),
    createSnapshot: call('createSnapshot'),
    restoreSnapshot: call('restoreSnapshot'),
    removeSnapshot: call('removeSnapshot'),
    importChapters: call('importChapters'),
    readPlan: call('readPlan'),
    writePlan: call('writePlan'),
    readCompile: call('readCompile'),
    writeCompile: call('writeCompile'),
    resetCompile: call('resetCompile'),
    readReferences: call('readReferences'),
    writeReferences: call('writeReferences')
  },
  compile: {
    presets: call('compile:presets'),
    savePreset: call('compile:savePreset'),
    removePreset: call('compile:removePreset'),
    importPreset: call('compile:importPreset'),
    exportPreset: call('compile:exportPreset')
  },
  import: {
    choose: call('import:choose')
  },
  export: {
    choose: call('export:choose'),
    pdf: call('export:pdf'),
    docx: call('export:docx'),
    epub: call('export:epub')
  },
  search: {
    query: call('search:query'),
    rebuild: call('search:rebuild')
  },
  menu: {
    setState: call('menu:state'),
    popup: call('menu:popup'),
    click: call('menu:click'),
    onCommand(run) {
      // Only known commands with a plain value reach the page.
      const listener = (_: unknown, message: Partial<CommandMessage> | null): void => {
        const { id, arg } = message ?? {}
        if (isCommandId(id) && (arg === undefined || ['string', 'number'].includes(typeof arg))) {
          run({ id, arg })
        }
      }
      ipcRenderer.on('command', listener)
      return () => void ipcRenderer.removeListener('command', listener)
    }
  },
  settings: {
    get: call('settings:get'),
    set: call('settings:set')
  }
}

contextBridge.exposeInMainWorld('api', api)
