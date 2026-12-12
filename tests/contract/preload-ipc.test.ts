// The preload is the renderer's only way out. Its methods and the channels main answers must be
// the same set: no method without a handler, no handler the renderer cannot see, nothing else.
import { describe, expect, it, vi } from 'vitest'
import { registerBookHandlers } from '../../src/main/book'
import { registerExportHandlers } from '../../src/main/export'
import { registerSearchHandlers } from '../../src/main/search'
import { registerSettingsHandlers } from '../../src/main/settings'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

await import('../../src/preload/index')
registerBookHandlers()
registerExportHandlers()
registerSearchHandlers()
registerSettingsHandlers()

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
        'readChapter',
        'writeChapter',
        'renameChapter',
        'addChapter',
        'setChapters',
        'setFont'
      ],
      export: ['choose', 'pdf', 'docx', 'epub'],
      search: ['query', 'rebuild'],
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
