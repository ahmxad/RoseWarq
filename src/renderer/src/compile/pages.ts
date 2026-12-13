// Which page is which: numbers, sections, odd and even, and the layout of every page, from how
// many pages each part fills. Pure, so the rules are tested without a page.
import type { Format, NumberStyle } from '../../../shared/compile'

export type SectionName = 'front' | 'main' | 'back'

// One unit that flows onto pages: a matter item or a chapter.
export interface Part {
  section: SectionName
  // The chapter id, for overrides; none for matter.
  chapter?: number
  // {chapter} on its pages.
  title: string
  // How many pages its text fills; at least 1.
  pages: number
  // false: its pages count but show no number.
  numbered: boolean
  // It must start on an odd (right-hand in a left-to-right book) page.
  oddStart: boolean
}

export interface PlannedPage {
  // Its place in the book, from 0.
  index: number
  // The part it shows (a blank page: the part after it) and which of its pages; -1 for a blank.
  part: number
  chunk: number
  role: 'opening' | 'body' | 'blank'
  // Counted over the whole book, whatever the numbering.
  odd: boolean
  section: SectionName
  number: number
  label: string
  // Frames with {page} are left off.
  hidden: boolean
  layout: string
  // {pages}: the last number of its section.
  last: string
  title: string
}

export type PlanWarning =
  | { code: 'override'; chapter: number; page: number }
  | { code: 'sameNumbers'; section: SectionName; page: number }

const ROMAN: [number, string][] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i']
]

const urdu = new Intl.NumberFormat('ur-u-nu-arabext', { useGrouping: false })

export function formatNumber(n: number, style: NumberStyle): string {
  if (style === 'urdu') return urdu.format(n)
  if (style === 'arabic' || n < 1 || n > 3999) return String(n)
  let left = n
  let text = ''
  for (const [value, letters] of ROMAN) {
    for (; left >= value; left -= value) text += letters
  }
  return style === 'upper-roman' ? text.toUpperCase() : text
}

export function planPages(
  parts: Part[],
  format: Format
): { pages: PlannedPage[]; warnings: PlanWarning[]; blanks: number } {
  const { sections, overrides } = format
  const pages: PlannedPage[] = []
  const warnings: PlanWarning[] = []
  const used = new Set<(typeof overrides)[number]>()
  let number = 0
  let blanks = 0

  const add = (page: Omit<PlannedPage, 'index' | 'odd' | 'number' | 'label' | 'last'>): void => {
    const previous = pages.at(-1)
    const rules = sections[page.section]
    if (previous?.section === page.section) number++
    else if (!previous || rules.restart) {
      const style = previous && sections[previous.section].style
      if (previous && style === rules.style && rules.start <= previous.number) {
        warnings.push({ code: 'sameNumbers', section: page.section, page: pages.length })
      }
      number = rules.start
    } else number++
    const index = pages.length
    pages.push({
      ...page,
      index,
      odd: index % 2 === 0,
      number,
      label: formatNumber(number, rules.style),
      last: ''
    })
  }

  parts.forEach((part, index) => {
    const rules = sections[part.section]
    if (part.oddStart && pages.length % 2 === 1) {
      const before = pages.at(-1)!
      blanks++
      add({
        part: index,
        chunk: -1,
        role: 'blank',
        section: before.section,
        hidden: true,
        layout: sections[before.section].blank,
        title: before.title
      })
    }
    for (let chunk = 0; chunk < Math.max(1, part.pages); chunk++) {
      const override = overrides.find(
        (each) => each.chapter === part.chapter && each.page === chunk + 1
      )
      if (override) used.add(override)
      add({
        part: index,
        chunk,
        role: chunk === 0 ? 'opening' : 'body',
        section: part.section,
        hidden: !part.numbered,
        layout: override?.layout ?? (chunk === 0 ? rules.opening : rules.body),
        title: part.title
      })
    }
  })

  // Each run of one section shows its last number as {pages}.
  for (let end = pages.length - 1; end >= 0;) {
    const { section, number } = pages[end]
    const last = formatNumber(number, sections[section].style)
    for (; end >= 0 && pages[end].section === section; end--) pages[end].last = last
  }
  for (const each of overrides) {
    if (!used.has(each)) warnings.push({ code: 'override', chapter: each.chapter, page: each.page })
  }
  return { pages, warnings, blanks }
}
