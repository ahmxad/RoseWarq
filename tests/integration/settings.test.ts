// settings.json in a temporary userData folder. A module reload stands for an app restart.
import { readdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { defaults, type Settings } from '../../src/shared/settings'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

type SettingsModule = typeof import('../../src/main/settings')

// A fresh start of the main process: nothing cached, the file read again.
async function start(userData: string): Promise<SettingsModule> {
  electron.userData = userData
  electron.handlers.clear()
  vi.resetModules()
  const settings = await import('../../src/main/settings')
  settings.registerSettingsHandlers()
  return settings
}

const file = (userData: string): string => join(userData, 'settings.json')

describe('settings file', () => {
  it('gives the defaults without a file, and writes none until something changes', async () => {
    const userData = await tempDir()
    const { getSettings } = await start(userData)
    expect(await getSettings()).toEqual(defaults)
    expect(await readdir(userData)).toEqual([])
  })

  it('keeps a change across a restart', async () => {
    const userData = await tempDir()
    await start(userData)
    const wanted: Settings = {
      ...defaults,
      theme: 'sepia',
      uiLang: 'ur',
      fontSize: 26,
      lineHeight: 2.6,
      inspector: true,
      inspectorTab: 'statistics',
      inspectorWidth: 360,
      typewriter: true,
      sessionGoal: 750
    }
    expect(await electron.invoke('settings:set', wanted)).toEqual(wanted)
    const second = await start(userData)
    expect(await second.getSettings()).toEqual(wanted)
    expect(await readdir(userData)).toEqual(['settings.json'])
  })

  it('falls back to defaults for a corrupt file, and replaces it only on the next change', async () => {
    const userData = await tempDir()
    await writeFile(file(userData), '{ "theme": "dark", ')
    const { getSettings, updateSettings } = await start(userData)
    expect(await getSettings()).toEqual(defaults)
    expect(await readFile(file(userData), 'utf8')).toBe('{ "theme": "dark", ')
    await updateSettings((old) => ({ ...old, theme: 'dark' }))
    expect(JSON.parse(await readFile(file(userData), 'utf8')).theme).toBe('dark')
  })

  it('keeps each valid value and replaces each bad one from a hand-edited file', async () => {
    const userData = await tempDir()
    const raw = { theme: 'neon', uiLang: 'ur', fontSize: 'big', lineHeight: 2, recent: ['/a', 3] }
    await writeFile(file(userData), JSON.stringify(raw))
    const { getSettings } = await start(userData)
    expect(await getSettings()).toEqual({
      ...defaults,
      uiLang: 'ur',
      lineHeight: 2,
      recent: ['/a']
    })
  })

  it('ends with the latest of several quick changes, in order', async () => {
    const userData = await tempDir()
    const { updateSettings } = await start(userData)
    const sizes = [21, 22, 23, 24]
    const results = await Promise.all(
      sizes.map((fontSize) => updateSettings((old) => ({ ...old, fontSize })))
    )
    expect(results.map((r) => r.fontSize)).toEqual(sizes)
    expect(JSON.parse(await readFile(file(userData), 'utf8')).fontSize).toBe(24)
    expect(await readdir(userData)).toEqual(['settings.json'])
  })

  it('never lets the renderer change the recent books list', async () => {
    const userData = await tempDir()
    const { updateSettings } = await start(userData)
    await updateSettings((old) => ({ ...old, recent: ['/my/book'] }))
    const result = await electron.invoke<Settings>('settings:set', {
      ...defaults,
      recent: ['/evil']
    })
    expect(result.recent).toEqual(['/my/book'])
  })
})
