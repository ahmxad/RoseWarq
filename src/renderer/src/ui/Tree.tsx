import { memo, useLayoutEffect, useRef, useState } from 'react'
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
  const { items } = props
  const [focusKey, setFocusKey] = useState<string>()
  const focused =
    items.find((item) => item.key === focusKey) ??
    items.find((item) => item.selected) ??
    items.find((item) => item.current) ??
    items[0]
  // The latest props for the handlers, which stay the same object so that a row re-renders only
  // when its own item changes: a book can have thousands of rows.
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  const [act] = useState((): Act => {
    const rows = new Map<string, HTMLDivElement>()
    const itemOf = (key: string): [TreeItem | undefined, number] => {
      const index = latest.current.items.findIndex((item) => item.key === key)
      return [latest.current.items[index], index]
    }
    const focus = (item: TreeItem | undefined): void => {
      if (!item) return
      setFocusKey(item.key)
      rows.get(item.key)?.focus()
    }
    return {
      rows,
      focused: (key) => setFocusKey(key),
      open: (key) => latest.current.onOpen(key),
      toggle: (key) => latest.current.onToggle(key),
      add: (key) => latest.current.onAdd?.(key),
      rename: (key) => latest.current.onRename?.(key),
      menu: (key, at, keyboard) => latest.current.onMenu(key, at, keyboard),
      done(key, title) {
        const [item] = itemOf(key)
        focus(item)
        item?.rename?.done(title)
      },
      key(event, key) {
        if (event.target !== event.currentTarget) return
        const { items, onToggle } = latest.current
        const [item, index] = itemOf(key)
        if (!item) return
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
        const name = rtl
          ? ({ ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' }[event.key] ?? event.key)
          : event.key
        if (event.altKey && (name === 'ArrowUp' || name === 'ArrowDown')) {
          latest.current.onMove?.(key, name === 'ArrowUp' ? -1 : 1)
        } else if (event.altKey) return
        else if (name === 'ArrowDown') focus(items[index + 1])
        else if (name === 'ArrowUp') focus(items[index - 1])
        else if (name === 'Home') focus(items[0])
        else if (name === 'End') focus(items.at(-1))
        else if (name === 'ArrowRight') {
          if (item.expanded === false) onToggle(key)
          else if (item.expanded) focus(items[index + 1])
        } else if (name === 'ArrowLeft') {
          if (item.expanded) onToggle(key)
          else if (item.level === 2) focus(items.slice(0, index).findLast((i) => i.level === 1))
        } else if (name === 'Enter') latest.current.onOpen(key)
        else if (name === 'F2' && latest.current.onRename) latest.current.onRename(key)
        else if (name === 'ContextMenu' || (name === 'F10' && event.shiftKey)) {
          latest.current.onMenu(key, event.currentTarget.getBoundingClientRect(), true)
        } else return
        event.preventDefault()
        // F2 must not also reach the app's own F2 (Rename Chapter).
        event.stopPropagation()
      }
    }
  })

  return (
    <div role="tree" aria-label={props.label} className="px-2">
      {items.map((item) => (
        <Row
          key={item.key}
          item={item}
          tabbable={item === focused}
          canAdd={props.onAdd !== undefined}
          moreLabel={props.moreLabel}
          act={act}
        />
      ))}
    </div>
  )
}

interface Act {
  rows: Map<string, HTMLDivElement>
  focused: (key: string) => void
  open: (key: string) => void
  toggle: (key: string) => void
  add: (key: string) => void
  rename: (key: string) => void
  menu: (key: string, at: DOMRect, keyboard: boolean) => void
  done: (key: string, title: string | null) => void
  key: (event: React.KeyboardEvent<HTMLDivElement>, key: string) => void
}

interface RowProps {
  item: TreeItem
  tabbable: boolean
  canAdd: boolean
  moreLabel: string
  act: Act
}

// Equal when what the row shows is the same; `done` is looked up when it is called.
const sameRow = (a: RowProps, b: RowProps): boolean =>
  a.tabbable === b.tabbable &&
  a.canAdd === b.canAdd &&
  a.moreLabel === b.moreLabel &&
  a.act === b.act &&
  (Object.keys(a.item) as (keyof TreeItem)[])
    .concat(Object.keys(b.item) as (keyof TreeItem)[])
    .every((field) =>
      field === 'rename'
        ? a.item.rename?.value === b.item.rename?.value &&
          a.item.rename?.label === b.item.rename?.label &&
          a.item.rename?.placeholder === b.item.rename?.placeholder &&
          !a.item.rename === !b.item.rename
        : a.item[field] === b.item[field]
    )

const Row = memo(function Row({ item, tabbable, canAdd, moreLabel, act }: RowProps) {
  const { rename, key } = item
  // Enter or Escape ended the rename: the blur that follows is not a second answer.
  const answered = useRef(false)
  return (
    <div
      ref={(node) => {
        if (node) act.rows.set(key, node)
        else act.rows.delete(key)
      }}
      role="treeitem"
      aria-level={item.level}
      aria-expanded={item.expanded}
      aria-selected={item.selected}
      aria-label={rename ? undefined : item.label}
      tabIndex={tabbable ? 0 : -1}
      title={item.label}
      className={`tree-row group flex h-7 items-center gap-1.5 rounded-[6px] pe-1 text-[13px] ${
        item.selected
          ? 'bg-accent-soft font-medium text-accent'
          : item.current
            ? 'font-medium hover:bg-hover'
            : 'hover:bg-hover'
      }`}
      style={{ paddingInlineStart: item.level === 1 ? 2 : 22 }}
      onFocus={(e) => e.target === e.currentTarget && act.focused(key)}
      onClick={() => !rename && act.open(key)}
      onDoubleClick={() => !rename && act.rename(key)}
      onKeyDown={(e) => act.key(e, key)}
      onContextMenu={(e) => {
        e.preventDefault()
        act.menu(key, new DOMRect(e.clientX, e.clientY, 0, 0), false)
      }}
    >
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center text-ink-faint"
        onClick={(e) => {
          if (item.expanded === undefined) return
          e.stopPropagation()
          act.toggle(key)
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
            if (!answered.current) act.done(key, e.target.value)
            answered.current = false
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key !== 'Escape' && e.key !== 'Enter') return
            // Before `done`, which may move the focus on (to a new scene's text).
            answered.current = true
            act.done(key, e.key === 'Enter' ? e.currentTarget.value : null)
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
          {item.add && canAdd && (
            <span
              className="icon-btn size-5"
              title={item.add}
              onClick={(e) => {
                e.stopPropagation()
                act.add(key)
              }}
            >
              <Icon name="plus" className="size-3.5" />
            </span>
          )}
          {/* Never opens the row: the click stops here. */}
          {item.more !== false && (
            <span
              className="icon-btn size-5"
              title={moreLabel}
              onClick={(e) => {
                e.stopPropagation()
                const { left, bottom } = e.currentTarget.getBoundingClientRect()
                act.menu(key, new DOMRect(left, bottom, 0, 0), false)
              }}
            >
              <Icon name="more" className="size-3.5" />
            </span>
          )}
        </span>
      )}
    </div>
  )
}, sameRow)

export default Tree
