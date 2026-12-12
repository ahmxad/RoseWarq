import { extensions, getSchema } from '@tiptap/core'
import { history, undo } from '@tiptap/pm/history'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { bookExtensions } from './extensions'
import { formatOf } from './format'

// The editor's schema: the book's extensions and the `dir` attribute the editor adds.
const schema = getSchema([
  ...bookExtensions('ur'),
  extensions.TextDirection.configure({ direction: 'rtl' })
])

// A real editor state for `json`, with the caret at `pos` and history kept.
const stateOf = (content: object[], pos: number): EditorState => {
  const state = EditorState.create({
    doc: schema.nodeFromJSON({ type: 'doc', content }),
    plugins: [history()]
  })
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)))
}
const text = (value: string, ...marks: string[]): object => ({
  type: 'text',
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {})
})

describe('formatOf', () => {
  it('reads the block, the marks and the direction at the caret', () => {
    const state = stateOf(
      [
        { type: 'heading', attrs: { level: 2, lang: 'en', dir: 'ltr' }, content: [text('Title')] },
        {
          type: 'paragraph',
          attrs: { lang: 'ur', dir: 'rtl' },
          content: [text('موٹا', 'bold', 'italic')]
        }
      ],
      3
    )
    expect(formatOf(state, true)).toMatchObject({ block: '2', bold: false, dir: 'ltr' })
    const inUrdu = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 10)))
    expect(formatOf(inUrdu, true)).toMatchObject({
      block: 'p',
      bold: true,
      italic: true,
      dir: 'rtl'
    })
  })

  it('knows lists and quotes', () => {
    const item = { type: 'listItem', content: [{ type: 'paragraph', content: [text('a')] }] }
    expect(formatOf(stateOf([{ type: 'bulletList', content: [item] }], 3), true)).toMatchObject({
      bullets: true,
      numbers: false
    })
    expect(formatOf(stateOf([{ type: 'orderedList', content: [item] }], 3), true)).toMatchObject({
      numbers: true
    })
    const quote = { type: 'blockquote', content: [{ type: 'paragraph', content: [text('q')] }] }
    expect(formatOf(stateOf([quote], 2), true).quote).toBe(true)
  })

  it('follows the history, and leaves undo on outside the text', () => {
    let state = stateOf([{ type: 'paragraph', content: [text('a')] }], 2)
    expect(formatOf(state, true)).toMatchObject({ canUndo: false, canRedo: false })
    expect(formatOf(state, false)).toMatchObject({ canUndo: true, canRedo: true })
    state = state.apply(state.tr.insertText('b'))
    expect(formatOf(state, true)).toMatchObject({ canUndo: true, canRedo: false })
    undo(state, (tr) => (state = state.apply(tr)))
    expect(formatOf(state, true)).toMatchObject({ canUndo: false, canRedo: true })
  })
})
