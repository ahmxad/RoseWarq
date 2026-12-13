import type { JSONContent } from '@tiptap/core'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import {
  AlignmentType,
  Document,
  Footer,
  FrameAnchorType,
  Header,
  HeadingLevel,
  LevelFormat,
  NumberFormat,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  SectionType,
  TableOfContents,
  TextRun,
  type INumberingOptions,
  type ISectionOptions
} from 'docx'
import {
  type CompileFile,
  compileDefaults,
  FIELD,
  type Frame,
  layoutFrames,
  type MatterItem,
  type NumberStyle
} from '../../../shared/compile'
import languages from '../../../shared/languages.json'
import type { Book, Dir } from '../../../shared/types'
import { fromMarkdown } from '../book/markdown'
import { bookWords, matterTitle } from '../compile/words'
import { fillFields, frameBox, physicalAlign } from '../compile/layouts'
import { formatNumber } from '../compile/pages'

// Arabic-script text, with the spaces, joiners and punctuation between its words.
const ARABIC_RUN =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF](?:[\s\u200C\u200D\p{P}]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])*/gu

// Splits text into Arabic-script pieces, written right to left, and the rest, in order.
export function scriptRuns(text: string): { text: string; rtl: boolean }[] {
  const runs: { text: string; rtl: boolean }[] = []
  let last = 0
  for (const match of text.matchAll(ARABIC_RUN)) {
    if (match.index > last) runs.push({ text: text.slice(last, match.index), rtl: false })
    runs.push({ text: match[0], rtl: true })
    last = match.index + match[0].length
  }
  if (last < text.length) runs.push({ text: text.slice(last), rtl: false })
  return runs
}

const URDU_FONT = languages.find((l) => l.code === 'ur')!.font
const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6
]
// Headings as in the editor (1.6, 1.35, 1.15 em).
const HEADING_SCALE = [1.6, 1.35, 1.15, 1, 1, 1]
// 1 cm per quote level, in twentieths of a point; list levels as Word indents them.
const QUOTE_INDENT = 567
const LIST_INDENT = 720
// Twentieths of a point per millimetre.
const TWIPS = 1440 / 25.4
const twips = (mm: number): number => Math.round(mm * TWIPS)
// Word has no Urdu digits for page numbers; they are written as 1, 2, 3.
const NUMBER_FORMATS: Record<NumberStyle, (typeof NumberFormat)[keyof typeof NumberFormat]> = {
  arabic: NumberFormat.DECIMAL,
  'lower-roman': NumberFormat.LOWER_ROMAN,
  'upper-roman': NumberFormat.UPPER_ROMAN,
  urdu: NumberFormat.DECIMAL
}
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }

// `start` is the paragraph's own start side, so lists and quotes follow its direction.
const levels = (
  format: (typeof LevelFormat)[keyof typeof LevelFormat],
  text: (level: number) => string
): INumberingOptions['config'][number]['levels'] =>
  Array.from({ length: 9 }, (_, level) => ({
    level,
    format,
    text: text(level),
    alignment: AlignmentType.START,
    style: { paragraph: { indent: { start: LIST_INDENT * (level + 1), hanging: 360 } } }
  }))

const numbering: INumberingOptions = {
  config: [
    { reference: 'bullet', levels: levels(LevelFormat.BULLET, () => '•') },
    { reference: 'number', levels: levels(LevelFormat.DECIMAL, (level) => `%${level + 1}.`) }
  ]
}

interface Place {
  list?: { reference: string; level: number; instance: number }
  indent?: number
  // Headings without Word's heading styles: not in the outline or the contents.
  plain?: boolean
  center?: boolean
}

interface DocxPart {
  section: 'front' | 'main' | 'back'
  title: string
  // Chapters have their number; matter items their kind.
  number?: number
  kind?: MatterItem['kind']
  text: string
  numbered: boolean
  oddStart: boolean
}

// Word sets this in settings.xml, which the docx library does not write: margins mirror on even
// pages, inside and outside.
function mirrorMargins(file: Uint8Array): Uint8Array {
  const files = unzipSync(file)
  const settings = strFromU8(files['word/settings.xml'])
  files['word/settings.xml'] = strToU8(
    settings.replace(/(<w:settings[^>]*>)/, '$1<w:mirrorMargins/>')
  )
  return zipSync(files)
}

// The whole book as a .docx file, as the compile settings say as far as Word can: a section, so a
// new page, per part, with its own headers and footers. Word reads the complex-script font, size,
// bold and italic of right-to-left runs apart from the Latin ones.
export async function bookDocx(
  texts: string[],
  book: Book,
  file: CompileFile = compileDefaults
): Promise<Uint8Array> {
  const { format, matter } = file
  const { page, type, chapters, sections } = format
  const englishFont = (type.font || book.font).replace(' Variable', '')
  const size = Math.round(type.size * 2)
  const said = bookWords(book.lang)
  const today = new Date()
  const values = {
    book: book.title,
    author: matter.author,
    date: today.toLocaleDateString(book.lang),
    year: String(today.getFullYear())
  }
  // Each list gets its own instance, so every numbered list starts at 1.
  let lists = 0

  const font = { ascii: englishFont, hAnsi: englishFont, cs: URDU_FONT }
  const runs = (content: JSONContent[] | undefined, size: number, heading: boolean): TextRun[] =>
    (content ?? []).flatMap((node) => {
      if (node.type === 'hardBreak') return [new TextRun({ break: 1 })]
      const marks = new Set(node.marks?.map((mark) => mark.type))
      const bold = heading || marks.has('bold')
      const italics = marks.has('italic')
      return scriptRuns(node.text ?? '').map(
        ({ text, rtl }) =>
          new TextRun({
            text,
            rightToLeft: rtl,
            font,
            size,
            sizeComplexScript: size,
            bold,
            boldComplexScript: bold,
            italics,
            italicsComplexScript: italics,
            strike: marks.has('strike'),
            underline: marks.has('underline') ? {} : undefined,
            language: { value: 'en-US', bidirectional: 'ur-PK' }
          })
      )
    })

  // Spacing after, line height and first-line indent as the PDF's, in twips.
  const spacing = (rtl: boolean): { after: number; line: number } => ({
    after: Math.round(type.spacing * type.size * 20),
    line: Math.round((rtl ? type.lineUrdu : type.lineLatin) * 240)
  })

  const blocks = (nodes: JSONContent[] | undefined, dir: Dir, at: Place): Paragraph[] =>
    (nodes ?? []).flatMap((node): Paragraph[] => {
      switch (node.type) {
        case 'paragraph':
        case 'heading': {
          const level = node.type === 'heading' ? Number(node.attrs?.level) || 1 : 0
          const rtl = (node.attrs?.dir ?? dir) === 'rtl'
          const indent = !at.list && at.indent ? at.indent : 0
          const first =
            !level && !at.list && !at.center ? Math.round(type.indent * type.size * 20) : 0
          return [
            new Paragraph({
              heading: level && !at.plain ? HEADINGS[level - 1] : undefined,
              bidirectional: rtl,
              numbering: at.list,
              indent: indent || first ? { start: indent, firstLine: first } : undefined,
              alignment: at.center
                ? AlignmentType.CENTER
                : type.justify && !level
                  ? AlignmentType.BOTH
                  : undefined,
              spacing: spacing(rtl),
              children: runs(
                node.content,
                Math.round(size * (level ? HEADING_SCALE[level - 1] : 1)),
                level > 0 && level < 4
              )
            })
          ]
        }
        case 'bulletList':
        case 'orderedList': {
          const level = at.list ? at.list.level + 1 : 0
          const list = {
            reference: node.type === 'bulletList' ? 'bullet' : 'number',
            level,
            instance: ++lists
          }
          // Only an item's first paragraph gets the bullet; the rest line up with its text.
          return (node.content ?? []).flatMap((item) =>
            (item.content ?? []).flatMap((child, index) =>
              blocks(
                [child],
                dir,
                index === 0 || child.type?.endsWith('List')
                  ? { ...at, list, indent: undefined }
                  : { ...at, list: undefined, indent: LIST_INDENT * (level + 1) }
              )
            )
          )
        }
        case 'blockquote':
          return blocks(node.content, dir, { ...at, indent: (at.indent ?? 0) + QUOTE_INDENT })
        case 'horizontalRule':
          return [new Paragraph({ thematicBreak: true, bidirectional: dir === 'rtl' })]
        default:
          return blocks(node.content, dir, at)
      }
    })

  const fill = (nodes: JSONContent[] | undefined): void => {
    for (const node of nodes ?? []) {
      if (node.text) node.text = fillFields(node.text, values).text
      fill(node.content)
    }
  }

  // A chapter's or matter item's title, like the PDF's chapter opening. The contents' own title is
  // no heading, so the contents do not list it.
  const opening = (title: string, label: string, dir: Dir, listed = true): Paragraph[] => {
    const align = {
      start: AlignmentType.START,
      center: AlignmentType.CENTER,
      end: AlignmentType.END
    }[chapters.titleAlign]
    const titleSize = Math.round(chapters.titleSize * 2)
    const line = (text: string, heading: boolean, before: number): Paragraph =>
      new Paragraph({
        heading: heading && listed ? HeadingLevel.HEADING_1 : undefined,
        bidirectional: dir === 'rtl',
        alignment: align,
        spacing: { before, after: twips(6) },
        children: runs([{ type: 'text', text }], heading ? titleSize : size, heading)
      })
    return [
      ...(label ? [line(label, false, twips(chapters.sink))] : []),
      ...(title ? [line(title, true, label ? 0 : twips(chapters.sink))] : [])
    ]
  }

  const parts: DocxPart[] = [
    ...matter.front
      .filter((item) => item.on)
      .map((item): DocxPart => ({ ...matterPart(item), section: 'front' })),
    ...texts.map((text, index): DocxPart => ({
      section: 'main',
      title: fromMarkdown(text, book).meta.title,
      number: index + 1,
      text,
      numbered: true,
      oddStart: chapters.begin === 'odd'
    })),
    ...matter.back
      .filter((item) => item.on)
      .map((item): DocxPart => ({ ...matterPart(item), section: 'back' }))
  ]
  function matterPart(item: MatterItem): Omit<DocxPart, 'section'> {
    return {
      title: matterTitle(item, book.lang),
      kind: item.kind,
      text: item.text,
      numbered: item.numbered,
      // As in the PDF: the copyright page is the back of the title page.
      oddStart: chapters.begin === 'odd' && item.kind !== 'copyright'
    }
  }

  // One frame as a paragraph Word places on the page: headers and footers hold them, so they are
  // on every page of the section.
  const frameParagraph = (frame: Frame, part: DocxPart, odd: boolean): Paragraph => {
    const box = frameBox(frame, page, odd, book.dir)
    const fieldValues: Record<string, string> = {
      ...values,
      chapter: part.title,
      section: said.sections[part.section]
    }
    const frameSize = Math.round(frame.size * 2)
    const bold = frame.weight >= 600
    const style = {
      font: frame.font ? { ascii: frame.font, hAnsi: frame.font, cs: URDU_FONT } : font,
      size: frameSize,
      sizeComplexScript: frameSize,
      bold,
      boldComplexScript: bold,
      italics: frame.italic,
      italicsComplexScript: frame.italic,
      color: frame.color.replace('#', '')
    }
    const children = frame.text
      .split(/(\{(?:page|pages)\}|\n)/)
      .filter(Boolean)
      .flatMap((piece): TextRun[] => {
        if (piece === '\n') return [new TextRun({ break: 1 })]
        if (piece === '{page}') return [new TextRun({ ...style, children: [PageNumber.CURRENT] })]
        if (piece === '{pages}') {
          return [new TextRun({ ...style, children: [PageNumber.TOTAL_PAGES] })]
        }
        return scriptRuns(piece.replace(FIELD, (_, name: string) => fieldValues[name] ?? '')).map(
          ({ text, rtl }) => new TextRun({ ...style, text, rightToLeft: rtl })
        )
      })
    return new Paragraph({
      frame: {
        type: 'absolute',
        position: { x: twips(box.left), y: twips(box.top) },
        width: twips(box.width),
        height: twips(box.height),
        anchor: { horizontal: FrameAnchorType.PAGE, vertical: FrameAnchorType.PAGE }
      },
      alignment: ALIGN[physicalAlign(frame.align, page, odd, book.dir)],
      children
    })
  }

  // Headers carry the frames at the top of the page, footers those at the bottom.
  const frames = (
    layout: string,
    part: DocxPart,
    odd: boolean,
    edge: Frame['anchorY']
  ): { children: Paragraph[] } => {
    const children = layoutFrames(format.layouts, layout)
      .filter((frame) => frame.anchorY === edge)
      .filter((frame) => frame.side === 'all' || (frame.side === 'odd') === odd)
      .filter((frame) => part.numbered || !frame.text.includes('{page}'))
      .map((frame) => frameParagraph(frame, part, odd))
    return { children: children.length ? children : [new Paragraph({})] }
  }

  const started = new Set<string>()
  const wordSections = parts.map((part, index): ISectionOptions => {
    const { meta, doc } = fromMarkdown(part.text, book)
    const dir = meta.dir
    // Fields are filled in the text, after parsing, so a value is never read as Markdown.
    if (part.kind) fill(doc.content)
    const plain = ['title', 'copyright', 'dedication', 'epigraph'].includes(part.kind ?? '')
    const label =
      part.number && chapters.label
        ? said.chapter(formatNumber(part.number, chapters.labelStyle))
        : ''
    const children = [
      ...(plain
        ? []
        : opening(
            part.number && !chapters.title ? '' : part.title,
            label,
            part.number ? dir : book.dir,
            part.kind !== 'toc'
          )),
      ...(part.kind === 'toc'
        ? [new TableOfContents(part.title, { hyperlink: true, headingStyleRange: '1-1' })]
        : blocks(doc.content, dir, {
            plain,
            center: part.kind === 'title' || part.kind === 'dedication' || part.kind === 'epigraph'
          }))
    ]
    const numbers = sections[part.section]
    // The section's numbering restarts at its first part.
    const first = !started.has(part.section)
    started.add(part.section)
    const header = (role: 'opening' | 'body', odd: boolean): Header =>
      new Header(frames(numbers[role], part, odd, 'top'))
    const footer = (role: 'opening' | 'body', odd: boolean): Footer =>
      new Footer(frames(numbers[role], part, odd, 'bottom'))
    return {
      properties: {
        type:
          index === 0 ? undefined : part.oddStart ? SectionType.ODD_PAGE : SectionType.NEXT_PAGE,
        titlePage: true,
        page: {
          size: {
            width: twips(page.width),
            height: twips(page.height),
            orientation:
              page.width > page.height ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
          },
          margin: {
            top: twips(page.margins.top),
            bottom: twips(page.margins.bottom),
            left: twips(page.margins.inside),
            right: twips(page.margins.outside),
            gutter: twips(page.margins.gutter),
            header: 0,
            footer: 0
          },
          pageNumbers: {
            start: first && numbers.restart ? numbers.start : undefined,
            formatType: NUMBER_FORMATS[numbers.style]
          }
        }
      },
      headers: {
        first: header('opening', true),
        default: header('body', true),
        even: header('body', false)
      },
      footers: {
        first: footer('opening', true),
        default: footer('body', true),
        even: footer('body', false)
      },
      children: children.length ? children : [new Paragraph({})]
    }
  })
  // Word's heading styles, for its outline, but black and plain like the editor's headings.
  const plainStyle = { run: { color: '000000', italics: false } }
  const styles = {
    default: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`heading${n}`, plainStyle]))
  }
  const document = new Document({
    title: book.title,
    creator: matter.author || undefined,
    numbering,
    styles,
    sections: wordSections,
    evenAndOddHeaderAndFooters: true,
    // The contents are filled in when Word opens the file.
    features: { updateFields: parts.some((part) => part.kind === 'toc') }
  })
  const docx = new Uint8Array(await Packer.toArrayBuffer(document))
  return page.facing ? mirrorMargins(docx) : docx
}
