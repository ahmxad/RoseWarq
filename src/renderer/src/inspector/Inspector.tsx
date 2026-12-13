import { type InspectorTab, inspectorTabs, limits } from '../../../shared/settings'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'
import Resizer from '../ui/Resizer'

interface Props {
  tab: InspectorTab
  onTab: (tab: InspectorTab) => void
  width: number
  onWidth: (width: number) => void
  // The chapter the notes stay on, or null while they follow the open chapter.
  pinned: string | null
  onPin: () => void
  onClose: () => void
  children: React.ReactNode
}

const WIDTH = { ...limits.inspectorWidth, initial: 300 }

// The panel beside the manuscript: one tab at a time, so only that tab's content is mounted.
function Inspector(props: Props): React.JSX.Element {
  const { tab, onTab, pinned } = props
  const t = useStrings()
  const names: Record<InspectorTab, string> = {
    notes: t.notes,
    outline: t.outline,
    statistics: t.statistics,
    search: t.search,
    snapshots: t.snapshots,
    references: t.references
  }

  // Arrow keys move between tabs, as in any tab list; the focus follows.
  const onKey = (event: React.KeyboardEvent): void => {
    const rtl = document.documentElement.dir === 'rtl'
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key]
    const at = inspectorTabs.indexOf(tab)
    const to =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? inspectorTabs.length - 1
          : step && (at + step + inspectorTabs.length) % inspectorTabs.length
    if (to === undefined) return
    event.preventDefault()
    onTab(inspectorTabs[to])
    document.getElementById(`inspector-tab-${inspectorTabs[to]}`)?.focus()
  }

  return (
    <aside
      aria-label={t.inspector}
      className="inspector relative flex shrink-0 flex-col border-s border-border bg-sidebar"
      style={{ width: props.width }}
    >
      <Resizer
        label={t.resizeInspector}
        side="end"
        {...WIDTH}
        width={props.width}
        onWidth={props.onWidth}
      />
      {/* The tabs wrap to a second row when the panel is too narrow for all of them. */}
      <div className="flex shrink-0 items-start gap-1 border-b border-border-subtle py-2 ps-2 pe-2">
        <div
          role="tablist"
          aria-label={t.inspector}
          className="flex min-w-0 flex-wrap gap-0.5"
          onKeyDown={onKey}
        >
          {inspectorTabs.map((name) => (
            <button
              key={name}
              id={`inspector-tab-${name}`}
              type="button"
              role="tab"
              aria-selected={name === tab}
              aria-controls="inspector-panel"
              tabIndex={name === tab ? 0 : -1}
              className={`h-7 shrink-0 rounded-[6px] px-2 text-[12px] ${
                name === tab
                  ? 'bg-accent-soft font-medium text-accent'
                  : 'text-ink-muted hover:bg-hover'
              }`}
              onClick={() => onTab(name)}
            >
              {names[name]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="icon-btn ms-auto size-7"
          aria-label={t.closeInspector}
          title={t.closeInspector}
          onClick={props.onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      {tab === 'notes' && (
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border-subtle ps-4 pe-2 text-[12px]">
          <span
            dir="auto"
            className={`truncate ${pinned ? 'font-medium text-accent' : 'text-ink-muted'}`}
          >
            {pinned ? t.pinnedTo(pinned) : t.followsChapter}
          </span>
          <button
            type="button"
            className="icon-btn ms-auto size-7"
            aria-pressed={pinned !== null}
            aria-label={t.pin}
            title={pinned ? t.unpinHint : t.pinHint}
            onClick={props.onPin}
          >
            <Icon name="pin" className="size-3.5" />
          </button>
        </div>
      )}
      <div
        id="inspector-panel"
        role="tabpanel"
        aria-labelledby={`inspector-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col"
      >
        {props.children}
      </div>
    </aside>
  )
}

export default Inspector
