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
      .body.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/&nbsp;/g, ' ')
  )
