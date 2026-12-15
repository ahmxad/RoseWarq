import type { Node } from '@tiptap/pm/model'
import { splitChapter } from '../../../shared/frontMatter'

const segmenter = new Intl.Segmenter('ur', { granularity: 'word' })

export function countWords(text: string): number {
  let count = 0
  for (const part of segmenter.segment(text)) if (part.isWordLike) count++
  return count
}

// Words in a chapter file, without its front matter, direction markers and empty-line markers.
export const chapterWords = (text: string): number =>
  countWords(
    splitChapter(text)
      // A space, not '', so removed markers cannot join into a new one or glue words together.
      .body.replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/&nbsp;/g, ' ')
  )

// Words as the editor counts them: each block's text, blocks apart.
export const docWords = (doc: Node): number =>
  countWords(doc.textBetween(0, doc.content.size, '\n', ' '))
