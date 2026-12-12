import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'

// Where the caret's line sits, as a share of the visible height.
export const LINE_AT = 0.45

// The scroll position that puts `caretMiddle` (window pixels) at LINE_AT of the scroller, or null
// when it is already there.
export function typewriterScroll(
  caretMiddle: number,
  view: { top: number; height: number; scrollTop: number }
): number | null {
  const shift = Math.round(caretMiddle - (view.top + view.height * LINE_AT))
  return Math.abs(shift) < 2 ? null : Math.max(0, view.scrollTop + shift)
}

// While an ancestor has the `typewriter` class, keeps the caret's line at the same height. Not while
// the mouse selects or an IME composes; the line's own height counts, so tall Nastaliq lines sit
// right too. No listener runs unless the text or the selection changes.
export const Typewriter = Extension.create({
  name: 'typewriter',
  addProseMirrorPlugins() {
    let pointer = false
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            mousedown: () => {
              pointer = true
              window.addEventListener('mouseup', () => (pointer = false), { once: true })
              return false
            }
          }
        },
        view: () => ({
          update(view, previous) {
            const { state } = view
            if (pointer || view.composing || !state.selection.empty) return
            if (state.doc.eq(previous.doc) && state.selection.eq(previous.selection)) return
            const scroller = view.dom.closest<HTMLElement>('.typewriter .canvas')
            if (!scroller) return
            const caret = view.coordsAtPos(state.selection.head)
            const box = scroller.getBoundingClientRect()
            const top = typewriterScroll((caret.top + caret.bottom) / 2, {
              top: box.top,
              height: box.height,
              scrollTop: scroller.scrollTop
            })
            if (top !== null) scroller.scrollTop = top
          }
        })
      })
    ]
  }
})
