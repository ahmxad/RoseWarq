import { extensions, getSchema } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import { Transform } from '@tiptap/pm/transform'
import type { Dir } from '../../../shared/types'
import { bookExtensions } from '../editor/extensions'
import { findMatches, type FindOptions, replaceMatches } from '../editor/find'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from './markdown'
import { chapterWords } from './wordCount'

// A match with a little text on each side, for the preview.
export interface Sample {
  before: string
  match: string
  after: string
}

export type ChapterReplace =
  | { kind: 'change'; count: number; samples: Sample[]; text: string; words: [number, number] }
  // The file has content the editor cannot keep (or cannot open), so it is never rewritten here.
  | { kind: 'skipped'; count: number }
  | { kind: 'none' }

const SAMPLES = 3
const CONTEXT = 30

const schemas = new Map<string, Schema>()
// The editor's schema for a book, with the `dir` attribute the editor adds.
const schemaFor = (lang: string, dir: Dir): Schema => {
  const key = `${lang},${dir}`
  if (!schemas.has(key)) {
    schemas.set(
      key,
      getSchema([...bookExtensions(lang), extensions.TextDirection.configure({ direction: dir })])
    )
  }
  return schemas.get(key)!
}

// What replacing `query` by `by` does to one chapter file, through the same Markdown reader and
// writer as the editor: never a text replacement on the Markdown itself.
export function replaceInChapter(
  file: string,
  book: Omit<ChapterMeta, 'title'>,
  query: string,
  options: FindOptions,
  by: string
): ChapterReplace {
  let parsed: ReturnType<typeof fromMarkdown>
  try {
    parsed = fromMarkdown(file, book)
  } catch {
    return { kind: 'skipped', count: 0 }
  }
  const { meta, doc: json } = parsed
  const doc = schemaFor(book.lang, book.dir).nodeFromJSON(json)
  const matches = findMatches(doc, query, options)
  if (!matches.length) return { kind: 'none' }
  if (!isLossless(file, book)) return { kind: 'skipped', count: matches.length }
  const samples = matches.slice(0, SAMPLES).map(({ from, to }) => {
    const $from = doc.resolve(from)
    const start = $from.start()
    const end = $from.end()
    return {
      before: doc.textBetween(Math.max(start, from - CONTEXT), from, undefined, ' '),
      match: doc.textBetween(from, to),
      after: doc.textBetween(to, Math.min(end, to + CONTEXT), undefined, ' ')
    }
  })
  const changed = replaceMatches(new Transform(doc), matches, by).doc
  const text = toMarkdown(changed.toJSON(), meta)
  return {
    kind: 'change',
    count: matches.length,
    samples,
    text,
    words: [chapterWords(file), chapterWords(text)]
  }
}
