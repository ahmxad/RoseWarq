import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

// The only bridge between the renderer and the system. Add one typed method per need.
const api: Api = {
  book: {
    create: (lang) => ipcRenderer.invoke('book:create', lang),
    open: () => ipcRenderer.invoke('book:open'),
    writeChapter: (id, text, font) => ipcRenderer.invoke('book:writeChapter', id, text, font)
  }
}

contextBridge.exposeInMainWorld('api', api)
