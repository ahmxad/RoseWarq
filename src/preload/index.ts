import { contextBridge, ipcRenderer } from 'electron'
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
    readChapter: call('readChapter'),
    writeChapter: call('writeChapter'),
    renameChapter: call('renameChapter'),
    addChapter: call('addChapter'),
    setChapters: call('setChapters'),
    setFont: call('setFont')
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
  settings: {
    get: call('settings:get'),
    set: call('settings:set')
  }
}

contextBridge.exposeInMainWorld('api', api)
