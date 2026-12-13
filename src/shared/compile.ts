// How a book is compiled: page setup, numbering, page layouts with text frames, typography, and
// the front and back matter. Kept in .rosewarq/compile.json, apart from book.json and the chapter
// files, so the manuscript never changes for its layout. Lengths are millimetres, type sizes points.
import type { Dir } from './types'

export const pageSizes = {
  A4: [210, 297],
  A5: [148, 210],
  B5: [176, 250],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
  '6x9': [152.4, 228.6],
  '5.5x8.5': [139.7, 215.9],
  '5x8': [127, 203.2]
} as const
export type PageSize = keyof typeof pageSizes | 'custom'

export const numberStyles = ['arabic', 'lower-roman', 'upper-roman', 'urdu'] as const
export type NumberStyle = (typeof numberStyles)[number]

// Fields a frame or a matter text can hold; filled in for each page.
export const fields = ['page', 'pages', 'book', 'author', 'chapter', 'section', 'date', 'year']
export const FIELD = /\{(page|pages|book|author|chapter|section|date|year)\}/g

// '' is the book's own English font.
export const fonts = ['', 'Lora Variable', 'Noto Nastaliq Urdu'] as const

export interface Frame {
  id: string
  name: string
  // Text with fields; one line per line.
  text: string
  // `x` is measured from the edge `anchorX` names (for center, from the middle of the page to the
  // middle of the frame); `y` from the top or bottom edge. Inside and outside follow the binding,
  // so on facing pages a frame mirrors by itself.
  anchorX: 'left' | 'center' | 'right' | 'inside' | 'outside'
  anchorY: 'top' | 'bottom'
  x: number
  y: number
  w: number
  h: number
  side: 'all' | 'odd' | 'even'
  font: (typeof fonts)[number]
  size: number
  weight: number
  italic: boolean
  color: string
  align: 'left' | 'center' | 'right' | 'inside' | 'outside'
  valign: 'top' | 'middle' | 'bottom'
  // Line height; 0 picks one for the text's script.
  line: number
  inset: number
  // '' for none.
  background: string
  // Border width in points; 0 for none.
  border: number
  locked: boolean
}

// A reusable page design (InDesign's parent page): its frames appear on every page that uses it.
// `basedOn` adds another layout's frames below its own, less those named in `hidden`.
export interface Layout {
  id: string
  name: string
  basedOn: string
  hidden: string[]
  frames: Frame[]
}

export interface Section {
  style: NumberStyle
  // false: numbers go on from the section before.
  restart: boolean
  start: number
  // Layouts for a part's first page, its other pages, and the blank pages put in before a part.
  opening: string
  body: string
  blank: string
}

export interface Format {
  page: {
    preset: PageSize
    width: number
    height: number
    // Facing pages: odd and even pages mirror, and inside and outside margins follow the binding.
    facing: boolean
    // Without facing pages, inside is the left margin and outside the right.
    margins: { top: number; bottom: number; inside: number; outside: number; gutter: number }
  }
  type: {
    font: (typeof fonts)[number]
    size: number
    lineLatin: number
    lineUrdu: number
    // Space after a paragraph and first-line indent, in ems.
    spacing: number
    indent: number
    justify: boolean
  }
  chapters: {
    begin: 'page' | 'odd'
    title: boolean
    // "Chapter 3" above the title, its number in `labelStyle`.
    label: boolean
    labelStyle: NumberStyle
    // Space above the title on a chapter's first page.
    sink: number
    titleSize: number
    titleAlign: 'start' | 'center' | 'end'
  }
  sections: { front: Section; main: Section; back: Section }
  layouts: Layout[]
  // One page that uses another layout: the `page`th page of a chapter. One that no longer exists
  // is reported, never moved to another page.
  overrides: { chapter: number; page: number; layout: string }[]
}

export const matterKinds = [
  'title',
  'copyright',
  'dedication',
  'epigraph',
  'toc',
  'preface',
  'foreword',
  'acknowledgements',
  'appendix',
  'afterword',
  'about'
] as const
export type MatterKind = (typeof matterKinds)[number]

// A page or pages before or after the chapters. Not a chapter: never in the binder, word counts,
// search or snapshots.
export interface MatterItem {
  id: string
  kind: MatterKind
  // '' gives the kind's name in the book's language.
  title: string
  // Markdown with fields. The contents (toc) are made from the book instead.
  text: string
  on: boolean
  // false: the page counts, but shows no page number.
  numbered: boolean
}

export interface Matter {
  author: string
  front: MatterItem[]
  back: MatterItem[]
}

export interface CompileFile {
  formatVersion: 1
  format: Format
  matter: Matter
}

// A format saved by the writer, for any book.
export interface Preset {
  name: string
  format: Format
}

const frame = (values: Partial<Frame>): Frame => ({
  id: 'folio',
  name: 'Page number',
  text: '{page}',
  anchorX: 'center',
  anchorY: 'bottom',
  x: 0,
  y: 10,
  w: 50,
  h: 10,
  side: 'all',
  font: '',
  size: 10,
  weight: 400,
  italic: false,
  color: '#000000',
  align: 'center',
  valign: 'middle',
  line: 0,
  inset: 0,
  background: '',
  border: 0,
  locked: false,
  ...values
})

const layouts = (frames: Frame[], hidden: string[] = []): Layout[] => [
  { id: 'body', name: 'Body', basedOn: '', hidden: [], frames },
  { id: 'opening', name: 'Chapter opening', basedOn: 'body', hidden, frames: [] },
  { id: 'blank', name: 'Blank', basedOn: '', hidden: [], frames: [] }
]

const section = (style: NumberStyle, restart: boolean): Section => ({
  style,
  restart,
  start: 1,
  opening: 'opening',
  body: 'body',
  blank: 'blank'
})

const standard: Format = {
  page: {
    preset: 'A4',
    width: 210,
    height: 297,
    facing: false,
    margins: { top: 20, bottom: 20, inside: 22, outside: 22, gutter: 0 }
  },
  type: {
    font: '',
    size: 14,
    lineLatin: 1.6,
    lineUrdu: 2.2,
    spacing: 0.6,
    indent: 0,
    justify: false
  },
  chapters: {
    begin: 'page',
    title: true,
    label: false,
    labelStyle: 'arabic',
    sink: 0,
    titleSize: 22,
    titleAlign: 'start'
  },
  sections: {
    front: section('lower-roman', true),
    main: section('arabic', true),
    back: section('arabic', false)
  },
  layouts: layouts([frame({})]),
  overrides: []
}

// Running heads of a printed book: one text on even pages, another on odd, none on openings. The
// page number lines up with the text's outside edge.
const heads = (even: string, odd: string, outside: number): Frame[] => [
  frame({ id: 'folio', anchorX: 'outside', align: 'outside', x: outside, w: 30 }),
  frame({
    id: 'head-even',
    name: 'Even head',
    text: even,
    side: 'even',
    anchorY: 'top',
    y: 8,
    h: 8,
    w: 100
  }),
  frame({
    id: 'head-odd',
    name: 'Odd head',
    text: odd,
    side: 'odd',
    anchorY: 'top',
    y: 8,
    h: 8,
    w: 100
  })
]

const book = (
  size: keyof typeof pageSizes,
  margins: Format['page']['margins']
): Format['page'] => ({
  preset: size,
  width: pageSizes[size][0],
  height: pageSizes[size][1],
  facing: true,
  margins
})

export const presets: { id: string; name: { en: string; ur: string }; format: Format }[] = [
  { id: 'standard', name: { en: 'Standard manuscript', ur: 'معیاری مسودہ' }, format: standard },
  {
    id: 'paperback',
    name: { en: 'Paperback novel', ur: 'پیپر بیک ناول' },
    format: {
      ...standard,
      page: book('5.5x8.5', { top: 18, bottom: 20, inside: 20, outside: 15, gutter: 0 }),
      type: { ...standard.type, size: 11, lineLatin: 1.45, spacing: 0, indent: 1.5, justify: true },
      chapters: { ...standard.chapters, begin: 'odd', label: true, sink: 40, titleAlign: 'center' },
      layouts: layouts(heads('{book}', '{chapter}', 15), ['head-even', 'head-odd'])
    }
  },
  {
    id: 'urdu',
    name: { en: 'Urdu literary book', ur: 'اردو ادبی کتاب' },
    format: {
      ...standard,
      page: book('A5', { top: 18, bottom: 22, inside: 20, outside: 15, gutter: 0 }),
      type: {
        ...standard.type,
        font: 'Noto Nastaliq Urdu',
        size: 15,
        lineUrdu: 2.4,
        spacing: 0.3,
        justify: true
      },
      chapters: {
        ...standard.chapters,
        begin: 'odd',
        label: true,
        labelStyle: 'urdu',
        sink: 30,
        titleAlign: 'center'
      },
      sections: { ...standard.sections, main: section('urdu', true), back: section('urdu', false) },
      layouts: layouts(heads('{book}', '{chapter}', 15), ['head-even', 'head-odd'])
    }
  },
  {
    id: 'fiction',
    name: { en: 'English fiction', ur: 'انگریزی فکشن' },
    format: {
      ...standard,
      page: book('6x9', { top: 19, bottom: 22, inside: 22, outside: 16, gutter: 0 }),
      type: {
        ...standard.type,
        size: 11.5,
        lineLatin: 1.5,
        spacing: 0,
        indent: 1.5,
        justify: true
      },
      chapters: { ...standard.chapters, begin: 'odd', label: true, sink: 50, titleAlign: 'center' },
      layouts: layouts(heads('{author}', '{book}', 16), ['head-even', 'head-odd'])
    }
  },
  {
    id: 'academic',
    name: { en: 'Academic book', ur: 'تحقیقی کتاب' },
    format: {
      ...standard,
      page: {
        ...standard.page,
        margins: { top: 25, bottom: 25, inside: 25, outside: 25, gutter: 0 }
      },
      type: { ...standard.type, size: 12, lineLatin: 1.5 },
      chapters: { ...standard.chapters, label: true },
      layouts: layouts(
        [
          frame({ anchorX: 'right', anchorY: 'top', align: 'right', x: 25, w: 30 }),
          frame({
            id: 'head',
            name: 'Running head',
            text: '{chapter}',
            anchorX: 'left',
            anchorY: 'top',
            align: 'left',
            x: 25,
            w: 120
          })
        ],
        ['head']
      )
    }
  },
  {
    id: 'digital',
    name: { en: 'Digital reading edition', ur: 'ڈیجیٹل مطالعہ' },
    format: {
      ...standard,
      page: { ...standard.page, preset: 'A5', width: 148, height: 210 },
      type: { ...standard.type, size: 12, lineLatin: 1.5, spacing: 0.8 },
      layouts: layouts([])
    }
  }
]

const item = (kind: MatterKind, text = '', numbered = true): MatterItem => ({
  id: kind,
  kind,
  title: '',
  text,
  on: false,
  numbered
})

export const compileDefaults: CompileFile = {
  formatVersion: 1,
  format: standard,
  matter: {
    author: '',
    front: [
      item('title', '# {book}\n\n{author}', false),
      item('copyright', '© {year} {author}', false),
      item('dedication'),
      item('epigraph'),
      item('toc'),
      item('preface'),
      item('foreword'),
      item('acknowledgements')
    ],
    back: [item('appendix'), item('afterword'), item('about')]
  }
}

// What a value may be, by its key: a range for numbers, a list for choices.
const ranges: Record<string, [number, number]> = {
  width: [50, 1000],
  height: [50, 1000],
  top: [0, 100],
  bottom: [0, 100],
  inside: [0, 100],
  outside: [0, 100],
  gutter: [0, 100],
  x: [-1000, 1000],
  y: [-1000, 1000],
  w: [1, 1000],
  h: [1, 1000],
  size: [4, 96],
  titleSize: [4, 96],
  weight: [100, 900],
  line: [0, 4],
  lineLatin: [0.8, 4],
  lineUrdu: [0.8, 4],
  spacing: [0, 5],
  indent: [0, 5],
  sink: [0, 500],
  inset: [0, 50],
  border: [0, 10],
  start: [1, 9999],
  chapter: [1, 2 ** 31],
  page: [1, 9999]
}
const choices: Record<string, readonly string[]> = {
  preset: [...Object.keys(pageSizes), 'custom'],
  style: numberStyles,
  labelStyle: numberStyles,
  anchorX: ['left', 'center', 'right', 'inside', 'outside'],
  anchorY: ['top', 'bottom'],
  side: ['all', 'odd', 'even'],
  font: fonts,
  align: ['left', 'center', 'right', 'inside', 'outside'],
  titleAlign: ['start', 'center', 'end'],
  valign: ['top', 'middle', 'bottom'],
  begin: ['page', 'odd'],
  kind: matterKinds
}
const COLOR = /^#[0-9a-f]{6}$/i
// Room for a long preface; only a limit on what a file may hold.
const TEXT_MAX = 200_000
const LIST_MAX = 500

// The example each list's items are checked against.
const items: Record<string, unknown> = {
  layouts: { id: '', name: '', basedOn: '', hidden: [], frames: [] },
  frames: frame({ id: '' }),
  hidden: '',
  overrides: { chapter: 1, page: 1, layout: 'body' },
  front: item('title'),
  back: item('title')
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// `raw` in the shape of `example`: what is missing or wrong takes the example's value.
function conform(raw: unknown, example: unknown, key: string): unknown {
  if (Array.isArray(example)) {
    if (!Array.isArray(raw)) return structuredClone(example)
    const list = raw.slice(0, LIST_MAX).map((value) => conform(value, items[key], key))
    // Items with an id need a unique one: the first of each is kept.
    const seen = new Set<string>()
    return list.filter((value) => {
      if (!isObject(value) || typeof value.id !== 'string') return true
      if (!value.id || seen.has(value.id)) return false
      seen.add(value.id)
      return true
    })
  }
  if (isObject(example)) {
    const value = isObject(raw) ? raw : {}
    return Object.fromEntries(
      Object.keys(example).map((name) => [name, conform(value[name], example[name], name)])
    )
  }
  if (typeof example === 'number') {
    const [min, max] = ranges[key]
    return typeof raw === 'number' && Number.isFinite(raw)
      ? Math.min(max, Math.max(min, raw))
      : example
  }
  if (typeof example === 'boolean') return typeof raw === 'boolean' ? raw : example
  if (typeof raw !== 'string') return example
  if (Object.hasOwn(choices, key)) return choices[key].includes(raw) ? raw : example
  if (key === 'color') return COLOR.test(raw) ? raw : example
  if (key === 'background') return raw === '' || COLOR.test(raw) ? raw : example
  return raw.slice(0, TEXT_MAX)
}

// Valid settings from anything: each bad value takes its default, and layout references that
// lead nowhere go to the body layout.
export function conformCompile(raw: unknown): CompileFile {
  const value = isObject(raw) ? raw : {}
  const format = conform(value.format, compileDefaults.format, 'format') as Format
  const matter = conform(value.matter, compileDefaults.matter, 'matter') as Matter
  if (!format.layouts.length) format.layouts = structuredClone(compileDefaults.format.layouts)
  const ids = new Set(format.layouts.map((layout) => layout.id))
  const known = (id: string): string => (ids.has(id) ? id : format.layouts[0].id)
  for (const layout of format.layouts) {
    if (!ids.has(layout.basedOn) || layout.basedOn === layout.id) layout.basedOn = ''
  }
  for (const part of Object.values(format.sections)) {
    part.opening = known(part.opening)
    part.body = known(part.body)
    part.blank = known(part.blank)
  }
  for (const override of format.overrides) override.layout = known(override.layout)
  return { formatVersion: 1, format, matter }
}

// True when the page sent settings exactly as they would be kept.
export const isCompile = (value: unknown): value is CompileFile =>
  isObject(value) &&
  value.formatVersion === 1 &&
  JSON.stringify(conformCompile(value)) === JSON.stringify(value)

function readJson(text: string, name: string): Record<string, unknown> {
  let file: unknown
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new Error(`${name} is not valid JSON: ${(error as Error).message}`, { cause: error })
  }
  if (!isObject(file) || file.formatVersion !== 1) {
    throw new Error(`${name} has a missing or unknown "formatVersion"`)
  }
  return file
}

// compile.json as this version reads it. Throws for a file it could not write back, so a damaged
// or newer file is never overwritten.
export const parseCompile = (text: string): CompileFile =>
  conformCompile(readJson(text, '.rosewarq/compile.json'))

// A preset file as exported by RoseWarq.
export function parsePreset(text: string): Preset {
  const file = readJson(text, 'The preset')
  const name = typeof file.name === 'string' ? file.name.trim().slice(0, 100) : ''
  if (!name) throw new Error('The preset has no name')
  return { name, format: conformCompile({ format: file.format }).format }
}

// The frames a page with this layout shows, bottom first.
export function layoutFrames(all: Layout[], id: string, seen = new Set<string>()): Frame[] {
  const layout = all.find((each) => each.id === id)
  if (!layout || seen.has(id)) return []
  seen.add(id)
  const inherited = layout.basedOn ? layoutFrames(all, layout.basedOn, seen) : []
  return [...inherited.filter((each) => !layout.hidden.includes(each.id)), ...layout.frames]
}

export type ExportFeature =
  | 'pageSetup'
  | 'frames'
  | 'overrides'
  | 'totalPages'
  | 'frameBoxes'
  | 'blankLayout'
  | 'rtlBinding'
  | 'urduNumbers'

// What these settings use that the format cannot keep. PDF keeps everything.
export function unsupported(
  file: CompileFile,
  dir: Dir,
  kind: 'pdf' | 'docx' | 'epub'
): ExportFeature[] {
  const { layouts, overrides, sections, page } = file.format
  const frames = layouts.flatMap((layout) => layout.frames)
  const blank = Object.values(sections).some((part) => layoutFrames(layouts, part.blank).length)
  const found: [ExportFeature, boolean][] =
    kind === 'epub'
      ? [
          ['pageSetup', true],
          ['frames', frames.length > 0],
          ['overrides', overrides.length > 0]
        ]
      : kind === 'docx'
        ? [
            ['overrides', overrides.length > 0],
            ['totalPages', frames.some((each) => each.text.includes('{pages}'))],
            ['frameBoxes', frames.some((each) => each.background || each.border)],
            ['blankLayout', blank],
            ['rtlBinding', dir === 'rtl' && page.facing],
            ['urduNumbers', Object.values(sections).some((part) => part.style === 'urdu')]
          ]
        : []
  return found.filter(([, used]) => used).map(([feature]) => feature)
}
