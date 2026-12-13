import type { Link } from '../../../shared/references'
import type { SceneInfo } from '../../../shared/types'
import type { Strings } from '../strings'

export interface Outline {
  chapters: number[]
  titles: Record<number, string>
  scenes: Record<number, SceneInfo[]>
}

// "Chapter title › Scene title", with the default names by position; null when the chapter or
// scene is gone (the link is then not shown, and dropped at the next save).
export function placeName(t: Strings, outline: Outline, { chapter, scene }: Link): string | null {
  const index = outline.chapters.indexOf(chapter)
  if (index < 0) return null
  const name = outline.titles[chapter] || t.chapter(index + 1)
  if (scene === undefined) return name
  const list = outline.scenes[chapter] ?? []
  const at = list.findIndex((each) => each.id === scene)
  return at < 0 ? null : `${name} › ${list[at].title || t.scene(at + 1)}`
}
