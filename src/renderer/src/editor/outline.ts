import type { Node } from '@tiptap/pm/model'
import type { Dir } from '../../../shared/types'

export interface Heading {
  level: number
  text: string
  // Where the heading starts in the chapter.
  pos: number
  lang: string
  dir: Dir
  // The nearest heading before it with a lower level, or -1.
  parent: number
}

// The chapter's headings in order, also inside lists and quotes; never paragraphs.
export function headingsOf(doc: Node): Heading[] {
  const headings: Heading[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    if (node.type.name === 'heading') {
      const level: number = node.attrs.level
      let parent = headings.length - 1
      while (parent >= 0 && headings[parent].level >= level) parent = headings[parent].parent
      headings.push({
        level,
        text: node.textContent,
        pos,
        lang: node.attrs.lang,
        dir: node.attrs.dir,
        parent
      })
    }
    return false
  })
  return headings
}

// The heading the caret at `pos` is under, or -1 before the first one.
export function activeHeading(headings: Heading[], pos: number): number {
  let active = -1
  for (const [index, heading] of headings.entries()) {
    if (heading.pos > pos) break
    active = index
  }
  return active
}

// How deep a heading is drawn: one step for each heading it is under.
export function depthOf(headings: Heading[], index: number): number {
  let depth = 0
  for (let at = headings[index].parent; at >= 0; at = headings[at].parent) depth++
  return depth
}

const under = (headings: Heading[], index: number, set: Set<number>): boolean => {
  for (let at = headings[index].parent; at >= 0; at = headings[at].parent) {
    if (set.has(at)) return true
  }
  return false
}

// The headings to list: with a filter, those that contain it and the headings they are under;
// without one, all but those under a collapsed heading.
export function visibleHeadings(
  headings: Heading[],
  filter: string,
  collapsed: Set<number>
): number[] {
  const words = filter.trim().toLocaleLowerCase()
  if (!words) {
    return headings.map((_, i) => i).filter((i) => !under(headings, i, collapsed))
  }
  const keep = new Set<number>()
  headings.forEach((heading, i) => {
    if (!heading.text.toLocaleLowerCase().includes(words)) return
    for (let at = i; at >= 0 && !keep.has(at); at = headings[at].parent) keep.add(at)
  })
  return [...keep].sort((a, b) => a - b)
}

// Whether a heading has headings under it, so it can be collapsed.
export const hasChildren = (headings: Heading[], index: number): boolean =>
  headings[index + 1]?.parent === index
