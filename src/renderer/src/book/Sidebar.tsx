import { useStrings } from '../strings'
import Icon from '../ui/Icon'

interface Props {
  chapters: number[]
  titles: Record<number, string>
  activeId: number | undefined
  onSelect: (id: number) => void
  // The open chapter's title is being edited.
  renaming: boolean
  onRenaming: (renaming: boolean) => void
  onRename: (title: string) => void
  onMove: (offset: -1 | 1) => void
  onAdd: () => void
  // A right click or the context menu key on chapter `id`.
  onContextMenu: (id: number) => void
  width: number
  onWidth: (width: number) => void
}

// App starts at `initial` too.
const BINDER = { min: 200, max: 360, initial: 232 }

const clamp = (width: number): number => Math.min(BINDER.max, Math.max(BINDER.min, width))

// Moving toward the text makes the binder wider, on either side of the window.
const towardText = (dx: number): number => (document.documentElement.dir === 'rtl' ? -dx : dx)

// The chapter binder. The open chapter is the one that can be renamed and moved.
function Sidebar(props: Props): React.JSX.Element {
  const { chapters, titles, activeId } = props
  const t = useStrings()
  const { renaming, onRenaming: setRenaming } = props

  const onRowKey = (event: React.KeyboardEvent, index: number): void => {
    if (!event.altKey) return
    if (event.key === 'ArrowUp' && index > 0) props.onMove(-1)
    else if (event.key === 'ArrowDown' && index < chapters.length - 1) props.onMove(1)
    else return
    event.preventDefault()
  }

  const onResizeStart = (event: React.PointerEvent<HTMLDivElement>): void => {
    const handle = event.currentTarget
    const start = { x: event.clientX, width: props.width }
    handle.setPointerCapture(event.pointerId)
    const move = (e: PointerEvent): void =>
      props.onWidth(clamp(start.width + towardText(e.clientX - start.x)))
    handle.addEventListener('pointermove', move)
    handle.addEventListener(
      'lostpointercapture',
      () => handle.removeEventListener('pointermove', move),
      {
        once: true
      }
    )
  }

  return (
    <aside
      aria-label={t.chapters}
      className="binder relative flex shrink-0 flex-col border-e border-border bg-sidebar"
      style={{ width: props.width }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t.resizeBinder}
        aria-valuemin={BINDER.min}
        aria-valuemax={BINDER.max}
        aria-valuenow={props.width}
        tabIndex={0}
        className="absolute inset-y-0 -end-1 z-10 w-2 cursor-col-resize hover:bg-accent/30 focus-visible:bg-accent/30"
        onPointerDown={onResizeStart}
        onDoubleClick={() => props.onWidth(BINDER.initial)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -16, ArrowRight: 16 }[e.key]
          if (!step) return
          e.preventDefault()
          props.onWidth(clamp(props.width + towardText(step)))
        }}
      />
      <div className="flex h-10 shrink-0 items-center ps-4 pe-2">
        <h2 className="label">{t.chapters}</h2>
        <button
          type="button"
          className="icon-btn ms-auto size-7"
          aria-label={t.newChapter}
          title={t.newChapter}
          onClick={props.onAdd}
        >
          <Icon name="plus" />
        </button>
      </div>
      <ol className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {chapters.map((id, index) => {
          const name = t.chapter(index + 1)
          const active = id === activeId
          return (
            <li key={id} className="mb-px">
              {active && renaming ? (
                <input
                  // Opened by the user to type the new title.
                  autoFocus
                  className="field h-8 w-full"
                  aria-label={t.chapterTitle(index + 1)}
                  dir="auto"
                  placeholder={name}
                  defaultValue={titles[id]}
                  onFocus={(e) => e.target.select()}
                  onBlur={(e) => {
                    props.onRename(e.target.value)
                    setRenaming(false)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') e.currentTarget.value = titles[id] ?? ''
                    if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
                  }}
                />
              ) : (
                <div
                  className={`flex items-center rounded-[6px] border-s-2 ${
                    active ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-hover'
                  }`}
                >
                  <button
                    type="button"
                    className="flex h-8 min-w-0 flex-1 items-center gap-2.5 ps-2 text-start text-[13px]"
                    aria-current={active ? 'page' : undefined}
                    title={active ? t.renameHint : undefined}
                    onClick={() => !active && props.onSelect(id)}
                    onDoubleClick={() => active && setRenaming(true)}
                    onKeyDown={(e) => active && onRowKey(e, index)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      props.onContextMenu(id)
                    }}
                  >
                    <span
                      className={`w-5 shrink-0 text-[11px] tabular-nums ${active ? 'text-accent' : 'text-ink-muted'}`}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span dir="auto" className={`truncate ${active ? 'font-medium' : ''}`}>
                      {titles[id] || name}
                    </span>
                  </button>
                  {active && (
                    <span className="flex shrink-0 pe-1">
                      <button
                        type="button"
                        className="icon-btn size-6"
                        aria-label={t.moveUp}
                        title={`${t.moveUp} (Alt+↑)`}
                        disabled={index === 0}
                        onClick={() => props.onMove(-1)}
                      >
                        <Icon name="up" className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn size-6"
                        aria-label={t.moveDown}
                        title={`${t.moveDown} (Alt+↓)`}
                        disabled={index === chapters.length - 1}
                        onClick={() => props.onMove(1)}
                      >
                        <Icon name="down" className="size-3.5" />
                      </button>
                    </span>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <p className="shrink-0 border-t border-border-subtle px-4 py-2 text-[12px] text-ink-muted tabular-nums">
        {t.chapterCount(chapters.length)}
      </p>
    </aside>
  )
}

export default Sidebar
