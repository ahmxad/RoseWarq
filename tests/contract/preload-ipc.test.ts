// The preload is the renderer's only way out. Its methods and the channels main answers must be
// the same set: no method without a handler, no handler the renderer cannot see, nothing else.
import { describe, expect, it, vi } from 'vitest'
import { registerBookHandlers } from '../../src/main/book'
import { registerExportHandlers } from '../../src/main/export'
import { registerMenuHandlers } from '../../src/main/menu'
import { registerSearchHandlers } from '../../src/main/search'
import { registerSettingsHandlers } from '../../src/main/settings'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

await import('../../src/preload/index')
registerBookHandlers()
registerExportHandlers()
registerSearchHandlers()
registerSettingsHandlers()
registerMenuHandlers()

type Methods = Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>>
const api = electron.exposed.api as Methods

describe('preload API', () => {
  it('exposes only `api`, with exactly these methods', () => {
    expect(Object.keys(electron.exposed)).toEqual(['api'])
    const shape = Object.fromEntries(
      Object.entries(api).map(([group, m]) => [group, Object.keys(m)])
    )
    expect(shape).toEqual({
      book: [
        'startup',
        'create',
        'open',
        'openRecent',
        'recentInfo',
        'removeRecent',
        'trash',
        'readChapter',
        'writeChapter',
        'renameChapter',
        'addChapter',
        'setChapters',
        'setFont',
        'setLang',
        'readNote',
        'writeNote',
        'replaceChapters',
        'listSnapshots',
        'readSnapshot',
        'createSnapshot',
        'restoreSnapshot',
        'removeSnapshot',
        'importChapters',
        'readPlan',
        'writePlan',
        'readCompile',
        'writeCompile',
        'resetCompile',
        'readReferences',
        'writeReferences'
      ],
      compile: ['presets', 'savePreset', 'removePreset', 'importPreset', 'exportPreset'],
      import: ['choose'],
      export: ['choose', 'pdf', 'docx', 'epub'],
      search: ['query', 'rebuild'],
      menu: ['setState', 'popup', 'click', 'onCommand'],
      settings: ['get', 'set']
    })
    for (const methods of Object.values(api)) {
      for (const method of Object.values(methods)) expect(typeof method).toBe('function')
    }
  })

  it('calls one channel per method, each answered by main, and main answers no other', async () => {
    const called: string[] = []
    for (const [group, methods] of Object.entries(api)) {
      for (const [name, method] of Object.entries(methods)) {
        // The one subscription, tested below.
        if (name === 'onCommand') continue
        electron.rendererInvoke.mockClear()
        await method('arg', 2)
        expect(electron.rendererInvoke, `${group}.${name}`).toHaveBeenCalledTimes(1)
        const [channel, ...args] = electron.rendererInvoke.mock.calls[0]
        // Arguments pass through unchanged.
        expect(args).toEqual(['arg', 2])
        expect(channel.startsWith(`${group}:`), channel).toBe(true)
        called.push(channel)
      }
    }
    expect(new Set(called).size).toBe(called.length)
    expect([...called].sort()).toEqual([...electron.handlers.keys()].sort())
  })
})

describe('menu commands', () => {
  it('passes on known commands with a plain value only, until unsubscribed', () => {
    const run = vi.fn()
    const stop = (api.menu.onCommand as unknown as (run: unknown) => () => void)(run)
    const deliver = electron.listeners.get('command')!
    deliver({}, { id: 'file.save' })
    deliver({}, { id: 'navigate.goto', arg: 3 })
    deliver({}, { id: 'file.openRecent', arg: '/books/a' })
    for (const bad of [null, {}, { id: 'eval' }, { id: 'file.save', arg: {} }, 'file.save']) {
      deliver({}, bad)
    }
    expect(run.mock.calls).toEqual([
      [{ id: 'file.save', arg: undefined }],
      [{ id: 'navigate.goto', arg: 3 }],
      [{ id: 'file.openRecent', arg: '/books/a' }]
    ])
    stop()
    expect(electron.listeners.has('command')).toBe(false)
  })
})
