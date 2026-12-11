import { extensions, generateHTML } from '@tiptap/core'
import type { Book } from '../../../shared/types'
import { fromMarkdown } from '../book/markdown'
import { bookExtensions } from '../editor/extensions'

// A chapter as the editor shows it, as HTML. The serializer escapes all text.
export function chapterHtml(text: string, book: Book): string {
  const { meta, doc } = fromMarkdown(text, book)
  // The editor adds TextDirection by itself; outside an editor it must be added here.
  const direction = extensions.TextDirection.configure({ direction: meta.dir })
  return generateHTML(doc, [...bookExtensions(meta.lang), direction])
}
