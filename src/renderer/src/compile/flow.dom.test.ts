import { afterEach, describe, expect, it } from 'vitest'
import { flow } from './flow'

const LINE = 24

// Text areas ten lines tall, laid out in the page like the compile's measuring page.
function newBox(lines = 10, lang = 'en'): () => HTMLElement {
  return () => {
    const box = document.createElement('div')
    box.lang = lang
    box.dir = lang === 'ur' ? 'rtl' : 'ltr'
    Object.assign(box.style, {
      width: '320px',
      height: `${lines * LINE}px`,
      font: `16px/${LINE}px "Lora Variable", "Noto Nastaliq Urdu"`
    })
    document.body.append(box)
    return box
  }
}

const nodes = (html: string): Element[] => {
  const source = document.createElement('div')
  source.innerHTML = html
  return [...source.children]
}

// `count` one-word lines, starting at `from`.
const lines = (from: number, count: number, word = 'line'): string =>
  Array.from({ length: count }, (_, i) => `${word}${from + i}`).join('<br>')

// Each box's lines of text, by the text of each line.
const linesOf = (box: Element): string[] =>
  (box as HTMLElement).innerText.split('\n').filter(Boolean)

const fitsIn = (box: HTMLElement): boolean =>
  [...box.children].every(
    (child) => child.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom + 0.5
  )

afterEach(() => document.body.replaceChildren())

describe('flow', () => {
  it('puts blocks that fit into one box', () => {
    const { boxes, tall } = flow(nodes(`<p>${lines(1, 4)}</p><p>${lines(5, 6)}</p>`), newBox())
    expect(boxes).toHaveLength(1)
    expect(linesOf(boxes[0])).toHaveLength(10)
    expect(tall).toEqual([])
  })

  it('cuts a paragraph at the first line that does not fit and marks both parts', () => {
    const { boxes } = flow(nodes(`<p>${lines(1, 6)}</p><p>${lines(7, 8)}</p>`), newBox())
    expect(boxes).toHaveLength(2)
    expect(linesOf(boxes[0]).at(-1)).toBe('line10')
    expect(linesOf(boxes[1])).toEqual(['line11', 'line12', 'line13', 'line14'])
    const [first, rest] = [boxes[0].lastElementChild!, boxes[1].firstElementChild!]
    expect(first.hasAttribute('data-split')).toBe(true)
    expect(rest.hasAttribute('data-cont')).toBe(true)
    expect(boxes.every(fitsIn)).toBe(true)
  })

  it('keeps at least two lines of a paragraph on each page', () => {
    // Three lines with room for two: one would be left alone on either page, so all move.
    const three = flow(nodes(`<p>${lines(1, 8)}</p><p>${lines(9, 3, 'x')}</p>`), newBox())
    expect(linesOf(three.boxes[0])).toHaveLength(8)
    expect(linesOf(three.boxes[1])).toEqual(['x9', 'x10', 'x11'])
    // Four lines with room for three: two go on, not one.
    const four = flow(nodes(`<p>${lines(1, 7)}</p><p>${lines(8, 4, 'x')}</p>`), newBox())
    expect(linesOf(four.boxes[0]).slice(7)).toEqual(['x8', 'x9'])
    expect(linesOf(four.boxes[1])).toEqual(['x10', 'x11'])
  })

  it('moves a heading left last on a page to the next, with the text after it', () => {
    const { boxes } = flow(
      nodes(`<p>${lines(1, 9)}</p><h2>Two</h2><p>${lines(1, 3, 'x')}</p>`),
      newBox()
    )
    expect(boxes).toHaveLength(2)
    expect([...boxes[0].children].map((child) => child.tagName)).toEqual(['P'])
    expect([...boxes[1].children].map((child) => child.tagName)).toEqual(['H2', 'P'])
  })

  it('goes on numbering an ordered list after a page break', () => {
    const items = Array.from({ length: 14 }, (_, i) => `<li>item${i + 1}</li>`).join('')
    const whole = flow(nodes(`<ol>${items}</ol>`), newBox())
    expect(whole.boxes).toHaveLength(2)
    const [first, rest] = [whole.boxes[0].firstElementChild!, whole.boxes[1].firstElementChild!]
    expect(first.querySelectorAll('li')).toHaveLength(10)
    expect(rest.getAttribute('start')).toBe('11')
    expect(rest.hasAttribute('data-cont')).toBe(true)

    // An item cut in two goes on without a number of its own, so the next keeps its number.
    const cut = flow(
      nodes(`<ol start="3"><li>${lines(1, 8)}</li><li>${lines(9, 4)}</li></ol>`),
      newBox()
    )
    const next = cut.boxes[1].firstElementChild!
    expect(next.getAttribute('start')).toBe('4')
    expect(next.firstElementChild!.hasAttribute('data-cont')).toBe(true)
  })

  it('moves a whole block of a quote or list to the next page, leaving no empty one behind', () => {
    const quote = flow(
      nodes(`<blockquote><p>${lines(1, 8)}</p><p>${lines(1, 3, 'x')}</p></blockquote>`),
      newBox()
    )
    expect(quote.boxes[0].querySelectorAll('p')).toHaveLength(1)
    expect(quote.boxes[1].firstElementChild!.tagName).toBe('BLOCKQUOTE')
    expect(linesOf(quote.boxes[1])).toEqual(['x1', 'x2', 'x3'])

    const list = flow(
      nodes(`<ul><li><p>${lines(1, 8)}</p></li><li><p>${lines(1, 3, 'x')}</p></li></ul>`),
      newBox()
    )
    expect(list.boxes[0].querySelectorAll('li')).toHaveLength(1)
    expect(list.boxes[1].querySelectorAll('li')).toHaveLength(1)
    expect(list.boxes[1].querySelector('li:empty, p:empty')).toBeNull()
  })

  it('leaves a block whose lines fit where it is, even when its spacing does not', () => {
    const { boxes } = flow(
      nodes(`<p>${lines(1, 6)}</p><p style="padding-bottom: 200px">${lines(7, 4)}</p>`),
      newBox()
    )
    expect(boxes).toHaveLength(1)
  })

  it('reports a block taller than a page, which no cut can help', () => {
    const { boxes, tall } = flow(
      nodes(`<p>${lines(1, 3)}</p><h1 style="height: 400px">Tall</h1><p>after</p>`),
      newBox()
    )
    expect(boxes.map((box) => box.firstElementChild!.tagName)).toEqual(['P', 'H1', 'P'])
    expect(tall).toEqual([1])
  })

  it('cuts Urdu text in its own lines, keeping every letter once and in order', () => {
    const sentence = 'شام کو سب برگد کے نیچے بیٹھ کر کہانیاں سناتے اور بچے غور سے سنتے۔ '
    const text = sentence.repeat(12).trim()
    const { boxes } = flow(nodes(`<p>${text}</p>`), newBox(10, 'ur'))
    expect(boxes.length).toBeGreaterThan(1)
    expect(boxes.map((box) => box.textContent).join('')).toBe(text)
    expect(boxes.every(fitsIn)).toBe(true)
    expect(boxes.slice(1).every((box) => box.firstElementChild!.hasAttribute('data-cont'))).toBe(
      true
    )
  })
})
