import { describe, expect, it } from 'vitest'
import { LINE_AT, typewriterScroll } from './typewriter'

describe('typewriterScroll', () => {
  const view = { top: 100, height: 600, scrollTop: 1000 }
  const line = view.top + view.height * LINE_AT

  it('moves the text so the caret line sits at the same height', () => {
    expect(typewriterScroll(line + 48, view)).toBe(1048)
    // A tall Nastaliq line: its middle is what counts, not its top.
    expect(typewriterScroll(line - 120, view)).toBe(880)
  })

  it('does nothing when the line is already there, and never scrolls above the top', () => {
    expect(typewriterScroll(line + 1, view)).toBeNull()
    expect(typewriterScroll(line - 5000, view)).toBe(0)
  })
})
