import { useRef, useState } from 'react'
import Icon, { type IconName } from './Icon'

export interface TreeItem {
  key: string
  // 1 for a top row, 2 for its child.
  level: 1 | 2
  label: string
  icon: IconName
  // undefined for a row without children.
  expanded?: boolean
  // The open item.
  selected: boolean
  // The open chapter while one of its scenes is selected.
  current?: boolean
  // Shown on hover, focus or selection; the mouse's shortcuts to items of the context menu, so
  // hidden from screen readers (they use the menu key).
  add?: string
  // false: no "…" button (a row without a context menu).
  more?: false
  // While set, the label is a text field; `done` gets the title, or null when cancelled.
  rename?: {
    label: string
    value: string
    placeholder: string
    done: (title: string | null) => void
  }
}

interface Props {
  label: string
  items: TreeItem[]
  onOpen: (key: string) => void
  onToggle: (key: string) => void
  onAdd?: (key: string) => void
  onRename?: (key: string) => void
  onMove?: (key: string, offset: -1 | 1) => void
  // At the pointer, or under the row when opened with a key.
  onMenu: (key: string, at: DOMRect, keyboard: boolean) => void
  moreLabel: string
}

// A tree view (WAI-ARIA APG): one row in the tab order, arrow keys move and expand, Enter opens,
// F2 renames, Alt+arrows move, the menu key or Shift+F10 opens the context menu. Left and right
// follow the reading direction, so → expands in English and ← in Urdu.
function Tree(props: Props): React.JSX.Element {
  const { items, onOpen, onToggle } = props
  const [focusKey, setFocusKey] = useState<string>()
  const rows = useRef(new Map<string, HTMLDivElement>())
  // Enter or Escape ended the rename: the blur that follows is not a second answer.
  const answered = useRef(false)
  const focused =
    items.find((item) => item.key === focusKey) ??
    items.find((item) => item.selected) ??
    items.find((item) => item.current) ??
    items[0]

  const focus = (item: TreeItem | undefined): void => {
    if (!item) return
    setFocusKey(item.key)
    rows.current.get(item.key)?.focus()
  }
  const parentOf = (index: number): TreeItem | undefined =>
    items.slice(0, index).findLast((item) => item.level === 1)

  const onKey = (event: React.KeyboardEvent, item: TreeItem, index: number): void => {
    if (event.target !== event.currentTarget) return
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const key = rtl
      ? ({ ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' }[event.key] ?? event.key)
      : event.key
    if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      props.onMove?.(item.key, key === 'ArrowUp' ? -1 : 1)
    } else if (event.altKey) return
    else if (key === 'ArrowDown') focus(items[index + 1])
    else if (key === 'ArrowUp') focus(items[index - 1])
    else if (key === 'Home') focus(items[0])
    else if (key === 'End') focus(items.at(-1))
    else if (key === 'ArrowRight') {
      if (item.expanded === false) onToggle(item.key)
      else if (item.expanded) focus(items[index + 1])
    } else if (key === 'ArrowLeft') {
      if (item.expanded) onToggle(item.key)
      else if (item.level === 2) focus(parentOf(index))
    } else if (key === 'Enter') onOpen(item.key)
    else if (key === 'F2' && props.onRename) props.onRename(item.key)
    else if (key === 'ContextMenu' || (key === 'F10' && event.shiftKey)) {
      props.onMenu(item.key, event.currentTarget.getBoundingClientRect(), true)
    } else return
    event.preventDefault()
    // F2 must not also reach the app's own F2 (Rename Chapter).
    event.stopPropagation()
  }

  return (
    <div role="tree" aria-label={props.label} className="px-2">
      {items.map((item, index) => {
        const { rename } = item
        return (
          <div
            key={item.key}
            ref={(node) => {
              if (node) rows.current.set(item.key, node)
              else rows.current.delete(item.key)
            }}
            role="treeitem"
            aria-level={item.level}
            aria-expanded={item.expanded}
            aria-selected={item.selected}
            aria-label={rename ? undefined : item.label}
            tabIndex={item === focused ? 0 : -1}
            title={item.label}
            className={`tree-row group flex h-7 items-center gap-1.5 rounded-[6px] pe-1 text-[13px] ${
              item.selected
                ? 'bg-accent-soft font-medium text-accent'
                : item.current
                  ? 'font-medium hover:bg-hover'
                  : 'hover:bg-hover'
            }`}
            style={{ paddingInlineStart: item.level === 1 ? 2 : 22 }}
            onFocus={(e) => e.target === e.currentTarget && setFocusKey(item.key)}
            onClick={() => !rename && onOpen(item.key)}
            onDoubleClick={() => !rename && props.onRename?.(item.key)}
            onKeyDown={(e) => onKey(e, item, index)}
            onContextMenu={(e) => {
              e.preventDefault()
              props.onMenu(item.key, new DOMRect(e.clientX, e.clientY, 0, 0), false)
            }}
          >
            <span
              aria-hidden="true"
              className="flex size-4 shrink-0 items-center justify-center text-ink-faint"
              onClick={(e) => {
                if (item.expanded === undefined) return
                e.stopPropagation()
                onToggle(item.key)
              }}
            >
              {item.expanded !== undefined && (
                <Icon
                  name={item.expanded ? 'down' : 'chevron'}
                  className={`size-3 ${item.expanded ? '' : 'rtl:-scale-x-100'}`}
                />
              )}
            </span>
            <Icon
              name={item.icon}
              className={`size-[15px] ${item.selected ? 'text-accent' : 'text-ink-muted'}`}
            />
            {rename ? (
              <input
                // Opened by the writer to type the new title.
                autoFocus
                className="field h-6 min-w-0 flex-1 px-1.5 text-[13px] font-normal"
                aria-label={rename.label}
                dir="auto"
                placeholder={rename.placeholder}
                defaultValue={rename.value}
                onFocus={(e) => {
                  answered.current = false
                  e.target.select()
                }}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  if (!answered.current) rename.done(e.target.value)
                  answered.current = false
                }}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Escape') {
                    e.currentTarget.value = rename.value
                    // Before `done`, which may move the focus on (to a new scene's text).
                    answered.current = true
                    focus(item)
                    rename.done(null)
                  } else if (e.key === 'Enter') {
                    const title = e.currentTarget.value
                    answered.current = true
                    focus(item)
                    rename.done(title)
                  }
                }}
              />
            ) : (
              // <bdi>: an Urdu title in an English panel starts where the row starts.
              <span className="min-w-0 flex-1 truncate">
                <bdi>{item.label}</bdi>
              </span>
            )}
            {!rename && (
              <span
                aria-hidden="true"
                className={`flex shrink-0 ${
                  item.selected ? '' : 'opacity-0 group-hover:opacity-100 group-focus:opacity-100'
                }`}
              >
                {item.add && props.onAdd && (
                  <span
                    className="icon-btn size-5"
                    title={item.add}
                    onClick={(e) => {
                      e.stopPropagation()
                      props.onAdd!(item.key)
                    }}
                  >
                    <Icon name="plus" className="size-3.5" />
                  </span>
                )}
                {/* Never opens the row: the click stops here. */}
                {item.more !== false && (
                  <span
                    className="icon-btn size-5"
                    title={props.moreLabel}
                    onClick={(e) => {
                      e.stopPropagation()
                      const { left, bottom } = e.currentTarget.getBoundingClientRect()
                      props.onMenu(item.key, new DOMRect(left, bottom, 0, 0), false)
                    }}
                  >
                    <Icon name="more" className="size-3.5" />
                  </span>
                )}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default Tree
