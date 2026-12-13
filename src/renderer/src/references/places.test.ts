import { describe, expect, it } from 'vitest'
import { strings } from '../strings'
import { placeName } from './places'

const outline = {
  chapters: [3, 1],
  titles: { 3: 'گاؤں', 1: '' },
  scenes: {
    3: [
      { id: 'a', title: '' },
      { id: 'b', title: 'Arrival' }
    ],
    1: []
  }
}

describe('placeName', () => {
  it('names a chapter and a scene by title, else by position, and gives null when gone', () => {
    const t = strings.en
    expect(placeName(t, outline, { chapter: 3 })).toBe('گاؤں')
    expect(placeName(t, outline, { chapter: 1 })).toBe('Chapter 2')
    expect(placeName(t, outline, { chapter: 3, scene: 'a' })).toBe('گاؤں › Scene 1')
    expect(placeName(t, outline, { chapter: 3, scene: 'b' })).toBe('گاؤں › Arrival')
    expect(placeName(t, outline, { chapter: 3, scene: 'gone' })).toBeNull()
    expect(placeName(t, outline, { chapter: 9 })).toBeNull()
  })
})
