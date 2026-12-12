import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { type EditorState, Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import type { Transform } from '@tiptap/pm/transform'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export interface FindOptions {
  caseSensitive: boolean
  wholeWord: boolean
}

export interface Range {
  from: number
  to: number
}

// Letters, marks (harakat, Nastaliq diacritics), digits and ZWNJ are all inside an Urdu word.
const WORD = '[\\p{L}\\p{M}\\p{N}_\\u200C]'

// The query as literal text: no wildcards, and no Arabic-script folding, so ی never matches ي.
export function findPattern(query: string, { caseSensitive, wholeWord }: FindOptions): RegExp {
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const source = wholeWord ? `(?<!${WORD})${literal}(?!${WORD})` : literal
  // With `u`, `i` folds case one character to one character, so match positions stay exact.
  return new RegExp(source, caseSensitive ? 'gu' : 'giu')
}

// Every match in the text blocks of `doc`, in order, inside `within` if given. A match never spans
// two paragraphs, but may span bold and plain text inside one.
export function findMatches(
  doc: Node,
  query: string,
  options: FindOptions,
  within?: Range | null
): Range[] {
  if (!query) return []
  const pattern = findPattern(query, options)
  const found: Range[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    // One character per inline leaf (a line break), so string index i is content offset i.
    const text = node.textBetween(0, node.content.size, undefined, '￼')
    for (const match of text.matchAll(pattern)) {
      const from = pos + 1 + match.index
      const to = from + match[0].length
      if (!within || (from >= within.from && to <= within.to)) found.push({ from, to })
    }
    return false
  })
  return found
}

// Replaces `matches` (in document order) with `text`. Paragraph attributes (language, direction)
// stay; the new text takes the marks of the match's first character, so a match that is all bold
// stays bold, and one that starts plain and ends bold becomes plain.
export function replaceMatches<T extends Transform>(tr: T, matches: Range[], text: string): T {
  for (const { from, to } of [...matches].reverse()) {
    const marks = tr.doc.nodeAt(from)?.marks ?? []
    if (text) tr.replaceWith(from, to, tr.doc.type.schema.text(text, marks))
    else tr.delete(from, to)
  }
  return tr
}

// The first match at or after `pos`, wrapping to the first one.
export function matchAfter(matches: Range[], pos: number): number {
  const index = matches.findIndex((m) => m.from >= pos)
  return matches.length === 0 ? -1 : index === -1 ? 0 : index
}

export interface FindState {
  query: string
  options: FindOptions
  // Only search inside this part of the chapter (Find in selection); follows edits.
  within: Range | null
  matches: Range[]
  // The match the find bar is on, or -1.
  current: number
  decorations: DecorationSet
}

export type FindChange = Partial<Pick<FindState, 'query' | 'options' | 'within' | 'current'>>

export const findKey = new PluginKey<FindState>('find')

const decorate = (doc: Node, matches: Range[], current: number): DecorationSet =>
  DecorationSet.create(
    doc,
    matches.map(({ from, to }, i) =>
      Decoration.inline(from, to, {
        class: i === current ? 'find-match find-current' : 'find-match'
      })
    )
  )

const empty: FindState = {
  query: '',
  options: { caseSensitive: false, wholeWord: false },
  within: null,
  matches: [],
  current: -1,
  decorations: DecorationSet.empty
}

function next(state: FindState, tr: Transaction): FindState {
  const change = tr.getMeta(findKey) as FindChange | undefined
  if (!change && !tr.docChanged) return state
  let within = state.within
  if (within && tr.docChanged) {
    within = { from: tr.mapping.map(within.from, -1), to: tr.mapping.map(within.to, 1) }
  }
  const merged = { ...state, within, ...change }
  const matches = findMatches(tr.doc, merged.query, merged.options, merged.within)
  const current = matches.length ? Math.min(Math.max(merged.current, 0), matches.length - 1) : -1
  return { ...merged, matches, current, decorations: decorate(tr.doc, matches, current) }
}

// Highlights the find bar's matches in the chapter.
export const findPlugin = (): Plugin<FindState> =>
  new Plugin<FindState>({
    key: findKey,
    state: { init: () => empty, apply: (tr, state) => next(state, tr) },
    props: { decorations: (state) => findKey.getState(state)?.decorations }
  })

// Editor only: exports never see it.
export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins: () => [findPlugin()]
})

export const findState = (state: EditorState): FindState => findKey.getState(state) ?? empty
