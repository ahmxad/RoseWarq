import { useState } from 'react'
import { type Place, placeOf } from '../../../shared/scenes'
import type { SceneInfo } from '../../../shared/types'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'
import Resizer from '../ui/Resizer'
import Tree, { type TreeItem } from '../ui/Tree'

const placeKey = ({ id, scene }: Place): string => (scene ? `${id}:${scene}` : String(id))

interface Props {
  chapters: number[]
  titles: Record<number, string>
  scenes: Record<number, SceneInfo[]>
  // The open chapter, and the scene the caret is in.
  active: Place | undefined
  // The row whose title is being edited.
  renaming: string | null
  onRenamed: (place: Place, title: string | null) => void
  onOpen: (place: Place) => void
  onStartRename: (place: Place) => void
  onMove: (place: Place, offset: -1 | 1) => void
  onAddChapter: () => void
  onAddScene: (id: number) => void
  onMenu: (place: Place, at: DOMRect, keyboard: boolean) => void
  // The References section.
  references?: React.ReactNode
  onPreview: () => void
  width: number
  onWidth: (width: number) => void
}

// App starts at `initial` too.
const NAVIGATOR = { min: 200, max: 360, initial: 232 }

// The book navigator: the manuscript (chapters and their scenes), the references, and Final
// Preview, pinned at the bottom.
function Navigator(props: Props): React.JSX.Element {
  const { chapters, titles, scenes, active, renaming } = props
  const t = useStrings()
  // Chapters shown open, for this session only. The open chapter is opened when it changes.
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const [seen, setSeen] = useState<number>()
  if (active && active.id !== seen) {
    setSeen(active.id)
    setExpanded((old) => (old.has(active.id) ? old : new Set(old).add(active.id)))
  }

  const toggle = (id: number): void =>
    setExpanded((old) => {
      const next = new Set(old)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const rename = (
    place: Place,
    label: string,
    value: string,
    placeholder: string
  ): TreeItem['rename'] =>
    renaming === placeKey(place)
      ? { label, value, placeholder, done: (title) => props.onRenamed(place, title) }
      : undefined

  const items: TreeItem[] = chapters.flatMap((id, index) => {
    const list = scenes[id] ?? []
    const open = list.length ? expanded.has(id) : undefined
    const name = titles[id] || t.chapter(index + 1)
    const chapter: TreeItem = {
      key: String(id),
      level: 1,
      label: name,
      icon: 'book',
      expanded: open,
      selected: active?.id === id && !active.scene,
      current: active?.id === id,
      add: t.newScene,
      rename: rename({ id }, t.chapterTitle(index + 1), titles[id] ?? '', t.chapter(index + 1))
    }
    if (!open) return [chapter]
    return [
      chapter,
      ...list.map((scene, i): TreeItem => {
        const place = { id, scene: scene.id }
        return {
          key: placeKey(place),
          level: 2,
          label: scene.title || t.scene(i + 1),
          icon: 'scene',
          selected: active?.id === id && active.scene === scene.id,
          rename: rename(place, t.sceneTitle(i + 1), scene.title, t.scene(i + 1))
        }
      })
    ]
  })

  return (
    <aside
      aria-label={t.navigator}
      className="binder relative flex shrink-0 flex-col border-e border-border bg-sidebar"
      style={{ width: props.width }}
    >
      <Resizer
        label={t.resizeBinder}
        side="start"
        {...NAVIGATOR}
        width={props.width}
        onWidth={props.onWidth}
      />
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        <div className="flex h-9 items-center ps-4 pe-2">
          <h2 className="label">{t.manuscript}</h2>
          <button
            type="button"
            className="icon-btn ms-auto size-7"
            aria-label={t.newChapter}
            title={t.newChapter}
            onClick={props.onAddChapter}
          >
            <Icon name="plus" />
          </button>
        </div>
        <Tree
          label={t.manuscript}
          items={items}
          moreLabel={t.moreActions}
          onOpen={(key) => props.onOpen(placeOf(key))}
          onToggle={(key) => toggle(placeOf(key).id)}
          onAdd={(key) => props.onAddScene(placeOf(key).id)}
          onRename={(key) => props.onStartRename(placeOf(key))}
          onMove={(key, offset) => props.onMove(placeOf(key), offset)}
          onMenu={(key, at, keyboard) => props.onMenu(placeOf(key), at, keyboard)}
        />
        {props.references}
      </div>
      <div className="shrink-0 border-t border-border-subtle p-2">
        <button
          type="button"
          className="flex h-8 w-full items-center gap-2 rounded-[6px] px-2 text-[13px] font-medium hover:bg-hover"
          title={t.finalPreviewHint}
          onClick={props.onPreview}
        >
          <Icon name="eye" className="text-ink-muted" />
          {t.finalPreview}
        </button>
      </div>
    </aside>
  )
}

export default Navigator
