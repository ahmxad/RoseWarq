import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import type { Reference, ReferenceFile } from '../../../shared/references'
import type { Api } from '../../../shared/types'
import { createReferenceStore, type ReferenceState } from './store'

const amina: Reference = {
  id: 'amina',
  kind: 'character',
  name: 'Amina',
  aliases: [],
  links: [{ chapter: 1 }, { chapter: 1, scene: 'gone' }]
}
const onDisk: ReferenceFile = { formatVersion: 1, references: [amina] }

// main's handlers as the page sees them: the file on disk and its time, which a write must name.
interface FakeApi {
  // null: no file yet.
  disk: { mtime: number | null }
  written: [ReferenceFile, number | null][]
  readReferences: Mock<Api['book']['readReferences']>
  writeReferences: Mock<Api['book']['writeReferences']>
}

function fakeApi(): FakeApi {
  const disk: FakeApi['disk'] = { mtime: 5 }
  const written: [ReferenceFile, number | null][] = []
  return {
    disk,
    written,
    readReferences: vi.fn<Api['book']['readReferences']>(async () => ({
      file: onDisk,
      mtime: disk.mtime
    })),
    writeReferences: vi.fn<Api['book']['writeReferences']>(async (file, since) => {
      if (since !== disk.mtime) throw new Error('notes/references.json changed on disk')
      written.push([file, since])
      return (disk.mtime = (disk.mtime ?? 0) + 1)
    })
  }
}

const rename = (name: string) => (file: ReferenceFile) => ({
  ...file,
  references: file.references.map((each) => ({ ...each, name }))
})

let api: FakeApi
let state: ReferenceState
const create = (): ReturnType<typeof createReferenceStore> =>
  createReferenceStore(api, (next) => (state = next))
// The saver reports "saved" after the queue is empty, on the next turn.
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve))

beforeEach(() => {
  api = fakeApi()
})
// A store's last report must not land in the next test's state.
afterEach(settled)

describe('the references store', () => {
  it('reads the file, then writes each change at once over the time it read', async () => {
    const store = create()
    await store.load()
    expect(state).toEqual({ file: onDisk, error: '', save: 'saved', conflict: false })
    store.change(rename('Amna'))
    expect(state.save).toBe('saving')
    await store.flush()
    await settled()
    expect(api.written).toEqual([[rename('Amna')(onDisk), 5]])
    expect([state.save, store.pending()]).toEqual(['saved', false])
    // The next write follows on from the time of the last one.
    store.change(rename('Amina'))
    await store.flush()
    expect(api.written[1][1]).toBe(6)
  })

  it('drops the links of scenes no longer in the book when the book opens', async () => {
    const store = create()
    await store.load({ 1: [{ id: 'here', title: '' }] })
    expect(state.file.references[0].links).toEqual([{ chapter: 1 }])
    // Not written until the next change.
    expect(api.written).toEqual([])
  })

  it('saves a name after a pause in typing, once, and Discard lets it go', async () => {
    const store = create()
    await store.load()
    store.change(rename('A'), false)
    store.change(rename('Am'), false)
    expect(store.pending()).toBe(true)
    await store.flush()
    expect(api.written.map(([file]) => file.references[0].name)).toEqual(['Am'])

    store.change(rename('Amn'), false)
    store.discard()
    expect(store.pending()).toBe(false)
    await store.flush()
    expect(api.written).toHaveLength(1)
  })

  it('keeps a change that failed to save unsaved, and writes it on the next try', async () => {
    const store = create()
    await store.load()
    api.writeReferences.mockRejectedValueOnce(new Error('Disk full'))
    store.change(rename('Amna'), false)
    expect(await store.flush()).toBe(false)
    expect([state.save, state.conflict, store.pending()]).toEqual(['failed', false, true])
    expect(await store.flush()).toBe(true)
    expect(api.written).toEqual([[rename('Amna')(onDisk), 5]])
  })

  it('reports a file another program changed as a conflict; Keep mine writes over it', async () => {
    const store = create()
    await store.load()
    api.disk.mtime = 40
    store.change(rename('Amna'))
    expect(await store.flush()).toBe(false)
    expect([state.save, state.conflict]).toEqual(['failed', true])
    store.keepMine()
    expect(state.conflict).toBe(false)
    expect(await store.flush()).toBe(true)
    expect(api.written).toEqual([[rename('Amna')(onDisk), 40]])
  })

  it('says saved once Keep mine has written a typed name that met a conflict', async () => {
    vi.useFakeTimers()
    try {
      const store = create()
      await store.load()
      api.disk.mtime = 40
      store.change(rename('Amna'), false)
      await vi.advanceTimersByTimeAsync(1000)
      expect([state.save, state.conflict]).toEqual(['failed', true])
      store.keepMine()
      await vi.advanceTimersByTimeAsync(0)
      expect(api.written).toEqual([[rename('Amna')(onDisk), 40]])
      expect([state.save, store.pending()]).toEqual(['saved', false])
    } finally {
      vi.useRealTimers()
    }
  })

  it('saves a name typed while an earlier one is being written', async () => {
    vi.useFakeTimers()
    try {
      const store = create()
      await store.load()
      let finish = (): void => undefined
      api.writeReferences.mockImplementationOnce(
        () => new Promise((resolve) => (finish = () => resolve((api.disk.mtime = 6))))
      )
      store.change(rename('A'), false)
      await vi.advanceTimersByTimeAsync(1000)
      store.change(rename('Am'), false)
      finish()
      await vi.advanceTimersByTimeAsync(1001)
      expect(api.written).toEqual([[rename('Am')(onDisk), 6]])
      expect([state.save, store.pending()]).toEqual(['saved', false])
    } finally {
      vi.useRealTimers()
    }
  })

  it('reloads from disk, dropping what was not saved and the conflict', async () => {
    const store = create()
    await store.load()
    store.change(rename('Amna'), false)
    await store.load()
    expect(state).toEqual({ file: onDisk, error: '', save: 'saved', conflict: false })
    expect(store.pending()).toBe(false)
  })

  it('never writes a file it could not read', async () => {
    const store = create()
    api.readReferences.mockRejectedValueOnce(new Error('not a reference list'))
    await store.load()
    expect(state.error).toBe('not a reference list')
    expect(state.file.references).toEqual([])
    store.change(rename('Amna'))
    await store.flush()
    expect(api.writeReferences).not.toHaveBeenCalled()
  })

  it('starts empty when the book has no references file yet', async () => {
    api.disk.mtime = null
    api.readReferences.mockResolvedValueOnce({ file: null, mtime: null })
    const store = create()
    await store.load()
    expect(state.file).toEqual({ formatVersion: 1, references: [] })
    store.change((file) => ({ ...file, references: [amina] }))
    await store.flush()
    expect(api.written[0][1]).toBeNull()
  })
})
