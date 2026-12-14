import { afterEach, describe, expect, it } from 'vitest'
import { type CompileFile, compileDefaults, type Frame } from '../../../shared/compile'
import { frontMatter } from '../../../shared/frontMatter'
import type { Book } from '../../../shared/types'
import { compose, type Composition, frameElement, frameStyle } from './compose'

const english: Book = {
  formatVersion: 1,
  title: 'The Village',
  lang: 'en',
  dir: 'ltr',
  font: 'Lora Variable',
  chapters: [1, 2]
}
const urdu: Book = { ...english, title: 'گاؤں', lang: 'ur', dir: 'rtl', chapters: [1] }

const settings = (change: (file: CompileFile) => void = () => {}): CompileFile => {
  const file = structuredClone(compileDefaults)
  change(file)
  return file
}

const chapter = (title: string, body: string, book = english): string =>
  frontMatter(title, book.lang, book.dir) + body

// Numbered paragraphs ("12 The village…"), to check each one lands once and in order.
const paragraphs = (count: number): string =>
  Array.from({ length: count }, (_, i) => `${i + 1} The village woke and the river ran on.`).join(
    '\n\n'
  )

let host: HTMLElement
async function run(
  file: CompileFile,
  book: Book,
  texts: string[],
  current = (): boolean => true
): Promise<Composition | null> {
  host ??= document.body.appendChild(document.createElement('div'))
  host.className = 'compose-host'
  return compose(file, book, texts, host, current)
}

const text = (page: HTMLElement): string => page.querySelector('.page-text')?.textContent ?? ''
const frames = (page: HTMLElement): string[] =>
  [...page.querySelectorAll('.page-frame')].map((frame) => frame.textContent ?? '')

afterEach(() => host?.replaceChildren())

describe('compose', () => {
  it('lays out each chapter from a new page, with its title and page numbers', async () => {
    const result = (await run(settings(), english, [
      chapter('Morning', 'The village woke.'),
      chapter('Night', 'The river slept.')
    ]))!
    expect(result.pages).toHaveLength(2)
    expect(result.pages.map(text)).toEqual(['MorningThe village woke.', 'NightThe river slept.'])
    expect(result.pages.map(frames)).toEqual([['1'], ['2']])
    expect(result.pages[0].querySelector('h1.chapter-title')?.textContent).toBe('Morning')
    expect(host.children).toHaveLength(2)
    expect(result.warnings).toEqual([])
  })

  it('flows a long chapter over pages, every paragraph once and in order', async () => {
    const body = paragraphs(120)
    const result = (await run(settings(), english, [chapter('Long', body)]))!
    expect(result.pages.length).toBeGreaterThan(2)
    const all = result.pages.map(text).join('')
    const numbers = [...all.matchAll(/(\d+) The village/g)].map((match) => Number(match[1]))
    expect(numbers).toEqual(Array.from({ length: 120 }, (_, i) => i + 1))
    expect(result.plan.map((page) => page.label)).toEqual(result.pages.map((_, i) => String(i + 1)))
  })

  it('puts front and back matter around the chapters, with a contents page that lists them', async () => {
    const file = settings((f) => {
      f.matter.author = 'Amina'
      for (const item of [...f.matter.front, ...f.matter.back]) {
        item.on = ['title', 'copyright', 'toc', 'about'].includes(item.kind)
      }
      f.matter.back.find((item) => item.kind === 'about')!.text = 'Written by {author}.'
    })
    const book = { ...english, title: 'Tales & <Tricks>' }
    const result = (await run(file, book, [
      chapter('Morning', 'The village woke.'),
      chapter('Night', 'The river slept.')
    ]))!
    const sections = result.plan.map((page) => page.section)
    expect(sections).toEqual(['front', 'front', 'front', 'main', 'main', 'back'])
    // Titles are text, never markup.
    expect(text(result.pages[0])).toContain('Tales & <Tricks>')
    expect(text(result.pages[0])).toContain('Amina')
    expect(result.pages[1].querySelector('.matter-copyright')).not.toBeNull()
    // The contents list every part after them, with the page each starts on.
    const rows = [...result.pages[2].querySelectorAll('.toc-entry')].map((row) =>
      [...row.children].map((cell) => cell.textContent)
    )
    expect(rows).toEqual([
      ['Morning', '1'],
      ['Night', '2'],
      ['About the author', '3']
    ])
    expect(text(result.pages[5])).toContain('Written by Amina.')
    // Front matter counts in roman numbers.
    expect(result.plan.slice(0, 3).map((page) => page.label)).toEqual(['i', 'ii', 'iii'])
  })

  it('starts chapters on odd pages with blank pages before them, and says how many', async () => {
    const file = settings((f) => {
      f.format.chapters.begin = 'odd'
    })
    const result = (await run(file, english, [
      chapter('Morning', 'The village woke.'),
      chapter('Night', 'The river slept.')
    ]))!
    expect(result.plan.map((page) => page.role)).toEqual(['opening', 'blank', 'opening'])
    expect(result.pages[1].querySelector('.page-text')).toBeNull()
    expect(result.warnings).toEqual([{ code: 'blank', count: 1 }])
  })

  it('lays out an Urdu book right to left, with chapter labels in Urdu numbers', async () => {
    const file = settings((f) => {
      f.format.chapters.label = true
      f.format.chapters.labelStyle = 'urdu'
    })
    const result = (await run(file, urdu, [chapter('صبح', 'گاؤں جاگ اٹھا۔', urdu)]))!
    const [page] = result.pages
    expect(page.dir).toBe('rtl')
    const area = page.querySelector<HTMLElement>('.page-text')!
    expect([area.lang, area.dir]).toEqual(['ur', 'rtl'])
    expect(area.querySelector('.chapter-label')?.textContent).toBe('باب ۱')
    expect(area.textContent).toContain('گاؤں جاگ اٹھا۔')
  })

  it('warns once per kind about fields without a value, frames off the page or too full, and empty parts', async () => {
    const file = settings((f) => {
      f.format.chapters.title = false
      f.format.layouts[0].frames.push(
        { ...f.format.layouts[0].frames[0], id: 'by', name: 'Byline', text: '{author}', y: 20 },
        { ...f.format.layouts[0].frames[0], id: 'off', name: 'Off', x: 500 },
        {
          ...f.format.layouts[0].frames[0],
          id: 'full',
          name: 'Full',
          text: 'Far too much text for a frame this small.',
          w: 10,
          h: 5,
          y: 40
        }
      )
    })
    const result = (await run(file, english, [chapter('Morning', ''), chapter('Night', '')]))!
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        { code: 'empty', page: 0 },
        { code: 'missingField', page: 0, field: 'author' },
        { code: 'frameOverflow', page: 0, frame: 'Full' },
        { code: 'frameOutside', page: 0, frame: 'Off' }
      ])
    )
    // Each once, at its first page, though every page has them.
    expect(result.warnings.filter((w) => w.code === 'missingField')).toHaveLength(1)
    expect(result.warnings.filter((w) => w.code === 'frameOutside')).toHaveLength(1)
  })

  it('lays out the pages in another font when a font cannot load, and says which', async () => {
    document.fonts.add(new FontFace('Broken Font', 'url(/no-such-font.woff2)'))
    const book = { ...english, font: 'Broken Font' }
    const result = (await run(settings(), book, [chapter('Morning', 'The village woke.')]))!
    expect(result.pages).toHaveLength(1)
    expect(result.warnings).toEqual([{ code: 'missingFont', font: 'Broken Font' }])
  })

  it('leaves the page number off pages whose number is hidden', async () => {
    const file = settings((f) => {
      for (const item of f.matter.front) item.on = item.kind === 'title'
    })
    const result = (await run(file, english, [chapter('Morning', 'The village woke.')]))!
    // The title page counts but shows no number.
    expect(result.plan[0].hidden).toBe(true)
    expect(frames(result.pages[0])).toEqual([])
    expect(frames(result.pages[1])).toEqual(['1'])
  })

  it('stops when a newer compile starts, and reuses the flowed parts when only frames change', async () => {
    const texts = [chapter('Morning', paragraphs(5))]
    expect(await run(settings(), english, texts, () => false)).toBeNull()
    await run(settings(), english, texts)
    // Nothing to flow again, so nothing to stop: a frame's change shows at once.
    const framed = settings((f) => {
      f.format.layouts[0].frames[0].text = 'Page {page}'
    })
    const again = (await run(framed, english, texts, () => false))!
    expect(frames(again.pages[0])).toEqual(['Page 1'])
  })
})

describe('frameStyle', () => {
  const frame = (values: Partial<Frame> = {}): Frame => ({
    ...compileDefaults.format.layouts[0].frames[0],
    ...values
  })
  const file = settings()

  it('sets the line height by the text`s script unless the frame sets one', () => {
    expect(frameStyle(frame(), 'Page 1', file, english, true).style.lineHeight).toBe('1.3')
    expect(frameStyle(frame(), 'صفحہ ۱', file, english, true).style.lineHeight).toBe('2')
    expect(frameStyle(frame({ line: 1.5 }), 'صفحہ', file, english, true).style.lineHeight).toBe(
      '1.5'
    )
  })

  it('uses the frame`s font, the Urdu font alone, or the book`s with Urdu after it', () => {
    const font = (values: Partial<Frame>): string =>
      frameStyle(frame(values), 'x', file, english, true).style.fontFamily
    expect(font({})).toBe(`'Lora Variable', 'Noto Nastaliq Urdu'`)
    expect(font({ font: 'Noto Nastaliq Urdu' })).toBe(`'Noto Nastaliq Urdu'`)
  })

  it('draws a border and background only when set, and aligns to the binding', () => {
    const plain = frameStyle(frame(), 'x', file, english, true).style
    expect([plain.border, plain.background]).toEqual(['none', 'transparent'])
    const boxed = frameStyle(
      frame({ border: 1, background: '#eeeeee', color: '#112233', valign: 'bottom' }),
      'x',
      file,
      english,
      true
    ).style
    expect([boxed.border, boxed.background, boxed.justifyContent]).toEqual([
      '1pt solid #112233',
      '#eeeeee',
      'flex-end'
    ])
    // Facing pages: the outside edge is right on odd pages and left on even ones.
    const facing = settings((f) => {
      f.format.page.facing = true
    })
    const outside = frame({ align: 'outside' })
    expect(frameStyle(outside, 'x', facing, english, true).style.textAlign).toBe('right')
    expect(frameStyle(outside, 'x', facing, english, false).style.textAlign).toBe('left')
  })

  it('says when a frame reaches past the page', () => {
    expect(frameStyle(frame(), 'x', file, english, true).outside).toBe(false)
    expect(frameStyle(frame({ y: -20 }), 'x', file, english, true).outside).toBe(true)
  })
})

describe('frameElement', () => {
  it('gives each line its own direction and keeps empty lines', () => {
    const frame = { ...compileDefaults.format.layouts[0].frames[0], x: 500 }
    const element = frameElement(frame, 'Page 1\n\nصفحہ ۱', settings(), english, true)
    expect([...element.children].map((line) => line.textContent)).toEqual(['Page 1', ' ', 'صفحہ ۱'])
    expect([...element.children].every((line) => (line as HTMLElement).dir === 'auto')).toBe(true)
    expect(element.dataset.outside).toBe('')
    expect(element.dataset.name).toBe('Page number')
  })
})
