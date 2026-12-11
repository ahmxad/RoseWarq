// Text handling for the search index. No Electron or SQLite here, so it can be tested.
import { splitChapter } from '../shared/frontMatter'

// Arabic yeh, kaf and heh become their Urdu forms. ھ and the alef forms (آ is its own letter) stay.
const LETTERS: Record<string, string> = {
  '\u064A': '\u06CC',
  '\u0643': '\u06A9',
  '\u0647': '\u06C1'
}
const ARABIC = /[\u064A\u0643\u0647]/g
// Harakat, superscript alef, tatweel, ZWNJ and ZWJ.
const REMOVED = /[\u064B-\u065F\u0670\u0640\u200C\u200D]/g
const isRemoved = new RegExp(REMOVED.source)
// Arabic-Indic and Extended Arabic-Indic (Persian/Urdu) digits.
const DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g

// Matching only: the book text is never changed.
export const normalize = (text: string): string =>
  text
    .replace(REMOVED, '')
    .replace(DIGITS, (digit) => String(digit.charCodeAt(0) & 0xf))
    .replace(ARABIC, (letter) => LETTERS[letter])
    .toLowerCase()

// The words of a chapter file, without front matter, markers or Markdown syntax.
export const plainText = (markdown: string): string =>
  splitChapter(markdown)
    .body.replace(/<!--[\s\S]*?-->|&nbsp;|[\\*_#`~]/g, ' ')
    .replace(/^[ >]*(?:(?:[-+]|\d+[.)]) +)*/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// The query's words, each a word or word start.
const words = (query: string): string[] =>
  normalize(query)
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))

// An FTS5 query: every word must appear, as a whole word or a word start. Quoting makes any
// character safe; inside quotes the tokenizer splits "don't" into a phrase, like in the text.
export const ftsQuery = (query: string): string =>
  words(query)
    .map((word) => `"${word.replaceAll('"', '""')}"*`)
    .join(' ')

// About `size` characters of `text` around the first place one of the query's words appears.
export function snippet(text: string, query: string, size = 90): string {
  const folded = normalize(text)
  const starts = words(query)
    .map((word) => folded.indexOf(word.match(/[\p{L}\p{N}\p{M}]+/u)![0]))
    .filter((found) => found >= 0)
  const match = starts.length ? Math.min(...starts) : 0
  // Only removed characters change the length, so the match is that many kept characters in.
  let at = 0
  for (let kept = 0; kept < match; at++) if (!isRemoved.test(text[at])) kept++
  const start = Math.max(0, at - size / 3)
  const end = Math.min(text.length, start + size)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}
