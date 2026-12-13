// Text handling for the search index. No Electron or SQLite here, so it can be tested.
import { splitChapter } from '../shared/frontMatter'
import { splitScenes } from '../shared/scenes'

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

const plainBody = (body: string): string =>
  body
    .replace(/<!--[\s\S]*?-->|&nbsp;|[\\*_#`~]/g, ' ')
    .replace(/^[ >]*(?:(?:[-+]|\d+[.)]) +)*/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// What the index keeps of a chapter file: its words, without front matter, markers or Markdown
// syntax, and where each scene's words start in them.
export interface IndexText {
  text: string
  scenes: [id: string, start: number][]
}

export function indexText(markdown: string): IndexText {
  const { head, scenes } = splitScenes(splitChapter(markdown).body)
  let text = plainBody(head)
  const starts: IndexText['scenes'] = []
  for (const { id, body } of scenes) {
    const words = plainBody(body)
    if (text && words) text += ' '
    starts.push([id, text.length])
    text += words
  }
  return { text, scenes: starts }
}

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

// Where in `text` the first of the query's words appears; -1 if none does.
function firstMatch(text: string, query: string): number {
  const folded = normalize(text)
  const starts = words(query)
    .map((word) => folded.indexOf(word.match(/[\p{L}\p{N}\p{M}]+/u)![0]))
    .filter((found) => found >= 0)
  if (!starts.length) return -1
  const match = Math.min(...starts)
  // Only removed characters change the length, so the match is that many kept characters in.
  let at = 0
  for (let kept = 0; kept < match; at++) if (!isRemoved.test(text[at])) kept++
  return at
}

// The scene of the first match; undefined in a plain chapter, or when the match is only in the
// chapter's title.
export const sceneOf = ({ text, scenes }: IndexText, query: string): string | undefined => {
  const at = firstMatch(text, query)
  return at < 0 ? undefined : scenes.findLast(([, start]) => start <= at)?.[0]
}

// About `size` characters of `text` around the first place one of the query's words appears.
export function snippet(text: string, query: string, size = 90): string {
  const at = Math.max(0, firstMatch(text, query))
  const start = Math.max(0, at - size / 3)
  const end = Math.min(text.length, start + size)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}
