// Text handling for the search index. No Electron or SQLite here, so it can be tested.
import { splitChapter } from '../shared/frontMatter'

// Arabic yeh, kaf and heh become their Urdu forms. ھ and the alef forms (آ is its own letter) stay.
const LETTERS: Record<string, string> = {
  '\u064A': '\u06CC',
  '\u0643': '\u06A9',
  '\u0647': '\u06C1'
}
// Harakat, superscript alef, tatweel, ZWNJ and ZWJ.
const REMOVED = /[\u064B-\u065F\u0670\u0640\u200C\u200D]/
// Arabic-Indic and Extended Arabic-Indic (Persian/Urdu) digits.
const DIGIT = /[\u0660-\u0669\u06F0-\u06F9]/

function fold(char: string): string {
  if (REMOVED.test(char)) return ''
  if (DIGIT.test(char)) return String(char.charCodeAt(0) & 0xf)
  return (LETTERS[char] ?? char).toLowerCase()
}

// The folded text, and for each of its characters the index of the one it came from, so a match
// can be shown in the original text. Matching only: the book text is never changed.
export function normalizeMapped(text: string): { folded: string; from: number[] } {
  let folded = ''
  const from: number[] = []
  for (let i = 0; i < text.length; i++) {
    const out = fold(text[i])
    folded += out
    for (let n = 0; n < out.length; n++) from.push(i)
  }
  return { folded, from }
}

export const normalize = (text: string): string => normalizeMapped(text).folded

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
  const { folded, from } = normalizeMapped(text)
  const starts = words(query)
    .map((word) => folded.indexOf(word.match(/[\p{L}\p{N}\p{M}]+/u)![0]))
    .filter((at) => at >= 0)
  const at = starts.length ? from[Math.min(...starts)] : 0
  const start = Math.max(0, at - size / 3)
  const end = Math.min(text.length, start + size)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}
