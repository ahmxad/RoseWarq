// The security settings live in a few config lines. These checks fail if one is relaxed by
// accident; the E2E @security tests check the same things in the running app.
import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const repo = join(__dirname, '../..')
const read = (path: string): Promise<string> => readFile(join(repo, path), 'utf8')

async function sources(folder: string): Promise<string[]> {
  const entries = await readdir(join(repo, folder), { recursive: true, withFileTypes: true })
  return entries
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !e.name.endsWith('.test.ts'))
    .map((e) => join(e.parentPath, e.name))
}

describe('security configuration', () => {
  it('keeps the Electron fuses off and the app inside asar', async () => {
    const builder = await read('electron-builder.yml')
    for (const line of [
      'runAsNode: false',
      'enableNodeOptionsEnvironmentVariable: false',
      'enableNodeCliInspectArguments: false',
      'onlyLoadAppFromAsar: true',
      'asar: true',
      'publish: null'
    ]) {
      expect(builder).toContain(line)
    }
  })

  it('keeps the renderer sandboxed and isolated, with no popups or navigation', async () => {
    const main = await read('src/main/index.ts')
    expect(main).toMatch(/sandbox: true,\s*contextIsolation: true,\s*nodeIntegration: false/)
    expect(main).toContain("setWindowOpenHandler(() => ({ action: 'deny' }))")
    expect(main).toContain("on('will-navigate'")
    for (const file of [...(await sources('src/main')), ...(await sources('src/preload'))]) {
      const text = await readFile(file, 'utf8')
      expect(text, file).not.toMatch(/nodeIntegration: true|contextIsolation: false|sandbox: false/)
      expect(text, file).not.toMatch(/webSecurity|allowRunningInsecureContent|enableRemoteModule/)
    }
  })

  it('registers every IPC handler through the sender check', async () => {
    for (const file of await sources('src/main')) {
      if (file.endsWith('ipc.ts')) continue
      const text = await readFile(file, 'utf8')
      expect(text, file).not.toMatch(/ipcMain\.(handle|on)\b/)
    }
  })

  it('has a strict CSP and loads nothing from the network', async () => {
    const html = await read('src/renderer/index.html')
    const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1]
    expect(csp).toBe("default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'")
    expect(html).not.toMatch(/https?:\/\//)
    for (const file of await sources('src/renderer/src')) {
      const text = await readFile(file, 'utf8')
      // No fetch of a web address, and no script from a string.
      expect(text, file).not.toMatch(/fetch\(\s*['"`]https?:|new Function\(|\beval\(/)
    }
  })

  it('gives the renderer only the typed api, never ipcRenderer itself', async () => {
    const preload = await read('src/preload/index.ts')
    expect(preload.match(/exposeInMainWorld\(/g)).toHaveLength(1)
    expect(preload).toContain("exposeInMainWorld('api', api)")
    expect(preload).not.toMatch(/exposeInMainWorld\([^)]*ipcRenderer/)
  })
})
