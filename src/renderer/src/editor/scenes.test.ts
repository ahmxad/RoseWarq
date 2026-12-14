import { extensions, getSchema } from '@tiptap/core'
import { Fragment, type Node, Slice } from '@tiptap/pm/model'
import { history, undo } from '@tiptap/pm/history'
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { bookExtensions } from './extensions'
import {
  addScene,
  clearSelection,
  deleteScene,
  goToScene,
  moveScene,
  renameScene,
  sceneAt,
  scenesOf,
  scenesPlugin
} from './scenes'

const schema = getSchema([
  ...bookExtensions('ur'),
  extensions.TextDirection.configure({ direction: 'rtl' })
])
const para = (value?: string): object => ({
  type: 'paragraph',
  attrs: { lang: 'ur', dir: 'rtl', dirSet: value ? 'auto' : null },
  ...(value ? { content: [{ type: 'text', text: value }] } : {})
})
const scene = (id: string, title = ''): object => ({ type: 'scene', attrs: { id, title } })
const stateOf = (...content: object[]): EditorState =>
  EditorState.create({
    doc: schema.nodeFromJSON({ type: 'doc', content }),
    plugins: [history(), scenesPlugin()]
  })
// The doc as short strings: "#id:title" for a scene, the text for a block.
const shape = (doc: Node): string[] => {
  const out: string[] = []
  doc.forEach((node) =>
    out.push(
      node.type.name === 'scene' ? `#${node.attrs.id}:${node.attrs.title}` : node.textContent
    )
  )
  return out
}
const apply = (state: EditorState, tr: Transaction | null): EditorState => {
  expect(tr).not.toBeNull()
  return state.apply(tr!)
}

describe('scenes in the editor', () => {
  it('turns a plain chapter with text into Scene 1, and adds the new scene after it', () => {
    let state = stateOf(para('پہلا'), para('دوسرا'))
    state = apply(state, addScene(state, 'bbbbbbbb', 'aaaaaaaa'))
    expect(shape(state.doc)).toEqual(['#aaaaaaaa:', 'پہلا', 'دوسرا', '#bbbbbbbb:', ''])
    // The caret is in the new scene.
    expect(sceneAt(state.doc, state.selection.from)?.id).toBe('bbbbbbbb')
  })

  it('gives an empty chapter only its first scene', () => {
    let state = stateOf(para())
    state = apply(state, addScene(state, 'bbbbbbbb', 'aaaaaaaa'))
    expect(shape(state.doc)).toEqual(['#bbbbbbbb:', ''])
  })

  it('adds a scene after a chosen one, or at the end', () => {
    let state = stateOf(scene('a'), para('1'), scene('b'), para('2'))
    state = apply(state, addScene(state, 'c', 'unused', 'a'))
    state = apply(state, addScene(state, 'd', 'unused'))
    expect(shape(state.doc)).toEqual(['#a:', '1', '#c:', '', '#b:', '2', '#d:', ''])
  })

  it('lists scenes with their ranges and finds the one at a position', () => {
    const state = stateOf(scene('a', 'One'), para('1'), scene('b'), para('2'))
    const list = scenesOf(state.doc)
    expect(list.map(({ id, title }) => [id, title])).toEqual([
      ['a', 'One'],
      ['b', '']
    ])
    expect(state.doc.textBetween(list[1].pos, list[1].end)).toBe('2')
    expect(list[1].end).toBe(state.doc.content.size)
    expect(sceneAt(state.doc, list[0].pos + 2)?.id).toBe('a')
    const at = state.apply(goToScene(state, 'b')!).selection.from
    expect(sceneAt(state.doc, at)?.id).toBe('b')
    expect(state.doc.resolve(at).parent.textContent).toBe('2')
    expect(goToScene(state, 'nope')).toBeNull()
    expect(scenesOf(stateOf(para('x')).doc)).toEqual([])
    expect(sceneAt(stateOf(para('x')).doc, 1)).toBeUndefined()
  })

  it('renames a scene without touching the text', () => {
    let state = stateOf(scene('a'), para('متن'))
    state = apply(state, renameScene(state, 'a', 'ملاقات --> "x"'))
    expect(shape(state.doc)).toEqual(['#a:ملاقات --> "x"', 'متن'])
    expect(renameScene(state, 'nope', 'x')).toBeNull()
  })

  it('moves a scene with its text, and not past either end', () => {
    let state = stateOf(scene('a'), para('1'), para('1b'), scene('b'), para('2'), scene('c'))
    state = apply(state, moveScene(state, 'a', 1))
    expect(shape(state.doc)).toEqual(['#b:', '2', '#a:', '1', '1b', '#c:'])
    state = apply(state, moveScene(state, 'c', -1))
    expect(shape(state.doc)).toEqual(['#b:', '2', '#c:', '#a:', '1', '1b'])
    expect(moveScene(state, 'b', -1)).toBeNull()
    expect(moveScene(state, 'a', 1)).toBeNull()
    // A scene the chapter does not have (a stale menu): nothing moves.
    expect(moveScene(state, 'gone', -1)).toBeNull()
    expect(moveScene(state, 'gone', 1)).toBeNull()
  })

  it('deletes a scene with its text, and undo brings both back', () => {
    let state = stateOf(scene('a'), para('1'), scene('b'), para('2'))
    state = apply(state, deleteScene(state, 'a'))
    expect(shape(state.doc)).toEqual(['#b:', '2'])
    undo(state, (tr) => (state = state.apply(tr)))
    expect(shape(state.doc)).toEqual(['#a:', '1', '#b:', '2'])
    state = apply(state, deleteScene(state, 'a'))
    state = apply(state, deleteScene(state, 'b'))
    // The last scene gone leaves an empty plain chapter.
    expect(shape(state.doc)).toEqual([''])
  })

  it('keeps the dividers when text around them is deleted or typed over', () => {
    const state = stateOf(scene('a'), para('1'), scene('b'), para('2'))
    const all = state.tr.setSelection(
      TextSelection.create(state.doc, 2, state.doc.content.size - 1)
    )
    expect(state.applyTransaction(all.deleteSelection()).state.doc).toBe(state.doc)
    expect(state.applyTransaction(state.tr.insertText('x', 2, 6)).state.doc).toBe(state.doc)
    // Before the first scene nothing can be added.
    const before = state.tr.insert(0, schema.nodeFromJSON(para('x')))
    expect(state.applyTransaction(before).state.doc).toBe(state.doc)
    // Typing inside a scene still works.
    expect(shape(state.apply(state.tr.insertText('!', 3)).doc)).toEqual(['#a:', '1!', '#b:', '2'])
  })

  it('deletes the text of a selection across scenes and keeps their dividers', () => {
    const state = stateOf(scene('a'), para('12'), scene('b'), para('34'), para('56'))
    // From inside "12" to inside "56": the text goes, both dividers stay.
    const across = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, 3, state.doc.content.size - 2))
    )
    expect(shape(apply(across, clearSelection(across)).doc)).toEqual(['#a:', '1', '#b:', '6'])
    // Select all, then Delete: only the dividers are left, each with an empty line to type in.
    const all = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, 0, state.doc.content.size))
    )
    expect(shape(apply(all, clearSelection(all)).doc)).toEqual(['#a:', '', '#b:', ''])
    // Within one scene, the editor's own delete is used.
    const inside = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2, 4)))
    expect(clearSelection(inside)).toBeNull()
  })

  it('clears a selection across scenes when an input method starts composing, as one Undo step', () => {
    const start = scenesPlugin().props.handleDOMEvents!.compositionstart!
    const state = stateOf(scene('a'), para('12'), scene('b'), para('34'))
    const across = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, 3, state.doc.content.size - 2))
    )
    const sent: Transaction[] = []
    const order: string[] = []
    // A stand-in for the view: its state, what it dispatches, and ProseMirror's composition hooks.
    const view = (current: EditorState): object => ({
      state: current,
      dispatch: (tr: Transaction) => sent.push(tr) && order.push('dispatch'),
      domObserver: { flush: () => order.push('flush') },
      input: { compositionID: 7 }
    })
    const call = (current: EditorState): boolean | void =>
      start.call(undefined as never, view(current) as never, new Event('compositionstart') as never)
    // The browser composes as usual (false), into the cleared text; the dividers stay.
    expect(call(across)).toBe(false)
    expect(order).toEqual(['flush', 'dispatch'])
    expect(shape(apply(across, sent[0]).doc)).toEqual(['#a:', '1', '#b:', '4'])
    // Tagged with the composition, so history joins the clear and the typed text.
    expect(sent[0].getMeta('composition')).toBe(7)
    // A selection inside one scene, or none, is left to the editor.
    call(state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2, 4))))
    call(state)
    expect(sent).toHaveLength(1)
  })

  it('never pastes a scene divider', () => {
    const props = scenesPlugin().props
    const pasted = new Slice(
      Fragment.from([schema.nodeFromJSON(scene('a')), schema.nodeFromJSON(para('x'))]),
      0,
      0
    )
    const kept = props.transformPasted!.call(undefined as never, pasted, undefined as never, false)
    expect(kept.content.childCount).toBe(1)
    expect(kept.content.firstChild!.textContent).toBe('x')
  })
})
