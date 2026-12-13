// A compile: the whole book as page elements, as the preview shows them and the PDF prints them.
// Parts (matter and chapters) become HTML, flow into text areas the size of the page's, get their
// page numbers and layouts, and each page gets its frames with the fields filled in.
import { extensions, generateHTML } from '@tiptap/core'
import {
  type CompileFile,
  type Frame,
  layoutFrames,
  type MatterItem
} from '../../../shared/compile'
import type { Book, Dir } from '../../../shared/types'
import { fromMarkdown } from '../book/markdown'
import { bookExtensions } from '../editor/extensions'
import { flow } from './flow'
import { contentBox, fillFields, frameBox, physicalAlign } from './layouts'
import { formatNumber, type Part, type PlannedPage, planPages, type PlanWarning } from './pages'

export type CompileWarning =
  | PlanWarning
  | { code: 'blank'; count: number }
  | { code: 'frameOverflow' | 'frameOutside'; page: number; frame: string }
  | { code: 'missingField'; page: number; field: string }
  | { code: 'tall' | 'empty'; page: number }
  | { code: 'missingFont'; font: string }

export interface Composition {
  pages: HTMLElement[]
  plan: PlannedPage[]
  warnings: CompileWarning[]
}

// Words printed in the book, in the book's language (not the app's).
const words = {
  en: {
    chapter: (n: string) => `Chapter ${n}`,
    sections: { front: 'Front matter', main: '', back: 'Back matter' },
    matter: {
      title: 'Title page',
      copyright: 'Copyright',
      dedication: 'Dedication',
      epigraph: 'Epigraph',
      toc: 'Contents',
      preface: 'Preface',
      foreword: 'Foreword',
      acknowledgements: 'Acknowledgements',
      appendix: 'Appendix',
      afterword: 'Afterword',
      about: 'About the author'
    }
  },
  ur: {
    chapter: (n: string) => `باب ${n}`,
    sections: { front: 'ابتدائیہ', main: '', back: 'ضمیمہ جات' },
    matter: {
      title: 'سرورق',
      copyright: 'حقوقِ اشاعت',
      dedication: 'انتساب',
      epigraph: 'سرنامہ',
      toc: 'فہرست',
      preface: 'دیباچہ',
      foreword: 'پیش لفظ',
      acknowledgements: 'اظہارِ تشکر',
      appendix: 'ضمیمہ',
      afterword: 'پس نوشت',
      about: 'مصنف کے بارے میں'
    }
  }
}
export const bookWords = (lang: string): (typeof words)['en'] =>
  lang === 'ur' ? words.ur : words.en

export const matterTitle = (item: MatterItem, lang: string): string =>
  item.title || bookWords(lang).matter[item.kind]

const URDU_FONT = 'Noto Nastaliq Urdu'
// An empty line keeps its height.
const NBSP = String.fromCharCode(0xa0)
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Markdown as the editor would show it, with its language and direction.
function markdownHtml(
  text: string,
  lang: string,
  dir: Dir
): { html: string; lang: string; dir: Dir; title: string } {
  const { meta, doc } = fromMarkdown(text, { lang, dir })
  const direction = extensions.TextDirection.configure({ direction: meta.dir })
  return { html: generateHTML(doc, [...bookExtensions(meta.lang), direction]), ...meta }
}

// Fills fields in the text of an element, never in its markup.
function fillText(root: Element, values: Record<string, string>): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    if (text.data.includes('{')) text.data = fillFields(text.data, values).text
  }
}

interface PartSource extends Part {
  html: string
  lang: string
  dir: Dir
}

// The English font of the pages; '' is the book's.
const englishFont = (file: CompileFile, book: Book): string => file.format.type.font || book.font

// A page element of the book's size, with the type settings as CSS variables.
function pageElement(file: CompileFile, book: Book): HTMLElement {
  const { page, type, chapters } = file.format
  const element = document.createElement('div')
  element.className = 'book-page'
  if (type.justify) element.classList.add('justify')
  element.dir = book.dir
  const style = element.style
  style.width = `${page.width}mm`
  style.height = `${page.height}mm`
  style.setProperty('--font-en', `'${englishFont(file, book)}'`)
  style.setProperty('--text-size', `${type.size}pt`)
  style.setProperty('--line-latin', String(type.lineLatin))
  style.setProperty('--line-urdu', String(type.lineUrdu))
  style.setProperty('--spacing', `${type.spacing}em`)
  style.setProperty('--indent', `${type.indent}em`)
  style.setProperty('--title-size', `${chapters.titleSize}pt`)
  style.setProperty('--title-align', chapters.titleAlign)
  style.setProperty('--sink', `${chapters.sink}mm`)
  return element
}

function textArea(
  file: CompileFile,
  part: { lang: string; dir: Dir },
  odd: boolean,
  book: Book
): HTMLElement {
  const { page } = file.format
  const box = contentBox(page, page.margins, odd, book.dir)
  const element = document.createElement('div')
  element.className = 'page-text'
  element.lang = part.lang
  element.dir = part.dir
  Object.assign(element.style, {
    left: `${box.left}mm`,
    top: `${box.top}mm`,
    width: `${box.width}mm`,
    height: `${box.height}mm`
  })
  return element
}

// The HTML of every part, in book order: front matter, chapters, back matter.
function partSources(file: CompileFile, book: Book, texts: string[]): PartSource[] {
  const { matter, format } = file
  const said = bookWords(book.lang)
  const opening = (title: string, label = ''): string =>
    `<header class="opening">${label ? `<p class="chapter-label">${escape(label)}</p>` : ''}${
      title ? `<h1 class="chapter-title">${escape(title)}</h1>` : ''
    }</header>`
  const matterPart = (item: MatterItem, section: 'front' | 'back'): PartSource => {
    const title = matterTitle(item, book.lang)
    // In a book whose chapters start on odd pages, so does each item, but the copyright page,
    // which is the back of the title page.
    const oddStart = format.chapters.begin === 'odd' && item.kind !== 'copyright'
    const base = { section, title, pages: 1, numbered: item.numbered, oddStart }
    if (item.kind === 'toc') {
      return {
        ...base,
        html: opening(title) + '<div class="toc"></div>',
        lang: book.lang,
        dir: book.dir
      }
    }
    const { html, lang, dir } = markdownHtml(item.text, book.lang, book.dir)
    const plain = ['title', 'copyright', 'dedication', 'epigraph'].includes(item.kind)
    return {
      ...base,
      html: plain ? `<div class="matter-${item.kind}">${html}</div>` : opening(title) + html,
      lang,
      dir
    }
  }
  const chapters = texts.map((text, index): PartSource => {
    const { html, lang, dir, title } = markdownHtml(text, book.lang, book.dir)
    const { label, labelStyle, title: showTitle } = format.chapters
    const number = label ? said.chapter(formatNumber(index + 1, labelStyle)) : ''
    return {
      section: 'main',
      chapter: book.chapters[index],
      title,
      pages: 1,
      numbered: true,
      oddStart: format.chapters.begin === 'odd',
      html: opening(showTitle ? title : '', number) + html,
      lang,
      dir
    }
  })
  return [
    ...matter.front.filter((item) => item.on).map((item) => matterPart(item, 'front')),
    ...chapters,
    ...matter.back.filter((item) => item.on).map((item) => matterPart(item, 'back'))
  ]
}

const fontsLoaded = (english: string): Promise<unknown> =>
  Promise.all(
    [
      `16px "${URDU_FONT}"`,
      `16px "${english}"`,
      `bold 16px "${english}"`,
      `italic 16px "${english}"`
    ].map((font) => document.fonts.load(font, 'aب'))
  )

// Flowed parts by their HTML and everything that changes how text fills a page, so a change to
// frames or numbers does not flow the book again.
let cache = new Map<string, HTMLElement[]>()

// The book as pages, built in `host` (attached, so text can be measured). Returns null when
// `current` says a newer compile has started; it then stops at the next part.
export async function compose(
  file: CompileFile,
  book: Book,
  texts: string[],
  host: HTMLElement,
  current: () => boolean
): Promise<Composition | null> {
  const { format, matter } = file
  const english = englishFont(file, book)
  await fontsLoaded(english)
  const warnings: CompileWarning[] = []
  for (const font of [URDU_FONT, english]) {
    if (!document.fonts.check(`16px "${font}"`)) warnings.push({ code: 'missingFont', font })
  }
  const parts = partSources(file, book, texts)
  // The contents list every part after them, with a column for numbers filled in at the end.
  const tocAt = parts.findIndex((part) => part.html.includes('class="toc"'))
  if (tocAt >= 0) {
    const rows = parts
      .slice(tocAt + 1)
      .map(
        (part, index) =>
          `<p class="toc-entry"><span class="toc-name" dir="auto">${escape(part.title)}</span><span class="toc-page" data-part="${tocAt + 1 + index}"></span></p>`
      )
      .join('')
    parts[tocAt].html = parts[tocAt].html.replace('<div class="toc"></div>', rows)
  }

  const measuring = pageElement(file, book)
  host.replaceChildren(measuring)
  const key = JSON.stringify([format.page, format.type, format.chapters, english])
  const flowed: HTMLElement[][] = []
  const tall: [number, number][] = []
  const used = new Map<string, HTMLElement[]>()
  for (const [index, part] of parts.entries()) {
    const partKey = key + part.html + part.lang + part.dir
    let boxes = cache.get(partKey)
    if (!boxes) {
      const source = document.createElement('div')
      source.innerHTML = part.html
      const result = flow([...source.children], () => {
        const area = textArea(file, part, true, book)
        measuring.append(area)
        return area
      })
      boxes = result.boxes
      for (const page of result.tall) tall.push([index, page])
      // Give it back to the event loop between parts, so a long book does not freeze the window.
      await new Promise((resolve) => setTimeout(resolve))
      if (!current()) return null
    }
    used.set(partKey, boxes)
    flowed.push(boxes)
    part.pages = boxes.length
  }
  cache = used
  measuring.remove()

  const plan = planPages(parts, format)
  warnings.push(...plan.warnings)
  if (plan.blanks) warnings.push({ code: 'blank', count: plan.blanks })
  const tocLabels = new Map(plan.pages.filter((p) => p.chunk === 0).map((p) => [p.part, p.label]))
  const today = new Date()
  const said = bookWords(book.lang)

  const pages = plan.pages.map((planned) => {
    const element = pageElement(file, book)
    element.dataset.page = String(planned.index)
    const part = parts[planned.part]
    if (planned.chunk >= 0) {
      const area = textArea(file, part, planned.odd, book)
      area.append(
        ...[...flowed[planned.part][planned.chunk].childNodes].map((n) => n.cloneNode(true))
      )
      fillText(area, {
        book: book.title,
        author: matter.author,
        date: today.toLocaleDateString(book.lang),
        year: String(today.getFullYear())
      })
      for (const cell of area.querySelectorAll<HTMLElement>('.toc-page')) {
        cell.textContent = tocLabels.get(Number(cell.dataset.part)) ?? ''
      }
      if (!area.textContent?.trim() && planned.chunk === 0)
        warnings.push({ code: 'empty', page: planned.index })
      element.append(area)
    }
    if (tall.some(([p, c]) => p === planned.part && c === planned.chunk)) {
      warnings.push({ code: 'tall', page: planned.index })
    }
    const values: Record<string, string> = {
      page: planned.label,
      pages: planned.last,
      book: book.title,
      author: matter.author,
      chapter: planned.title,
      section: said.sections[planned.section],
      date: today.toLocaleDateString(book.lang),
      year: String(today.getFullYear())
    }
    for (const frame of layoutFrames(format.layouts, planned.layout)) {
      if (frame.side !== 'all' && (frame.side === 'odd') !== planned.odd) continue
      if (planned.hidden && frame.text.includes('{page}')) continue
      const { text, missing } = fillFields(frame.text, values)
      for (const field of missing)
        warnings.push({ code: 'missingField', page: planned.index, field })
      element.append(frameElement(frame, text, file, book, planned.odd))
    }
    return element
  })

  // Frames are checked once laid out, on the real pages.
  host.replaceChildren(...pages)
  for (const page of pages) {
    const index = Number(page.dataset.page)
    for (const frame of page.querySelectorAll<HTMLElement>('.page-frame')) {
      const name = frame.dataset.name!
      if (
        frame.scrollHeight > frame.clientHeight + 1 ||
        frame.scrollWidth > frame.clientWidth + 1
      ) {
        warnings.push({ code: 'frameOverflow', page: index, frame: name })
      }
      if (frame.dataset.outside) warnings.push({ code: 'frameOutside', page: index, frame: name })
    }
  }
  return { pages, plan: plan.pages, warnings: firstOfEach(warnings) }
}

// A warning that repeats on many pages is reported once, at its first page.
function firstOfEach(warnings: CompileWarning[]): CompileWarning[] {
  const seen = new Set<string>()
  return warnings.filter((warning) => {
    const key = JSON.stringify({ ...warning, page: warning.code === 'override' ? warning.page : 0 })
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// A frame's place and look as CSS, for the pages and for the layout designer alike.
export function frameStyle(
  frame: Frame,
  text: string,
  file: CompileFile,
  book: Book,
  odd: boolean
): { style: Record<string, string>; outside: boolean } {
  const { page } = file.format
  const box = frameBox(frame, page, odd, book.dir)
  const english = frame.font === URDU_FONT ? URDU_FONT : frame.font || englishFont(file, book)
  return {
    outside:
      box.left < 0 ||
      box.top < 0 ||
      box.left + box.width > page.width ||
      box.top + box.height > page.height,
    style: {
      left: `${box.left}mm`,
      top: `${box.top}mm`,
      width: `${box.width}mm`,
      height: `${box.height}mm`,
      padding: `${frame.inset}mm`,
      fontFamily: english === URDU_FONT ? `'${URDU_FONT}'` : `'${english}', '${URDU_FONT}'`,
      fontSize: `${frame.size}pt`,
      fontWeight: String(frame.weight),
      fontStyle: frame.italic ? 'italic' : 'normal',
      color: frame.color,
      background: frame.background || 'transparent',
      border: frame.border ? `${frame.border}pt solid ${frame.color}` : 'none',
      lineHeight: String(frame.line || (ARABIC.test(text) ? 2 : 1.3)),
      textAlign: physicalAlign(frame.align, page, odd, book.dir),
      justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[frame.valign]
    }
  }
}

export function frameElement(
  frame: Frame,
  text: string,
  file: CompileFile,
  book: Book,
  odd: boolean
): HTMLElement {
  const element = document.createElement('div')
  element.className = 'page-frame'
  element.dataset.name = frame.name
  element.dataset.id = frame.id
  const { style, outside } = frameStyle(frame, text, file, book, odd)
  if (outside) element.dataset.outside = ''
  Object.assign(element.style, style)
  // Each line finds its own direction, so a frame can hold Urdu and English lines.
  for (const line of text.split('\n')) {
    const div = document.createElement('div')
    div.dir = 'auto'
    div.textContent = line || NBSP
    element.append(div)
  }
  return element
}
