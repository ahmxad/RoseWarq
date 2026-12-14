import type { JSONContent } from '@tiptap/core'
import type { Book } from '../../../shared/types'
import { fromMarkdown } from '../book/markdown'
import { firstStrongDir, langFor } from '../editor/direction'
import { fillFields } from './layouts'

// Front and back matter is typed without direction marks: each paragraph and heading takes the
// direction of its first letter, as the editor gives a new paragraph.
export function autoDirections(nodes: JSONContent[] | undefined, bookLang: string): void {
  for (const node of nodes ?? []) {
    if (node.type === 'paragraph' || node.type === 'heading') {
      const dir = firstStrongDir((node.content ?? []).map((each) => each.text ?? '').join(''))
      if (dir) node.attrs = { ...node.attrs, dir, lang: langFor(dir, bookLang) }
    } else autoDirections(node.content, bookLang)
  }
}

// The fields a matter item's text may use.
export const matterValues = (book: Book, author: string): Record<string, string> => {
  const today = new Date()
  return {
    book: book.title,
    author,
    date: today.toLocaleDateString(book.lang),
    year: String(today.getFullYear())
  }
}

// A matter item's Markdown with its fields filled in the text, after parsing, so a value is never
// read as Markdown ("A. Writer" stays a name, not a list), then its directions.
export function matterDoc(
  text: string,
  book: Book,
  values: Record<string, string>
): ReturnType<typeof fromMarkdown> {
  const parsed = fromMarkdown(text, book)
  const fill = (nodes: JSONContent[] | undefined): void => {
    for (const node of nodes ?? []) {
      if (node.text) node.text = fillFields(node.text, values).text
      fill(node.content)
      // A field with no value leaves no text behind: ProseMirror refuses an empty text node.
      if (node.content)
        node.content = node.content.filter((each) => each.type !== 'text' || each.text)
    }
  }
  fill(parsed.doc.content)
  autoDirections(parsed.doc.content, book.lang)
  return parsed
}
