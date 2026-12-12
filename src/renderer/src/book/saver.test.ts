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

describe('createSaver ordering', () => {
  it('writes once, with the latest text, when two quick edits are flushed', async () => {
    const written: string[] = []
    const saver = createSaver(() => {})
    saver.edit(async () => void written.push('a'))
    saver.edit(async () => void written.push('ab'))
    expect(await saver.flush()).toBe(true)
    await vi.runAllTimersAsync()
    expect(written).toEqual(['ab'])
  })

  it('keeps an edit made during a write, and saves it next', async () => {
    const written: string[] = []
    let finish = (): void => {}
    const saver = createSaver(() => {})
    saver.edit(() => new Promise<void>((done) => (finish = () => done(void written.push('a')))))
    const first = saver.flush()
    await vi.advanceTimersByTimeAsync(0)
    saver.edit(async () => void written.push('ab'))
    finish()
    expect(await first).toBe(true)
    expect(saver.pending()).toBe(true)
    expect(await saver.flush()).toBe(true)
    expect(written).toEqual(['a', 'ab'])
    expect(saver.pending()).toBe(false)
  })

  it('runs tasks after earlier writes and reports each result', async () => {
    const order: string[] = []
    const results: unknown[] = []
    const saver = createSaver((error) => results.push(error))
    saver.edit(async () => void order.push('save'))
    const flushed = saver.flush()
    const task = saver.run(async () => {
      order.push('switch chapter')
      throw new Error('disk full')
    })
    expect(await flushed).toBe(true)
    expect(await task).toBe(false)
    expect(order).toEqual(['save', 'switch chapter'])
    expect(results).toEqual([null, new Error('disk full')])
  })

  it('forgets a discarded change and has nothing to flush', async () => {
    let writes = 0
    const saver = createSaver(() => {})
    saver.edit(async () => void writes++)
    saver.discard()
    expect(saver.pending()).toBe(false)
    expect(await saver.flush()).toBe(true)
    await vi.runAllTimersAsync()
    expect(writes).toBe(0)
  })
})
