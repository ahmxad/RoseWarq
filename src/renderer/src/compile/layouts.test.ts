import { describe, expect, it } from 'vitest'
import { compileDefaults, type Frame } from '../../../shared/compile'
import {
  contentBox,
  fillFields,
  frameBox,
  freshId,
  fromBox,
  fromUnit,
  physicalAlign,
  snap,
  toUnit
} from './layouts'

const base = compileDefaults.format.layouts[0].frames[0]
const frame = (values: Partial<Frame>): Frame => ({ ...base, ...values })
const page = { width: 150, height: 200, facing: true }
const margins = { top: 10, bottom: 20, inside: 25, outside: 15, gutter: 5 }

describe('frameBox', () => {
  it('places a frame from the left, right, centre, top and bottom edges', () => {
    const f = { w: 40, h: 10, x: 5, y: 8 }
    const at = (anchorX: Frame['anchorX'], anchorY: Frame['anchorY']): number[] => {
      const box = frameBox(frame({ ...f, anchorX, anchorY }), page, true, 'ltr')
      return [box.left, box.top]
    }
    expect(at('left', 'top')).toEqual([5, 8])
    expect(at('right', 'top')).toEqual([105, 8])
    expect(at('center', 'bottom')).toEqual([60, 182])
  })

  it('mirrors inside and outside frames on facing pages, by the book’s direction', () => {
    const f = frame({ anchorX: 'outside', x: 10, w: 30 })
    // Left to right: odd pages bind on the left, so outside is the right edge.
    expect(frameBox(f, page, true, 'ltr').left).toBe(110)
    expect(frameBox(f, page, false, 'ltr').left).toBe(10)
    // Right to left: odd pages bind on the right.
    expect(frameBox(f, page, true, 'rtl').left).toBe(10)
    expect(frameBox(f, page, false, 'rtl').left).toBe(110)
    // Without facing pages, inside is always the left.
    const single = { ...page, facing: false }
    expect(frameBox(f, single, false, 'rtl').left).toBe(110)
    expect(frameBox(frame({ anchorX: 'inside', x: 10, w: 30 }), single, true, 'rtl').left).toBe(10)
  })
})

describe('fromBox', () => {
  it('gives back the x and y that put a frame at a moved box, from any anchor and side', () => {
    for (const anchorX of ['left', 'right', 'center', 'inside', 'outside'] as const) {
      for (const anchorY of ['top', 'bottom'] as const) {
        for (const odd of [true, false]) {
          const f = frame({ anchorX, anchorY, x: 7, y: 9, w: 33, h: 12 })
          const box = frameBox(f, page, odd, 'rtl')
          const moved = { left: box.left + 4, top: box.top - 2, width: 40, height: 10 }
          const placed = { ...f, ...fromBox(f, moved, page, odd, 'rtl') }
          expect(frameBox(placed, page, odd, 'rtl'), `${anchorX} ${anchorY} ${odd}`).toEqual(moved)
        }
      }
    }
  })
})

describe('contentBox', () => {
  it('puts the gutter on the inside and mirrors on facing pages', () => {
    expect(contentBox(page, margins, true, 'ltr')).toEqual({
      left: 30,
      top: 10,
      width: 105,
      height: 170
    })
    expect(contentBox(page, margins, false, 'ltr').left).toBe(15)
    expect(contentBox(page, margins, true, 'rtl').left).toBe(15)
    expect(contentBox({ ...page, facing: false }, margins, false, 'ltr').left).toBe(30)
  })
})

describe('physicalAlign', () => {
  it('turns inside and outside into left or right', () => {
    expect(physicalAlign('outside', page, true, 'ltr')).toBe('right')
    expect(physicalAlign('inside', page, true, 'ltr')).toBe('left')
    expect(physicalAlign('outside', page, true, 'rtl')).toBe('left')
    expect(physicalAlign('center', page, true, 'rtl')).toBe('center')
  })
})

describe('fillFields', () => {
  const values = { page: '۱۲', pages: '۲۴۰', book: 'کتاب', author: '', chapter: 'Ch' }

  it('fills fields and names the ones without a value', () => {
    expect(fillFields('{page} of {pages} — {book}', values)).toEqual({
      text: '۱۲ of ۲۴۰ — کتاب',
      missing: []
    })
    expect(fillFields('{author}, {date} {unknown}', values)).toEqual({
      text: ',  {unknown}',
      missing: ['author', 'date']
    })
  })
})

describe('snap', () => {
  it('moves an edge or the middle onto a guide within reach, else leaves the value', () => {
    // Left edge 11 is 1 from the guide at 10.
    expect(snap(11, 20, [10, 100], 2)).toEqual({ value: 10, guide: 10 })
    // Right edge 98 + 0 → 100.
    expect(snap(79, 20, [10, 100], 2)).toEqual({ value: 80, guide: 100 })
    // Middle 51 → 50.
    expect(snap(41, 20, [50], 2)).toEqual({ value: 40, guide: 50 })
    expect(snap(30, 20, [10, 100], 2)).toEqual({ value: 30, guide: null })
  })
})

describe('units', () => {
  it('converts millimetres to inches and points and back', () => {
    expect(toUnit(25.4, 'in')).toBe(1)
    expect(toUnit(25.4, 'pt')).toBe(72)
    expect(toUnit(12.34, 'mm')).toBe(12.34)
    expect(fromUnit(1, 'in')).toBe(25.4)
    expect(fromUnit(72, 'pt')).toBeCloseTo(25.4)
  })
})

describe('fresh ids', () => {
  it('gives the next number not taken', () => {
    expect(freshId('frame', [])).toBe('frame-1')
    expect(freshId('frame', [{ id: 'folio' }, { id: 'frame-2' }])).toBe('frame-3')
  })
})
