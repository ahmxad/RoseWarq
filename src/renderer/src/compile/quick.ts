// The simple choices of the Headers & numbers tab, read from and written to the frames of the
// main section's layouts: the page layouts stay the one place these live.
import { compileDefaults, type Format, type Frame, type Layout } from '../../../shared/compile'

export const numberPositions = [
  'none',
  'bottom-center',
  'bottom-outside',
  'bottom-inside',
  'top-center',
  'top-outside',
  'top-inside'
] as const
export type NumberPosition = (typeof numberPositions)[number] | 'custom'

export const headChoices = ['none', 'book-chapter', 'author-book', 'chapter'] as const
export type HeadChoice = (typeof headChoices)[number] | 'custom'

const HEADS = ['head', 'head-even', 'head-odd']

const layout = (format: Format, role: 'body' | 'opening'): Layout | undefined =>
  format.layouts.find((each) => each.id === format.sections.main[role])

const folio = (format: Format): Frame | undefined =>
  layout(format, 'body')?.frames.find((frame) => frame.id === 'folio')

export function numberPosition(format: Format): NumberPosition {
  const frame = folio(format)
  if (!frame) return 'none'
  const position = `${frame.anchorY}-${frame.anchorX}`
  return numberPositions.some((each) => each === position) &&
    frame.side === 'all' &&
    frame.align === frame.anchorX
    ? (position as NumberPosition)
    : 'custom'
}

export function placeNumber(format: Format, position: Exclude<NumberPosition, 'custom'>): void {
  const target = layout(format, 'body')
  if (!target) return
  const frames = target.frames.filter((frame) => frame.id !== 'folio')
  if (position !== 'none') {
    const [anchorY, anchorX] = position.split('-') as [
      Frame['anchorY'],
      'center' | 'inside' | 'outside'
    ]
    const { margins } = format.page
    const old = folio(format) ?? compileDefaults.format.layouts[0].frames[0]
    const h = old.h
    // In the middle of its margin, lined up with the text's edge.
    const y = Math.max(2, (anchorY === 'top' ? margins.top : margins.bottom) / 2 - h / 2)
    const x = { center: 0, inside: margins.inside + margins.gutter, outside: margins.outside }[
      anchorX
    ]
    frames.push({
      ...old,
      id: 'folio',
      anchorX,
      anchorY,
      align: anchorX,
      side: 'all',
      x,
      y,
      w: anchorX === 'center' ? 50 : 30
    })
  }
  target.frames = frames
}

const head = (id: string, text: string, side: Frame['side'], format: Format): Frame => {
  const base = folio(format) ?? compileDefaults.format.layouts[0].frames[0]
  const y = Math.max(2, format.page.margins.top / 2 - base.h / 2)
  return {
    ...base,
    id,
    name: id === 'head-even' ? 'Even head' : id === 'head-odd' ? 'Odd head' : 'Running head',
    text,
    side,
    anchorX: 'center',
    anchorY: 'top',
    align: 'center',
    x: 0,
    y,
    w: 100,
    italic: false
  }
}

const texts: Record<Exclude<HeadChoice, 'none' | 'custom' | 'chapter'>, [string, string]> = {
  'book-chapter': ['{book}', '{chapter}'],
  'author-book': ['{author}', '{book}']
}

export function headsChoice(format: Format): HeadChoice {
  const frames = layout(format, 'body')?.frames.filter((frame) => HEADS.includes(frame.id)) ?? []
  if (!frames.length) return 'none'
  const text = (id: string): string | undefined => frames.find((frame) => frame.id === id)?.text
  if (frames.length === 1 && text('head') === '{chapter}' && frames[0].side === 'all')
    return 'chapter'
  for (const [choice, [even, odd]] of Object.entries(texts)) {
    if (frames.length === 2 && text('head-even') === even && text('head-odd') === odd) {
      return choice as HeadChoice
    }
  }
  return 'custom'
}

export function setHeads(format: Format, choice: Exclude<HeadChoice, 'custom'>): void {
  const target = layout(format, 'body')
  const opening = layout(format, 'opening')
  if (!target) return
  const kept = target.frames.filter((frame) => !HEADS.includes(frame.id))
  const added =
    choice === 'none'
      ? []
      : choice === 'chapter'
        ? [head('head', '{chapter}', 'all', format)]
        : [
            head('head-even', texts[choice][0], 'even', format),
            head('head-odd', texts[choice][1], 'odd', format)
          ]
  target.frames = [...kept, ...added]
  // A chapter's first page has its title; a running head above it would say it twice.
  if (opening && opening !== target) {
    opening.hidden = [
      ...new Set([...opening.hidden.filter((id) => !HEADS.includes(id)), ...HEADS])
    ].sort()
  }
}

export const numbersOnOpenings = (format: Format): boolean =>
  !layout(format, 'opening')?.hidden.includes('folio')

export function setNumbersOnOpenings(format: Format, on: boolean): void {
  const opening = layout(format, 'opening')
  if (!opening) return
  opening.hidden = opening.hidden.filter((id) => id !== 'folio')
  if (!on) opening.hidden.push('folio')
}
