import { describe, expect, it } from 'vitest'
import { net, progress, record, type Session } from './session'

describe('session words', () => {
  it('counts net words: writing 100 and deleting them again is nothing', () => {
    const session: Session = new Map()
    record(session, 1, 10_000)
    record(session, 1, 10_300)
    expect(net(session)).toBe(300)
    record(session, 1, 10_200)
    expect(net(session)).toBe(200)
    record(session, 1, 10_000)
    expect(net(session)).toBe(0)
  })

  it('adds up every chapter edited, also after switching away from one', () => {
    const session: Session = new Map()
    record(session, 1, 500)
    record(session, 1, 550)
    record(session, 2, 0)
    record(session, 2, 120)
    // Back to chapter 1: its first count stays.
    record(session, 1, 540)
    expect(net(session)).toBe(160)
  })

  it('takes the count before a change made outside the editor as the start', () => {
    const session: Session = new Map()
    record(session, 3, 90, 100)
    expect(net(session)).toBe(-10)
    record(session, 3, 95, 1000)
    expect(net(session)).toBe(-5)
  })

  it('reports progress toward a goal, never above 100 % or below 0 words left', () => {
    expect(progress(230, 500)).toEqual({ percent: 46, left: 270 })
    expect(progress(600, 500)).toEqual({ percent: 100, left: 0 })
    expect(progress(-20, 500)).toEqual({ percent: 0, left: 520 })
    expect(progress(10, 0)).toEqual({ percent: 0, left: 0 })
  })
})
