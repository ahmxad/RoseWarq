import type { JSONContent } from '@tiptap/core'
import loraLicense from '@fontsource-variable/lora/LICENSE?raw'
import loraItalic from '@fontsource-variable/lora/files/lora-latin-wght-italic.woff2?url'
import loraNormal from '@fontsource-variable/lora/files/lora-latin-wght-normal.woff2?url'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { readTitle } from '../../../shared/frontMatter'
import type { Book, Dir } from '../../../shared/types'
import nastaliqLicense from '../assets/fonts/OFL.txt?raw'
import nastaliq from '../assets/fonts/NotoNastaliqUrdu.ttf?url'
import { fromMarkdown } from '../book/markdown'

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

const style = (fonts: FontFile[]): string =>
  fonts
    .map(({ name }) => {
      const [family, italic] = name.startsWith('Lora')
        ? ['Lora', name.includes('italic')]
        : ['Noto Nastaliq Urdu', false]
      return `@font-face { font-family: '${family}'; font-style: ${italic ? 'italic' : 'normal'}; font-weight: 400 700; src: url(fonts/${name}); }`
    })
    .join('\n') +
  `
body { font-family: 'Noto Nastaliq Urdu', serif; line-height: 2.2; }
:lang(en) { font-family: 'Lora', 'Noto Nastaliq Urdu', serif; line-height: 1.6; }
ul, ol { padding-inline-start: 1.5em; }
blockquote { margin-inline: 0; padding-inline-start: 1em; border-inline-start: 3px solid #999; }
pre { white-space: pre-wrap; font-family: serif; line-height: 1.4; }
`

// The whole book as an EPUB 3 file: one XHTML file per chapter, the fonts embedded with their license.
export function bookEpub(texts: string[], book: Book, fonts: FontFile[]): Uint8Array {
  const { lang, dir } = book
  const chapters = texts.map((text, index) => {
    const { meta, doc } = fromMarkdown(text, book)
    const title = readTitle(text) || `Chapter ${index + 1}`
    const name = `chapter-${index + 1}.xhtml`
    // The title has the chapter's direction and language, from the root element.
    const body = `<h1>${escape(title)}</h1>\n${chapterXhtml(doc, meta.dir, meta.lang)}`
    return { name, title, file: xhtml(title, meta.lang, meta.dir, 'style.css', body) }
  })
  const toc = [...chapters, { name: 'licenses.xhtml', title: 'Font licenses' }]
    .map(({ name, title }) => `<li><a href="${name}" dir="auto">${escape(title)}</a></li>`)
    .join('\n')
  const nav = xhtml(
    book.title,
    lang,
    dir,
    'style.css',
    `<nav epub:type="toc" id="toc"><h1 dir="auto">${escape(book.title)}</h1><ol>\n${toc}\n</ol></nav>`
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
<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest>
${item('nav', 'nav.xhtml', 'application/xhtml+xml', ' properties="nav"')}
${item('style', 'style.css', 'text/css')}
${chapters.map(({ name }, index) => item(`chapter-${index + 1}`, name, 'application/xhtml+xml')).join('\n')}
${item('licenses', 'licenses.xhtml', 'application/xhtml+xml')}
${fonts.map(({ name, type }, index) => item(`font-${index + 1}`, `fonts/${name}`, type)).join('\n')}
</manifest>
<spine${dir === 'rtl' ? ' page-progression-direction="rtl"' : ''}>
${chapters.map((_, index) => `<itemref idref="chapter-${index + 1}"/>`).join('\n')}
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
    'EPUB/style.css': strToU8(style(fonts)),
    'EPUB/licenses.xhtml': strToU8(licenses)
  }
  for (const { name, file } of chapters) files[`EPUB/${name}`] = strToU8(file)
  for (const { name, data } of fonts) files[`EPUB/fonts/${name}`] = data
  return zipSync(files, { level: 9 })
}
