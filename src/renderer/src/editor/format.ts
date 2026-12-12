import { isActive } from '@tiptap/core'
import { redoDepth, undoDepth } from '@tiptap/pm/history'
import type { EditorState } from '@tiptap/pm/state'
import type { Dir } from '../../../shared/types'

export type Block = 'p' | '1' | '2' | '3'

// What the selection is in, for the toolbar and the menu.
export interface Format {
  block: Block
  bold: boolean
  italic: boolean
  quote: boolean
  bullets: boolean
  numbers: boolean
  dir: Dir
  // Outside the text, undo belongs to the field being edited, so the menu leaves it on.
  canUndo: boolean
  canRedo: boolean
}

// From the editor's state alone, so it can be checked without a page.
export function formatOf(state: EditorState, focused: boolean): Format {
  const is = (name: string, attrs?: Record<string, unknown>): boolean =>
    isActive(state, name, attrs)
  return {
    block: (['1', '2', '3'].find((level) => is('heading', { level: Number(level) })) ??
      'p') as Block,
    bold: is('bold'),
    italic: is('italic'),
    quote: is('blockquote'),
    bullets: is('bulletList'),
    numbers: is('orderedList'),
    dir: (state.selection.$from.parent.attrs.dir ?? 'rtl') as Dir,
    canUndo: !focused || undoDepth(state) > 0,
    canRedo: !focused || redoDepth(state) > 0
  }
}
