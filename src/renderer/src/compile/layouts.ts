// Where frames and the text area sit on a page, what a frame's fields say, and snapping while
// a frame is dragged. Lengths in millimetres; pure, so it is tested without a page.
import { FIELD, type Format, type Frame } from '../../../shared/compile'
import type { Dir } from '../../../shared/types'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

type Page = Pick<Format['page'], 'width' | 'height' | 'facing'>

// The binding is on the left of an odd page in a left-to-right book, on its right in a
// right-to-left one, and swaps on even pages. Without facing pages, inside is the left.
const insideIsLeft = (page: Page, odd: boolean, dir: Dir): boolean =>
  !page.facing || odd === (dir === 'ltr')

export function frameBox(frame: Frame, page: Page, odd: boolean, dir: Dir): Box {
  const { x, y, w, h } = frame
  const fromLeft = { left: x, right: page.width - x - w, center: (page.width - w) / 2 + x }
  const left = insideIsLeft(page, odd, dir)
  const anchor =
    frame.anchorX === 'inside'
      ? left
        ? 'left'
        : 'right'
      : frame.anchorX === 'outside'
        ? left
          ? 'right'
          : 'left'
        : frame.anchorX
  return {
    left: fromLeft[anchor],
    top: frame.anchorY === 'top' ? y : page.height - y - h,
    width: w,
    height: h
  }
}

// The frame's x and y for a box on the page: frameBox the other way round, for dragging.
export function fromBox(
  frame: Frame,
  box: Box,
  page: Page,
  odd: boolean,
  dir: Dir
): Pick<Frame, 'x' | 'y' | 'w' | 'h'> {
  const left = insideIsLeft(page, odd, dir)
  const side =
    frame.anchorX === 'inside'
      ? left
        ? 'left'
        : 'right'
      : frame.anchorX === 'outside'
        ? left
          ? 'right'
          : 'left'
        : frame.anchorX
  const x = {
    left: box.left,
    right: page.width - box.left - box.width,
    center: box.left - (page.width - box.width) / 2
  }[side]
  const y = frame.anchorY === 'top' ? box.top : page.height - box.top - box.height
  return { x, y, w: box.width, h: box.height }
}

export function contentBox(
  page: Page,
  margins: Format['page']['margins'],
  odd: boolean,
  dir: Dir
): Box {
  const inner = margins.inside + margins.gutter
  const left = insideIsLeft(page, odd, dir) ? inner : margins.outside
  return {
    left,
    top: margins.top,
    width: page.width - inner - margins.outside,
    height: page.height - margins.top - margins.bottom
  }
}

export function physicalAlign(
  align: Frame['align'],
  page: Page,
  odd: boolean,
  dir: Dir
): 'left' | 'center' | 'right' {
  if (align !== 'inside' && align !== 'outside') return align
  return (align === 'inside') === insideIsLeft(page, odd, dir) ? 'left' : 'right'
}

// The text with its fields filled; `missing` names fields that have no value here.
export function fillFields(
  text: string,
  values: Partial<Record<string, string>>
): { text: string; missing: string[] } {
  const missing: string[] = []
  const filled = text.replace(FIELD, (_, name: string) => {
    const value = values[name] ?? ''
    if (!value) missing.push(name)
    return value
  })
  return { text: filled, missing }
}

// Moves a span [value, value + size] so its start, middle or end lands on the nearest guide
// within `reach`; `guide` is the one used, to draw it.
export function snap(
  value: number,
  size: number,
  guides: number[],
  reach: number
): { value: number; guide: number | null } {
  let best = { value, guide: null as number | null, distance: reach }
  for (const guide of guides) {
    for (const offset of [0, size / 2, size]) {
      const distance = Math.abs(value + offset - guide)
      if (distance <= best.distance) best = { value: guide - offset, guide, distance }
    }
  }
  return { value: best.value, guide: best.guide }
}

export type Unit = 'mm' | 'in' | 'pt'
const PER_MM: Record<Unit, number> = { mm: 1, in: 1 / 25.4, pt: 72 / 25.4 }

// For showing a length; rounded so a field never shows 24.999999.
export const toUnit = (mm: number, unit: Unit): number => Math.round(mm * PER_MM[unit] * 100) / 100
export const fromUnit = (value: number, unit: Unit): number => value / PER_MM[unit]

// An id not taken yet: the prefix and the next free number.
export function freshId(prefix: string, taken: { id: string }[]): string {
  let n = taken.length + 1
  while (taken.some((each) => each.id === `${prefix}-${n}`)) n++
  return `${prefix}-${n}`
}
