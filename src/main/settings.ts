import { app } from 'electron'
import { readFile, rename, writeFile } from 'fs/promises'
import { join } from 'path'
import { type Settings, validSettings } from '../shared/settings'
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
}
