import { Node } from '@tiptap/core'
import { Fragment, type Node as PMNode, Slice } from '@tiptap/pm/model'
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction
} from '@tiptap/pm/state'

// Scene commands are editor transactions, so undo, autosave and the changed-on-disk check work for
// them as for typing (docs/adr/0003). Only they, and undo or redo, may add, remove or reorder the
// scene dividers.
const key = new PluginKey('scenes')

export interface SceneSpan {
  id: string
  title: string
  // The divider's position, and where the scene's text ends: the next divider or the doc's end.
  pos: number
  end: number
}

export function scenesOf(doc: PMNode): SceneSpan[] {
  const spans: SceneSpan[] = []
  doc.forEach((node, offset) => {
    if (node.type.name !== 'scene') return
    if (spans.length) spans.at(-1)!.end = offset
    spans.push({ id: node.attrs.id, title: node.attrs.title, pos: offset, end: 0 })
  })
  if (spans.length) spans.at(-1)!.end = doc.content.size
  return spans
}

export const sceneAt = (doc: PMNode, pos: number): SceneSpan | undefined =>
  scenesOf(doc).findLast((span) => span.pos <= pos)

const ids = (doc: PMNode): string =>
  scenesOf(doc)
    .map((span) => span.id)
    .join()

const mark = (tr: Transaction): Transaction => tr.setMeta(key, true).scrollIntoView()

// A new scene `id` after scene `after`, else at the end; the caret goes into it. A plain chapter
// with text first becomes scene `firstId`, so its text stays whole as Scene 1.
export function addScene(
  state: EditorState,
  id: string,
  firstId: string,
  after?: string
): Transaction | null {
  const { doc, schema, tr } = state
  const node = (sceneId: string): PMNode => schema.nodes.scene.create({ id: sceneId })
  const added = [node(id), schema.nodes.paragraph.create()]
  const spans = scenesOf(doc)
  let at: number
  if (spans.length) {
    const target = after === undefined ? spans.at(-1) : spans.find((span) => span.id === after)
    if (!target) return null
    at = target.end
    tr.insert(at, added)
  } else if (doc.childCount === 1 && doc.firstChild!.isTextblock && !doc.textContent) {
    at = 0
    tr.replaceWith(0, doc.content.size, added)
  } else {
    tr.insert(doc.content.size, added).insert(0, node(firstId))
    at = tr.doc.content.size - added[0].nodeSize - added[1].nodeSize
  }
  tr.setSelection(TextSelection.create(tr.doc, at + added[0].nodeSize + 1))
  return mark(tr)
}

const find = (state: EditorState, id: string): SceneSpan | undefined =>
  scenesOf(state.doc).find((span) => span.id === id)

export function renameScene(state: EditorState, id: string, title: string): Transaction | null {
  const span = find(state, id)
  return span ? mark(state.tr.setNodeAttribute(span.pos, 'title', title)) : null
}

// Swaps the scene with the one before (-1) or after (1), each with its text.
export function moveScene(state: EditorState, id: string, offset: -1 | 1): Transaction | null {
  const spans = scenesOf(state.doc)
  const at = spans.findIndex((span) => span.id === id)
  const [first, second] = offset < 0 ? [spans[at - 1], spans[at]] : [spans[at], spans[at + 1]]
  if (at < 0 || !first || !second) return null
  const { doc } = state
  const content = (span: SceneSpan): Fragment => doc.slice(span.pos, span.end).content
  const tr = state.tr.replaceWith(first.pos, second.end, content(second).append(content(first)))
  return mark(tr)
}

// Deletes the scene and its text; with the last scene gone the chapter is empty and plain.
export function deleteScene(state: EditorState, id: string): Transaction | null {
  const span = find(state, id)
  if (!span) return null
  const { tr, doc, schema } = state
  if (span.pos === 0 && span.end === doc.content.size) {
    return mark(tr.replaceWith(0, span.end, schema.nodes.paragraph.create()))
  }
  return mark(tr.delete(span.pos, span.end))
}

// The caret at the start of the scene's text.
export function goToScene(state: EditorState, id: string): Transaction | null {
  const span = find(state, id)
  if (!span) return null
  const inside = Math.min(span.pos + 1, state.doc.content.size)
  return state.tr.setSelection(TextSelection.near(state.doc.resolve(inside))).scrollIntoView()
}

// Backspace or Delete on a selection across dividers: the text goes and the dividers stay, each
// with an empty line to write in. null when the selection crosses none (the editor deletes).
export function clearSelection(state: EditorState): Transaction | null {
  const { from, to, empty } = state.selection
  const at: number[] = []
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === 'scene' && pos >= from) at.push(pos)
    return false
  })
  if (empty || !at.length) return null
  const tr = state.tr
  // From the end, so earlier positions stay right: after each divider, up to the next or `to`.
  for (let i = at.length - 1; i >= 0; i--) tr.delete(at[i] + 1, at[i + 1] ?? to)
  if (from < at[0]) tr.delete(from, at[0])
  for (let i = at.length - 1; i >= 0; i--) {
    const pos = tr.mapping.map(at[i]) + 1
    const next = tr.doc.nodeAt(pos)
    if (!next || next.type.name === 'scene') tr.insert(pos, state.schema.nodes.paragraph.create())
  }
  return tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(from)))).scrollIntoView()
}

export const scenesPlugin = (): Plugin =>
  new Plugin({
    key,
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta(key) || tr.getMeta('history$')) return true
      const after = ids(tr.doc)
      return after === ids(state.doc) && (!after || tr.doc.firstChild?.type.name === 'scene')
    },
    props: {
      handleKeyDown(view, event) {
        if (event.key !== 'Backspace' && event.key !== 'Delete') return false
        const tr = clearSelection(view.state)
        if (tr) view.dispatch(tr)
        return tr !== null
      },
      // Typing over it: the text goes, then the typed text starts where the selection did.
      handleTextInput(view, _from, _to, text) {
        const tr = clearSelection(view.state)
        if (tr) view.dispatch(tr.insertText(text))
        return tr !== null
      },
      handleDOMEvents: {
        // An input method replaces the selection as one change, which the guard refuses. The text
        // goes first, so the composition starts at an empty caret where the selection began.
        compositionstart(view) {
          // shortcut: ProseMirror's internals `domObserver.flush` and `input.compositionID`
          // (prosemirror-view 1.x), as its own compositionstart uses them; check on upgrades.
          const internal = view as unknown as {
            domObserver?: { flush?: () => void }
            input?: { compositionID?: unknown }
          }
          // A selection just made by keyboard may not be read from the page yet.
          internal.domObserver?.flush?.()
          const tr = clearSelection(view.state)
          // The composition's own id, so history keeps both as one Undo step.
          const id = internal.input?.compositionID
          if (tr && typeof id === 'number') tr.setMeta('composition', id)
          if (tr) view.dispatch(tr)
          return false
        },
        // The editor copies, then its own delete is refused; the text goes right after.
        cut(view) {
          queueMicrotask(() => {
            const tr = clearSelection(view.state)
            if (tr) view.dispatch(tr)
          })
          return false
        }
      },
      // A copied divider would give two scenes one id.
      transformPasted(slice) {
        const kept: PMNode[] = []
        slice.content.forEach((node) => node.type.name !== 'scene' && kept.push(node))
        return kept.length === slice.content.childCount
          ? slice
          : new Slice(Fragment.fromArray(kept), slice.openStart, slice.openEnd)
      }
    }
  })

// The start of a scene: a divider with its title, never typed into. An empty title shows the
// default name, numbered by CSS.
export const Scene = Node.create({
  name: 'scene',
  group: 'block',
  atom: true,
  selectable: false,
  draggable: false,
  addAttributes: () => ({
    id: { default: '', rendered: false },
    title: { default: '', rendered: false }
  }),
  parseHTML: () => [{ tag: 'div[data-scene]' }],
  renderHTML: ({ node }) => [
    'div',
    { 'data-scene': node.attrs.id, class: 'scene-divider', contenteditable: 'false' },
    node.attrs.title
  ],
  addProseMirrorPlugins: () => [scenesPlugin()]
})
