import { contextBridge } from 'electron'

// The only bridge between the renderer and the system. Add one typed method per need.
const api: Record<string, never> = {} // mirrors Window['api'] in index.d.ts

contextBridge.exposeInMainWorld('api', api)
