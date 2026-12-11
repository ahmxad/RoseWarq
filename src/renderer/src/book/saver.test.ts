import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSaver } from './saver'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createSaver', () => {
  it('writes the latest change one second after typing stops', async () => {
    const written: string[] = []
    const saver = createSaver(() => {})
    const edit = (text: string): void => saver.edit(async () => void written.push(text))
    edit('a')
    await vi.advanceTimersByTimeAsync(900)
    edit('ab')
    await vi.advanceTimersByTimeAsync(900)
    expect(written).toEqual([])
    await vi.advanceTimersByTimeAsync(100)
    expect(written).toEqual(['ab'])
    expect(saver.pending()).toBe(false)
  })

  it('still writes while typing never stops', async () => {
    let writes = 0
    const saver = createSaver(() => {})
    for (let i = 0; i < 25; i++) {
      saver.edit(async () => void writes++)
      await vi.advanceTimersByTimeAsync(500)
    }
    expect(writes).toBe(1)
  })

  it('keeps a failed change for the next try', async () => {
    let fail = true
    const saver = createSaver(() => {})
    saver.edit(async () => {
      if (fail) throw new Error('disk full')
    })
    expect(await saver.flush()).toBe(false)
    expect(saver.pending()).toBe(true)
    fail = false
    expect(await saver.flush()).toBe(true)
    expect(saver.pending()).toBe(false)
  })
})
