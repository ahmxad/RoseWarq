import type { JSONContent } from '@tiptap/core'
import { frontMatter, readTitle, splitChapter, withTitle } from '../../../shared/frontMatter'
import languages from '../../../shared/languages.json'
import type { Book, Dir, ImportSource } from '../../../shared/types'
import { firstStrongDir, langFor } from '../editor/direction'
import { bookSchema } from '../editor/extensions'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from './markdown'
import { docWords } from './wordCount'

// What the preview says about a file; the chapter keeps all of its text in every case.
export type ImportWarning =
  // Front matter keys RoseWarq does not use; they stay in the file.
  | { kind: 'frontMatter'; keys: string[] }
  // A chapter language RoseWarq does not have; the book's language is used.
  | { kind: 'language'; lang: string }
  // Content the editor cannot keep (tables, images, code, HTML…): it opens read-only.
  | { kind: 'lossy' }
  // Text file: reading the chapter back does not give exactly the file's text.
  | { kind: 'changed' }
  | { kind: 'empty' }

export interface ImportItem {
  name: string
  format: 'md' | 'txt'
  title: string
  // The chapter file to write; chapterText() sets the title the writer chose.
  text: string
  words: number
  dir: Dir
  excerpt: string
  warnings: ImportWarning[]
}

type BookDefaults = Pick<Book, 'lang' | 'dir'>

const KNOWN_KEYS = ['title', 'lang', 'dir']
const EXCERPT = 160

export const cleanTitle = (title: string): string =>
  // eslint-disable-next-line no-control-regex
  title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()

export const titleFromName = (name: string): string => cleanTitle(name.replace(/\.[^.]*$/, ''))

// The chapter file with the title the writer chose in the preview.
export const chapterText = (item: ImportItem, title: string): string =>
  withTitle(item.text, cleanTitle(title))

const lines = (text: string): string => text.replace(/\r\n?/g, '\n')

// The direction of the first strong letter, as typing would decide it, else the book's.
function defaults(text: string, book: BookDefaults): Omit<ChapterMeta, 'title'> {
  const dir = firstStrongDir(text) ?? book.dir
  return { lang: langFor(dir, book.lang), dir }
}

// Each paragraph and heading gets the direction of its first strong letter, as if typed.
function detectDirections(node: JSONContent, bookLang: string): JSONContent {
  if (node.type !== 'paragraph' && node.type !== 'heading') {
    return node.content
      ? { ...node, content: node.content.map((child) => detectDirections(child, bookLang)) }
      : node
  }
  const text = (node.content ?? []).map((child) => child.text ?? '').join('')
  const dir = firstStrongDir(text)
  return dir ? { ...node, attrs: { ...node.attrs, dir, lang: langFor(dir, bookLang) } } : node
}

function summary(
  doc: JSONContent,
  meta: Omit<ChapterMeta, 'title'>
): Pick<ImportItem, 'words' | 'excerpt'> {
  const node = bookSchema(meta.lang, meta.dir).nodeFromJSON(doc)
  const text = node.textBetween(0, node.content.size, ' ', ' ')
  return { words: docWords(node), excerpt: text.slice(0, EXCERPT).trim() }
}

function markdownItem(name: string, source: string, book: BookDefaults): ImportItem {
  const file = lines(source).replace(/^\uFEFF/, '')
  const { values, body } = splitChapter(file)
  const warnings: ImportWarning[] = []
  const keys = [...values.keys()].filter((key) => key && !KNOWN_KEYS.includes(key))
  if (keys.length) warnings.push({ kind: 'frontMatter', keys })
  const lang = values.get('lang')
  if (lang && !languages.some((l) => l.code === lang)) warnings.push({ kind: 'language', lang })
  const title = cleanTitle(readTitle(file)) || titleFromName(name)
  const fallback = defaults(body, book)
  // Throws for a chapter nested too deep to open.
  const { meta, doc } = fromMarkdown(file, fallback)
  let text: string
  if (!isLossless(file, fallback)) {
    warnings.push({ kind: 'lossy' })
    // As it is, so nothing is lost; only a title is added.
    text = values.size ? withTitle(file, title) : frontMatter(title, meta.lang, meta.dir) + file
  } else if (values.has('lang') || values.has('dir') || file.includes('<!-- rw ')) {
    // Already a RoseWarq chapter: its directions are the writer's.
    text = withTitle(file, title)
  } else {
    text = toMarkdown(detectDirections(doc, book.lang), { ...meta, title })
  }
  const parsed = fromMarkdown(text, fallback)
  return { name, format: 'md', title, text, dir: meta.dir, warnings, ...summary(parsed.doc, meta) }
}

// Blank lines separate paragraphs; a single newline is a line break inside one.
function textItem(name: string, source: string, book: BookDefaults): ImportItem {
  const file = lines(source).replace(/^\uFEFF/, '')
  const paragraphs = file
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.replace(/^\n+|\n+$/g, ''))
    .filter((paragraph) => paragraph.trim())
  const meta = { title: titleFromName(name), ...defaults(file, book) }
  const doc: JSONContent = {
    type: 'doc',
    content: paragraphs.map((paragraph) => {
      const dir = firstStrongDir(paragraph) ?? meta.dir
      return {
        type: 'paragraph',
        attrs: { lang: langFor(dir, book.lang), dir, dirSet: 'auto' },
        content: paragraph
          .split('\n')
          .flatMap((line, i) => [
            ...(i ? [{ type: 'hardBreak' }] : []),
            ...(line ? [{ type: 'text', text: line }] : [])
          ])
      }
    })
  }
  const text = toMarkdown(doc, meta)
  const warnings: ImportWarning[] = []
  // Read back as the editor will: any difference from the file is reported, never hidden.
  const back = bookSchema(meta.lang, meta.dir).nodeFromJSON(fromMarkdown(text, meta).doc)
  const read = back.textBetween(0, back.content.size, '\n\n', '\n')
  if (read !== paragraphs.join('\n\n')) warnings.push({ kind: 'changed' })
  return {
    name,
    format: 'txt',
    title: meta.title,
    text,
    dir: meta.dir,
    warnings,
    ...summary(doc, meta)
  }
}

// A picked file as a chapter to preview, or the reason it cannot be one.
export function prepareImport(
  source: ImportSource,
  book: BookDefaults
): ImportItem | { name: string; error: string } {
  if (source.error !== undefined) return source
  try {
    const item = (source.format === 'md' ? markdownItem : textItem)(source.name, source.text, book)
    if (!item.words) item.warnings.push({ kind: 'empty' })
    return item
  } catch (error) {
    return { name: source.name, error: (error as Error).message }
  }
}
