import type { Editor } from '@tiptap/react'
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

export const formatOf = (e: Editor): Format => ({
  block: (['1', '2', '3'].find((level) => e.isActive('heading', { level: Number(level) })) ??
    'p') as Block,
  bold: e.isActive('bold'),
  italic: e.isActive('italic'),
  quote: e.isActive('blockquote'),
  bullets: e.isActive('bulletList'),
  numbers: e.isActive('orderedList'),
  dir: (e.state.selection.$from.parent.attrs.dir ?? 'rtl') as Dir,
  canUndo: !e.isFocused || e.can().undo(),
  canRedo: !e.isFocused || e.can().redo()
})
