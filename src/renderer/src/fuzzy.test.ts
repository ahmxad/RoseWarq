import { describe, expect, it } from 'vitest'
import { fuzzyScore } from './fuzzy'

const rank = (query: string, texts: string[]): string[] =>
  texts
    .map((text) => [text, fuzzyScore(query, text)] as const)
    .filter(([, score]) => score !== null)
    .sort((a, b) => b[1]! - a[1]!)
    .map(([text]) => text)

describe('fuzzyScore', () => {
  it('needs every letter of the query, in order, ignoring case and spaces', () => {
    expect(fuzzyScore('rvr', 'The River')).not.toBeNull()
    expect(fuzzyScore('RIVER', 'the river')).not.toBeNull()
    expect(fuzzyScore('the riv', 'The River')).not.toBeNull()
    expect(fuzzyScore('rvx', 'The River')).toBeNull()
    expect(fuzzyScore('rrr', 'River')).toBeNull()
  })

  it('prefers letters in a row and at word starts, then shorter titles', () => {
    expect(rank('riv', ['Arrival', 'The River', 'River'])).toEqual([
      'River',
      'The River',
      'Arrival'
    ])
    expect(rank('nb', ['Northern Border', 'Unbound'])).toEqual(['Northern Border', 'Unbound'])
  })

  it('matches Urdu titles', () => {
    expect(rank('بارش', ['بارش کے بعد', 'پہلا باب', 'دھوپ اور بارش'])).toEqual([
      'بارش کے بعد',
      'دھوپ اور بارش'
    ])
    expect(fuzzyScore('بکب', 'بارش کے بعد')).not.toBeNull()
  })

  it('gives every text a score for an empty query', () => {
    expect(fuzzyScore('', 'x')).toBeCloseTo(0)
  })
})
