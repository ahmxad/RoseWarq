import { describe, expect, it } from 'vitest'
import { isPlan, planEntries, planEntry, planOf, SYNOPSIS_MAX } from './plan'

describe('chapter plans', () => {
  it('reads a field another program got wrong as its default', () => {
    expect(planOf({ synopsis: 'خلاصہ', status: 'done' })).toEqual({
      synopsis: 'خلاصہ',
      status: 'done'
    })
    for (const raw of [null, 1, 'x', [], {}, { synopsis: 3, status: 'Done' }]) {
      expect(planOf(raw), JSON.stringify(raw)).toEqual({ synopsis: '', status: null })
    }
    expect(planOf({ synopsis: 'x'.repeat(SYNOPSIS_MAX + 5) }).synopsis).toHaveLength(SYNOPSIS_MAX)
  })

  it('accepts only a whole, valid plan from the page', () => {
    expect(isPlan({ synopsis: '', status: null })).toBe(true)
    expect(isPlan({ synopsis: 'a\nb', status: 'revising' })).toBe(true)
    expect(isPlan({ synopsis: 'x'.repeat(SYNOPSIS_MAX), status: null })).toBe(true)
    for (const bad of [
      null,
      'x',
      { synopsis: 'x' },
      { synopsis: 1, status: null },
      { synopsis: 'x', status: 'finished' },
      { synopsis: 'x'.repeat(SYNOPSIS_MAX + 1), status: null }
    ]) {
      expect(isPlan(bad), JSON.stringify(bad)?.slice(0, 40)).toBe(false)
    }
  })

  it('writes only the fields that are set', () => {
    expect(planEntry({ synopsis: '', status: null })).toEqual({})
    expect(planEntry({ synopsis: 's', status: null })).toEqual({ synopsis: 's' })
    expect(planEntry({ synopsis: '', status: 'planned' })).toEqual({ status: 'planned' })
  })

  it('refuses a file it could not write back unchanged', () => {
    expect(planEntries('\uFEFF{"formatVersion":1,"chapters":{"2":{"status":"done"}}}')).toEqual({
      2: { status: 'done' }
    })
    expect(() => planEntries('{"formatVersion":1,"chap')).toThrow('not valid JSON')
    expect(() => planEntries('{"formatVersion":2,"chapters":{}}')).toThrow('formatVersion')
    expect(() => planEntries('null')).toThrow('formatVersion')
    expect(() => planEntries('{"formatVersion":1,"chapters":[]}')).toThrow('"chapters"')
  })
})
