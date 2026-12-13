import { describe, expect, it } from 'vitest'
import { compileDefaults, type Format } from '../../../shared/compile'
import { formatNumber, type Part, planPages } from './pages'

const format = (change: (f: Format) => void = () => {}): Format => {
  const f = structuredClone(compileDefaults.format)
  change(f)
  return f
}

const part = (values: Partial<Part>): Part => ({
  section: 'main',
  title: 'One',
  pages: 1,
  numbered: true,
  oddStart: false,
  ...values
})

// Each page as "label/role/layout", "-" for a hidden number.
const summary = (parts: Part[], f = format()): string[] =>
  planPages(parts, f).pages.map(
    (page) => `${page.hidden ? '-' : page.label}/${page.role}/${page.layout}`
  )

describe('formatNumber', () => {
  it('writes page numbers in each style', () => {
    expect([1, 4, 9, 14, 40, 90, 400, 1994].map((n) => formatNumber(n, 'lower-roman'))).toEqual([
      'i',
      'iv',
      'ix',
      'xiv',
      'xl',
      'xc',
      'cd',
      'mcmxciv'
    ])
    expect(formatNumber(2024, 'upper-roman')).toBe('MMXXIV')
    expect(formatNumber(1234, 'arabic')).toBe('1234')
    expect(formatNumber(1234, 'urdu')).toBe('۱۲۳۴')
    // Roman numerals stop at 3999.
    expect(formatNumber(4000, 'upper-roman')).toBe('4000')
  })
})

describe('planPages', () => {
  it('numbers continuously, from the first part’s opening to its body pages', () => {
    expect(summary([part({ pages: 2 }), part({ title: 'Two', pages: 1 })])).toEqual([
      '1/opening/opening',
      '2/body/body',
      '3/opening/opening'
    ])
  })

  it('starts at a chosen number', () => {
    const f = format((f) => (f.sections.main.start = 7))
    expect(summary([part({ pages: 2 })], f)).toEqual(['7/opening/opening', '8/body/body'])
  })

  it('switches from roman front matter to arabic numbers that restart at 1', () => {
    const plan = planPages(
      [part({ section: 'front', title: 'Preface', pages: 2 }), part({ pages: 2 })],
      format()
    )
    expect(plan.pages.map((p) => `${p.section}:${p.label}`)).toEqual([
      'front:i',
      'front:ii',
      'main:1',
      'main:2'
    ])
    // {pages} is the last number of the page's own section.
    expect(plan.pages.map((p) => p.last)).toEqual(['ii', 'ii', '2', '2'])
  })

  it('goes on from the section before when a section does not restart', () => {
    const plan = planPages(
      [part({ pages: 2 }), part({ section: 'back', title: 'Appendix', pages: 1 })],
      format()
    )
    expect(plan.pages.map((p) => p.label)).toEqual(['1', '2', '3'])
  })

  it('hides the numbers of a part that is not numbered, but still counts its pages', () => {
    expect(
      summary([part({ section: 'front', numbered: false }), part({ section: 'front' })])
    ).toEqual(['-/opening/opening', 'ii/opening/opening'])
  })

  it('puts a blank page before a part that must start on an odd page', () => {
    const plan = planPages(
      [
        part({ pages: 1 }),
        part({ title: 'Two', pages: 2, oddStart: true }),
        part({ title: 'Three', oddStart: true })
      ],
      format()
    )
    expect(plan.pages.map((p) => `${p.label}${p.odd ? 'o' : 'e'}/${p.role}/${p.part}`)).toEqual([
      '1o/opening/0',
      '2e/blank/1',
      '3o/opening/1',
      '4e/body/1',
      '5o/opening/2'
    ])
    expect(plan.pages[1].layout).toBe('blank')
    expect(plan.blanks).toBe(1)
  })

  it('counts odd pages over the whole book, so a restart does not move a chapter', () => {
    const plan = planPages(
      [part({ section: 'front', pages: 1 }), part({ pages: 1, oddStart: true })],
      format()
    )
    // Page 2 of the book is even: a blank, numbered with the front matter.
    expect(plan.pages.map((p) => `${p.section}:${p.label}:${p.role}`)).toEqual([
      'front:i:opening',
      'front:ii:blank',
      'main:1:opening'
    ])
  })

  it('uses the layouts each section names for its roles', () => {
    const f = format((f) => {
      f.layouts.push({ id: 'front', name: 'Front', basedOn: '', hidden: [], frames: [] })
      f.sections.front.opening = 'front'
      f.sections.front.body = 'front'
    })
    expect(summary([part({ section: 'front', pages: 2 }), part({})], f)).toEqual([
      'i/opening/front',
      'ii/body/front',
      '1/opening/opening'
    ])
  })

  it('gives one page of a chapter another layout, and reports an override with no page', () => {
    const f = format((f) => {
      f.overrides = [
        { chapter: 5, page: 2, layout: 'blank' },
        { chapter: 5, page: 9, layout: 'blank' },
        { chapter: 8, page: 1, layout: 'blank' }
      ]
    })
    const plan = planPages([part({ chapter: 5, pages: 3 })], f)
    expect(plan.pages.map((p) => p.layout)).toEqual(['opening', 'blank', 'body'])
    expect(plan.warnings).toEqual([
      { code: 'override', chapter: 5, page: 9 },
      { code: 'override', chapter: 8, page: 1 }
    ])
  })

  it('warns when two sections give the same page numbers in the same style', () => {
    const f = format((f) => {
      f.sections.front.style = 'arabic'
    })
    const plan = planPages([part({ section: 'front' }), part({})], f)
    expect(plan.warnings).toEqual([{ code: 'sameNumbers', section: 'main', page: 1 }])
    expect(planPages([part({ section: 'front' }), part({})], format()).warnings).toEqual([])
  })

  it('has no pages for no parts', () => {
    expect(planPages([], format())).toEqual({ pages: [], warnings: [], blanks: 0 })
  })
})
