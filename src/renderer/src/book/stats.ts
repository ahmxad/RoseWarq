import type { Node } from '@tiptap/pm/model'
import { bookSchema } from '../editor/extensions'
import { type ChapterMeta, fromMarkdown } from './markdown'
import { countWords } from './wordCount'

const graphemes = new Intl.Segmenter('ur', { granularity: 'grapheme' })

export interface TextStats {
  words: number
  // What a reader sees as one character: a letter with its marks counts once.
  chars: number
  charsNoSpaces: number
}

export interface DocStats extends TextStats {
  // Non-empty paragraphs and headings.
  paragraphs: number
  headings: number
  // Words of each scene in order; [] for a plain chapter or a sum of chapters.
  scenes: number[]
}

export function textStats(text: string): TextStats {
  let chars = 0
  let spaces = 0
  for (const { segment } of graphemes.segment(text)) {
    chars++
    if (/^\s+$/u.test(segment)) spaces++
  }
  return { words: countWords(text), chars, charsNoSpaces: chars - spaces }
}

// The chapter as the editor holds it, unsaved changes included. Blocks are not joined by a
// character, so paragraph breaks are not counted as characters.
export function docStats(doc: Node): DocStats {
  const stats: DocStats = {
    words: 0,
    chars: 0,
    charsNoSpaces: 0,
    paragraphs: 0,
    headings: 0,
    scenes: []
  }
  doc.descendants((node) => {
    if (node.type.name === 'scene') stats.scenes.push(0)
    if (!node.isTextblock) return true
    if (node.content.size === 0) return false
    const block = textStats(node.textBetween(0, node.content.size, undefined, ' '))
    stats.words += block.words
    if (stats.scenes.length) stats.scenes[stats.scenes.length - 1] += block.words
    stats.chars += block.chars
    stats.charsNoSpaces += block.charsNoSpaces
    if (node.type.name === 'heading') stats.headings++
    else stats.paragraphs++
    return false
  })
  return stats
}

// A chapter file, read the same way the editor reads it.
export function chapterStats(file: string, book: Omit<ChapterMeta, 'title'>): DocStats {
  const { doc } = fromMarkdown(file, book)
  return docStats(bookSchema(book.lang, book.dir).nodeFromJSON(doc))
}

export const addStats = (a: DocStats, b: DocStats): DocStats => ({
  words: a.words + b.words,
  chars: a.chars + b.chars,
  charsNoSpaces: a.charsNoSpaces + b.charsNoSpaces,
  paragraphs: a.paragraphs + b.paragraphs,
  headings: a.headings + b.headings,
  scenes: []
})
