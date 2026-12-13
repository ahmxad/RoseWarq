import type { JSONContent } from '@tiptap/core'
import loraLicense from '@fontsource-variable/lora/LICENSE?raw'
import loraItalic from '@fontsource-variable/lora/files/lora-latin-wght-italic.woff2?url'
import loraNormal from '@fontsource-variable/lora/files/lora-latin-wght-normal.woff2?url'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { type CompileFile, compileDefaults, type MatterItem } from '../../../shared/compile'
import { readTitle } from '../../../shared/frontMatter'
import type { Book, Dir } from '../../../shared/types'
import nastaliqLicense from '../assets/fonts/OFL.txt?raw'
import nastaliq from '../assets/fonts/NotoNastaliqUrdu.ttf?url'
import { fromMarkdown } from '../book/markdown'
import { fillFields } from '../compile/layouts'
import { formatNumber } from '../compile/pages'
import { bookWords, matterTitle } from '../compile/words'

export interface FontFile {
  name: string
  type: string
  data: Uint8Array
}

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const MARKS: Record<string, string> = { bold: 'strong', italic: 'em', strike: 's', underline: 'u' }

const inline = (nodes: JSONContent[] | undefined): string =>
  (nodes ?? [])
    .map((node) => {
      if (node.type === 'hardBreak') return '<br/>'
      const tags = (node.marks ?? []).map((mark) => MARKS[mark.type]).filter(Boolean)
      return (
        tags.map((tag) => `<${tag}>`).join('') +
        escape(node.text ?? '') +
        tags
          .reverse()
          .map((tag) => `</${tag}>`)
          .join('')
      )
    })
    .join('')

// The direction of a block's first paragraph or heading, if it has one.
const firstDir = (node: JSONContent): Dir | undefined =>
  node.attrs?.dir ?? node.content?.map(firstDir).find(Boolean)

const langAttrs = (lang: string): string => ` xml:lang="${lang}" lang="${lang}"`

// One chapter's text as XHTML. `dir` and `lang` are written only where they differ from the block
// around them, as in the editor.
export function chapterXhtml(doc: JSONContent, dir: Dir, lang: string): string {
  const blocks = (nodes: JSONContent[] | undefined, around: Dir): string =>
    (nodes ?? [])
      .map((node) => {
        const own = firstDir(node) ?? around
        const dirAttr = own === around ? '' : ` dir="${own}"`
        const nodeLang = node.attrs?.lang
        const attrs = dirAttr + (nodeLang && nodeLang !== lang ? langAttrs(nodeLang) : '')
        switch (node.type) {
          case 'paragraph':
            return `<p${attrs}>${inline(node.content)}</p>`
          case 'heading': {
            const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6)
            return `<h${level}${attrs}>${inline(node.content)}</h${level}>`
          }
          case 'bulletList':
          case 'orderedList': {
            const tag = node.type === 'bulletList' ? 'ul' : 'ol'
            const start = Number(node.attrs?.start ?? 1)
            const items = (node.content ?? [])
              .map((item) => {
                const itemDir = firstDir(item) ?? own
                return `<li${itemDir === own ? '' : ` dir="${itemDir}"`}>${blocks(item.content, itemDir)}</li>`
              })
              .join('')
            return `<${tag}${dirAttr}${tag === 'ol' && start !== 1 ? ` start="${start}"` : ''}>${items}</${tag}>`
          }
          case 'blockquote':
            return `<blockquote${dirAttr}>${blocks(node.content, own)}</blockquote>`
          case 'horizontalRule':
            return '<hr/>'
          default:
            return blocks(node.content, around)
        }
      })
      .join('\n')
  return blocks(doc.content, dir)
}

const xhtml = (title: string, lang: string, dir: Dir, css: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"${langAttrs(lang)} dir="${dir}">
<head><meta charset="UTF-8"/><title>${escape(title)}</title><link rel="stylesheet" type="text/css" href="${css}"/></head>
<body>
${body}
</body>
</html>
`

// The fonts the book uses, from the app's own files. Not in bookEpub, so that it can run in tests.
export async function bookFonts(book: Book): Promise<FontFile[]> {
  const files = [{ name: 'NotoNastaliqUrdu.ttf', type: 'font/ttf', url: nastaliq }]
  if (book.font.startsWith('Lora')) {
    files.push({ name: 'Lora-normal.woff2', type: 'font/woff2', url: loraNormal })
    files.push({ name: 'Lora-italic.woff2', type: 'font/woff2', url: loraItalic })
  }
  return Promise.all(
    files.map(async ({ url, ...file }) => ({
      ...file,
      data: new Uint8Array(await (await fetch(url)).arrayBuffer())
    }))
  )
}

// The book's typography for e-readers: line heights, spacing and chapter titles. Readers choose
// the text size and the page.
const style = (fonts: FontFile[], file: CompileFile): string => {
  const { type, chapters } = file.format
  return (
    fonts
      .map(({ name }) => {
        const [family, italic] = name.startsWith('Lora')
          ? ['Lora', name.includes('italic')]
          : ['Noto Nastaliq Urdu', false]
        return `@font-face { font-family: '${family}'; font-style: ${italic ? 'italic' : 'normal'}; font-weight: 400 700; src: url(fonts/${name}); }`
      })
      .join('\n') +
    `
body { font-family: 'Noto Nastaliq Urdu', serif; line-height: ${type.lineUrdu}; }
:lang(en) { font-family: 'Lora', 'Noto Nastaliq Urdu', serif; line-height: ${type.lineLatin}; }
p { margin-block: 0 ${type.spacing}em; text-indent: ${type.indent}em;${type.justify ? ' text-align: justify;' : ''} }
h1 { text-align: ${chapters.titleAlign}; }
.chapter-label { text-align: ${chapters.titleAlign}; text-indent: 0; margin-block: 2em 0.5em; }
.matter-title, .matter-dedication, .matter-epigraph { text-align: center; }
.matter-title p, .matter-dedication p, .matter-epigraph p { text-indent: 0; text-align: center; }
ul, ol { padding-inline-start: 1.5em; }
blockquote { margin-inline: 0; padding-inline-start: 1em; border-inline-start: 3px solid #999; }
pre { white-space: pre-wrap; font-family: serif; line-height: 1.4; }
`
  )
}

// The whole book as an EPUB 3 file: one XHTML file per chapter and per front or back matter item,
// the fonts embedded with their license. Reflowable: page settings and frames are left out.
export function bookEpub(
  texts: string[],
  book: Book,
  fonts: FontFile[],
  compile: CompileFile = compileDefaults
): Uint8Array {
  const { lang, dir } = book
  const { matter, format } = compile
  const said = bookWords(lang)
  const today = new Date()
  const values = {
    book: book.title,
    author: matter.author,
    date: today.toLocaleDateString(lang),
    year: String(today.getFullYear())
  }
  // Fields are filled in the text, after parsing, so a value is never read as Markdown.
  const fill = (nodes: JSONContent[] | undefined): void => {
    for (const node of nodes ?? []) {
      if (node.text) node.text = fillFields(node.text, values).text
      fill(node.content)
    }
  }
  const chapters = texts.map((text, index) => {
    const { meta, doc } = fromMarkdown(text, book)
    const title = readTitle(text) || `Chapter ${index + 1}`
    const name = `chapter-${index + 1}.xhtml`
    const label = format.chapters.label
      ? `<p class="chapter-label">${escape(said.chapter(formatNumber(index + 1, format.chapters.labelStyle)))}</p>\n`
      : ''
    // The title has the chapter's direction and language, from the root element.
    const heading = format.chapters.title ? `<h1>${escape(title)}</h1>\n` : ''
    const body = label + heading + chapterXhtml(doc, meta.dir, meta.lang)
    return { name, title, file: xhtml(title, meta.lang, meta.dir, 'style.css', body) }
  })
  const matterFiles = (
    place: 'front' | 'back'
  ): { name: string; title: string; item: MatterItem }[] =>
    matter[place]
      .filter((item) => item.on)
      // Numbered, not named by id: ids come from the settings file and are not file names.
      .map((item, index) => ({
        name: `${place}-${index + 1}.xhtml`,
        title: matterTitle(item, lang),
        item
      }))
  const front = matterFiles('front')
  const back = matterFiles('back')
  const reading = [...front, ...chapters, ...back]
  const matterFile = ({ title, item }: (typeof front)[number], index: number): string => {
    if (item.kind === 'toc') {
      const links = reading
        .slice(index + 1)
        .map(({ name, title }) => `<li><a href="${name}" dir="auto">${escape(title)}</a></li>`)
        .join('\n')
      return xhtml(
        title,
        lang,
        dir,
        'style.css',
        `<h1>${escape(title)}</h1>\n<ol>\n${links}\n</ol>`
      )
    }
    const { meta, doc } = fromMarkdown(item.text, book)
    fill(doc.content)
    const text = chapterXhtml(doc, meta.dir, meta.lang)
    const plain = ['title', 'copyright', 'dedication', 'epigraph'].includes(item.kind)
    const body = plain
      ? `<section class="matter-${item.kind}">\n${text}\n</section>`
      : `<h1>${escape(title)}</h1>\n${text}`
    return xhtml(title, meta.lang, meta.dir, 'style.css', body)
  }
  const extra = [...front, ...back].map((each) => ({
    name: each.name,
    file: matterFile(each, reading.indexOf(each))
  }))
  // Landmarks link only pages in the reading order (EPUBCheck RSC-011).
  const contents = front.find((each) => each.item.kind === 'toc')
  const landmarks = [
    ...(contents ? [['toc', contents.name, contents.title]] : []),
    ...(chapters.length ? [['bodymatter', chapters[0].name, chapters[0].title]] : [])
  ]
    .map(
      ([type, href, title]) => `<li><a epub:type="${type}" href="${href}">${escape(title)}</a></li>`
    )
    .join('\n')
  const toc = [...reading, { name: 'licenses.xhtml', title: 'Font licenses' }]
    .map(({ name, title }) => `<li><a href="${name}" dir="auto">${escape(title)}</a></li>`)
    .join('\n')
  const nav = xhtml(
    book.title,
    lang,
    dir,
    'style.css',
    `<nav epub:type="toc" id="toc"><h1 dir="auto">${escape(book.title)}</h1><ol>\n${toc}\n</ol></nav>
<nav epub:type="landmarks" hidden="hidden"><ol>
${landmarks}
</ol></nav>`
  )
  const licenses = xhtml(
    'Font licenses',
    'en',
    'ltr',
    'style.css',
    `<pre>${escape(nastaliqLicense)}</pre>` +
      (fonts.some((font) => font.name.startsWith('Lora'))
        ? `<pre>${escape(loraLicense)}</pre>`
        : '')
  )
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  const item = (id: string, href: string, type: string, extra = ''): string =>
    `<item id="${id}" href="${href}" media-type="${type}"${extra}/>`
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${lang}" dir="${dir}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">urn:uuid:${crypto.randomUUID()}</dc:identifier>
<dc:title>${escape(book.title)}</dc:title>
<dc:language>${lang}</dc:language>
${matter.author ? `<dc:creator>${escape(matter.author)}</dc:creator>\n` : ''}<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest>
${item('nav', 'nav.xhtml', 'application/xhtml+xml', ' properties="nav"')}
${item('style', 'style.css', 'text/css')}
${reading.map(({ name }) => item(name.replace('.xhtml', ''), name, 'application/xhtml+xml')).join('\n')}
${item('licenses', 'licenses.xhtml', 'application/xhtml+xml')}
${fonts.map(({ name, type }, index) => item(`font-${index + 1}`, `fonts/${name}`, type)).join('\n')}
</manifest>
<spine${dir === 'rtl' ? ' page-progression-direction="rtl"' : ''}>
${reading.map(({ name }) => `<itemref idref="${name.replace('.xhtml', '')}"/>`).join('\n')}
<itemref idref="licenses" linear="no"/>
</spine>
</package>
`
  const files: Zippable = {
    // First and stored, so readers can tell the file type from its first bytes.
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="EPUB/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`),
    'EPUB/content.opf': strToU8(opf),
    'EPUB/nav.xhtml': strToU8(nav),
    'EPUB/style.css': strToU8(style(fonts, compile)),
    'EPUB/licenses.xhtml': strToU8(licenses)
  }
  for (const { name, file } of [...chapters, ...extra]) files[`EPUB/${name}`] = strToU8(file)
  for (const { name, data } of fonts) files[`EPUB/fonts/${name}`] = data
  return zipSync(files, { level: 9 })
}
