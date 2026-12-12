import type { JSONContent } from '@tiptap/core'
import {
  AlignmentType,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  TextRun,
  type INumberingOptions
} from 'docx'
import languages from '../../../shared/languages.json'
import type { Book, Dir } from '../../../shared/types'
import { fromMarkdown } from '../book/markdown'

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
// Sizes in half-points: 14 pt like the PDF; headings as in the editor (1.6, 1.35, 1.15 em).
const SIZE = 28
const HEADING_SIZES = [45, 38, 32, SIZE, SIZE, SIZE]
const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6
]
// 1 cm per quote level, in twentieths of a point; list levels as Word indents them.
const QUOTE_INDENT = 567
const LIST_INDENT = 720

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
}

// The whole book as a .docx file: one section, so one new page, per chapter. Word reads the
// complex-script font, size, bold and italic of right-to-left runs apart from the Latin ones.
export async function bookDocx(texts: string[], book: Book): Promise<Uint8Array> {
  const englishFont = book.font.replace(' Variable', '')
  // Each list gets its own instance, so every numbered list starts at 1.
  let lists = 0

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
            font: { ascii: englishFont, hAnsi: englishFont, cs: URDU_FONT },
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

  const blocks = (nodes: JSONContent[] | undefined, dir: Dir, at: Place): Paragraph[] =>
    (nodes ?? []).flatMap((node): Paragraph[] => {
      switch (node.type) {
        case 'paragraph':
        case 'heading': {
          const level = node.type === 'heading' ? Number(node.attrs?.level) || 1 : 0
          return [
            new Paragraph({
              heading: level ? HEADINGS[level - 1] : undefined,
              bidirectional: (node.attrs?.dir ?? dir) === 'rtl',
              numbering: at.list,
              indent: !at.list && at.indent ? { start: at.indent } : undefined,
              children: runs(
                node.content,
                level ? HEADING_SIZES[level - 1] : SIZE,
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
                  ? { list }
                  : { indent: LIST_INDENT * (level + 1) }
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

  const sections = texts.map((text) => {
    const { meta, doc } = fromMarkdown(text, book)
    const children = blocks(doc.content, meta.dir, {})
    return {
      // A4 margins as in the PDF: 2 cm top and bottom, 2.2 cm at the sides.
      properties: { page: { margin: { top: 1134, bottom: 1134, left: 1247, right: 1247 } } },
      children: children.length ? children : [new Paragraph({})]
    }
  })
  // Word's heading styles, for its outline, but black and plain like the editor's headings.
  const plain = { run: { color: '000000', italics: false } }
  const styles = {
    default: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`heading${n}`, plain]))
  }
  const document = new Document({ title: book.title, numbering, styles, sections })
  return new Uint8Array(await Packer.toArrayBuffer(document))
}
