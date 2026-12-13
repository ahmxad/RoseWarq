import { app, BrowserWindow, dialog } from 'electron'
import { readFile, rename, writeFile } from 'fs/promises'
import { basename, dirname, join } from 'path'
import { parsePreset, type Preset } from '../shared/compile'
import { type Settings, validSettings } from '../shared/settings'
import { writeAtomic } from './bookFiles'
import { listPresets, removePreset, savePreset, validPreset } from './compile'
import * as ipc from './ipc'

const file = (): string => join(app.getPath('userData'), 'settings.json')

// The latest settings; each change chains on the one before, so none is lost.
let current: Promise<Settings> | null = null
let writing: Promise<unknown> = Promise.resolve()

// A missing or corrupt file gives the defaults; it is replaced only on the next change.
export const getSettings = (): Promise<Settings> =>
  (current ??= readFile(file(), 'utf8')
    .then((text) => JSON.parse(text) as unknown)
    .then(validSettings, () => validSettings(null)))

export function updateSettings(change: (old: Settings) => Settings): Promise<Settings> {
  const next = getSettings().then((old) => validSettings(change(old)))
  current = next
  // Writes run one at a time, so the file always ends with the latest settings.
  const written = writing.then(async () => {
    const temporary = `${file()}.tmp`
    await writeFile(temporary, JSON.stringify(await next, null, 2))
    await rename(temporary, file())
  })
  writing = written.catch(() => {})
  return written.then(() => next)
}

export function registerSettingsHandlers(): void {
  ipc.handle('settings:get', getSettings)
  // Only main changes the recent books.
  ipc.handle('settings:set', (_, value: unknown) =>
    updateSettings((old) => ({ ...validSettings(value), recent: old.recent }))
  )

  // Compile presets, for every book.
  const folder = (): string => app.getPath('userData')
  ipc.handle('compile:presets', () => listPresets(folder()))
  ipc.handle('compile:savePreset', (_, preset: unknown) => savePreset(folder(), preset))
  ipc.handle('compile:removePreset', (_, name: unknown) => removePreset(folder(), name))

  // Reads a preset file the writer picks and adds it; null when cancelled.
  ipc.handle('compile:importPreset', async (event) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(
      BrowserWindow.fromWebContents(event.sender)!,
      { properties: ['openFile'], filters: [{ name: 'RoseWarq preset', extensions: ['json'] }] }
    )
    if (canceled || !filePaths[0]) return null
    const preset = parsePreset(await readFile(filePaths[0], 'utf8'))
    return savePreset(folder(), preset)
  })

  // Writes a preset to a file the writer picks; false when cancelled.
  ipc.handle('compile:exportPreset', async (event, preset: unknown) => {
    if (!validPreset(preset)) throw new Error('Not a preset')
    const { canceled, filePath } = await dialog.showSaveDialog(
      BrowserWindow.fromWebContents(event.sender)!,
      {
        defaultPath: `${preset.name.replace(/[\\/:*?"<>|]/g, '') || 'preset'}.json`,
        filters: [{ name: 'RoseWarq preset', extensions: ['json'] }]
      }
    )
    if (canceled || !filePath) return false
    const file: { formatVersion: 1 } & Preset = { formatVersion: 1, ...preset }
    await writeAtomic(dirname(filePath), basename(filePath), JSON.stringify(file, null, 2) + '\n')
    return true
  })
}
