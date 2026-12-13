import { describe, expect, it } from 'vitest'
import { type Box, dropIndex, moved } from './drop'

// Five cards, three to a row, 100 wide with gaps of 20: as drawn left to right, or right to left.
const grid = (rtl: boolean): Box[] =>
  [0, 1, 2, 3, 4].map((index) => {
    const column = index % 3
    return {
      left: rtl ? 240 - column * 120 : column * 120,
      top: Math.floor(index / 3) * 200,
      width: 100,
      height: 180
    }
  })

describe('dropIndex', () => {
  it('goes before the card whose first half is under the pointer, left to right', () => {
    const boxes = grid(false)
    expect(dropIndex(boxes, 10, 90, false)).toBe(0)
    expect(dropIndex(boxes, 90, 90, false)).toBe(1)
    expect(dropIndex(boxes, 130, 90, false)).toBe(1)
    expect(dropIndex(boxes, 330, 90, false)).toBe(3)
    // The second row, then past its last card: the end of the book.
    expect(dropIndex(boxes, 10, 290, false)).toBe(3)
    expect(dropIndex(boxes, 200, 290, false)).toBe(5)
    expect(dropIndex(boxes, 500, 290, false)).toBe(5)
  })

  it('reads the same places from the right in a right-to-left layout', () => {
    const boxes = grid(true)
    // Card 0 is at the right: its right half comes first.
    expect(dropIndex(boxes, 330, 90, true)).toBe(0)
    expect(dropIndex(boxes, 250, 90, true)).toBe(1)
    expect(dropIndex(boxes, 10, 90, true)).toBe(3)
    expect(dropIndex(boxes, 330, 290, true)).toBe(3)
    expect(dropIndex(boxes, 0, 290, true)).toBe(5)
  })

  it('takes the nearest row above, below and between the rows', () => {
    const boxes = grid(false)
    expect(dropIndex(boxes, 10, -50, false)).toBe(0)
    expect(dropIndex(boxes, 10, 189, false)).toBe(0)
    expect(dropIndex(boxes, 10, 191 + 10, false)).toBe(3)
    expect(dropIndex(boxes, 500, 900, false)).toBe(5)
    expect(dropIndex([], 0, 0, false)).toBe(0)
  })
})

describe('moved', () => {
  it('puts the item before the one that was at the drop place', () => {
    const order = [1, 2, 3, 4]
    expect(moved(order, 0, 2)).toEqual([2, 1, 3, 4])
    expect(moved(order, 0, 4)).toEqual([2, 3, 4, 1])
    expect(moved(order, 3, 0)).toEqual([4, 1, 2, 3])
    expect(moved(order, 2, 1)).toEqual([1, 3, 2, 4])
    // Before itself or the next one: no change.
    expect(moved(order, 1, 1)).toEqual(order)
    expect(moved(order, 1, 2)).toEqual(order)
  })
})
