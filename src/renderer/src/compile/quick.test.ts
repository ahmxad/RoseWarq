import { describe, expect, it } from 'vitest'
import { compileDefaults, type Format, type Layout, presets } from '../../../shared/compile'
import {
  headsChoice,
  numberPosition,
  numbersOnOpenings,
  placeNumber,
  setHeads,
  setNumbersOnOpenings
} from './quick'

const fresh = (format = compileDefaults.format): Format => structuredClone(format)
const body = (format: Format): Layout => format.layouts.find((l) => l.id === 'body')!

describe('page number position', () => {
  it('reads the position of the body layout’s page number', () => {
    expect(numberPosition(fresh())).toBe('bottom-center')
    expect(numberPosition(fresh(presets[1].format))).toBe('bottom-outside')
    expect(numberPosition(fresh(presets[4].format))).toBe('custom')
  })

  it('moves the page number, or takes it away and brings it back', () => {
    const format = fresh()
    placeNumber(format, 'top-outside')
    expect(numberPosition(format)).toBe('top-outside')
    const folio = body(format).frames.find((f) => f.id === 'folio')!
    expect([folio.anchorX, folio.anchorY, folio.align]).toEqual(['outside', 'top', 'outside'])
    placeNumber(format, 'none')
    expect(numberPosition(format)).toBe('none')
    expect(body(format).frames.some((f) => f.id === 'folio')).toBe(false)
    placeNumber(format, 'bottom-inside')
    expect(numberPosition(format)).toBe('bottom-inside')
  })
})

describe('running heads', () => {
  it('reads and sets the running heads, hidden on chapter openings', () => {
    const format = fresh()
    expect(headsChoice(format)).toBe('none')
    for (const choice of ['book-chapter', 'author-book', 'chapter', 'none'] as const) {
      setHeads(format, choice)
      expect(headsChoice(format)).toBe(choice)
    }
    setHeads(format, 'book-chapter')
    expect(format.layouts.find((l) => l.id === 'opening')!.hidden).toEqual([
      'head',
      'head-even',
      'head-odd'
    ])
    expect(headsChoice(fresh(presets[1].format))).toBe('book-chapter')
    const custom = fresh(presets[1].format)
    body(custom).frames.find((f) => f.id === 'head-odd')!.text = 'My head'
    expect(headsChoice(custom)).toBe('custom')
  })
})

describe('numbers on chapter openings', () => {
  it('hides or shows the page number on opening pages only', () => {
    const format = fresh()
    expect(numbersOnOpenings(format)).toBe(true)
    setNumbersOnOpenings(format, false)
    expect(numbersOnOpenings(format)).toBe(false)
    setNumbersOnOpenings(format, false)
    expect(format.layouts.find((l) => l.id === 'opening')!.hidden).toEqual(['folio'])
    setNumbersOnOpenings(format, true)
    expect(numbersOnOpenings(format)).toBe(true)
  })
})
