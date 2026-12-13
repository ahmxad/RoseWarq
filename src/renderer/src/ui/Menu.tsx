import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { keyLabel } from '../../../shared/commands'
import type { MenuNode } from '../../../shared/types'
import Icon from './Icon'
import { closeMenu, type Open, pick, useOpenMenu } from './menus'

// The title bar's menus and the context menus on Windows and Linux, as menus.ts has them open:
// drawn here and chosen with the mouse or the keyboard.

const plain = (label: string): string => label.replace('&', '')
const rtl = (): boolean => document.documentElement.dir === 'rtl'
const MARGIN = 4
// How long the pointer may rest before a submenu opens or closes, so it can cross other items.
const HOVER_MS = 200

// Places `menu` under `anchor` (a title bar button), at it (a point), or beside it (the item a
// submenu belongs to): toward the end of the line, flipped or moved so it stays in the window.
function place(menu: HTMLElement, anchor: DOMRect, beside: boolean): void {
  const { innerWidth: width, innerHeight: height } = window
  menu.style.maxHeight = `${height - 2 * MARGIN}px`
  const box = menu.getBoundingClientRect()
  const end = rtl() ? -1 : 1
  let x: number
  let y: number
  if (beside) {
    const after = end > 0 ? anchor.right + MARGIN : anchor.left - MARGIN - box.width
    const before = end > 0 ? anchor.left - MARGIN - box.width : anchor.right + MARGIN
    const fits = (at: number): boolean => at >= MARGIN && at + box.width <= width - MARGIN
    x = fits(after) || !fits(before) ? after : before
    // The first item lines up with the item it belongs to.
    y = anchor.top - MARGIN - 1
  } else {
    // Under a button its edges line up; at a point it opens toward the end of the line.
    x = end > 0 ? anchor.left : anchor.right - box.width
    y = anchor.bottom
    // A context menu near the bottom opens upward when there is room.
    if (anchor.height === 0 && y + box.height > height - MARGIN && y - box.height >= MARGIN) {
      y -= box.height
    }
  }
  x = Math.max(MARGIN, Math.min(x, width - MARGIN - box.width))
  y = Math.max(MARGIN, Math.min(y, height - MARGIN - box.height))
  menu.style.left = `${x}px`
  menu.style.top = `${y}px`
}

interface ListProps {
  nodes: MenuNode[]
  // The indices that lead to this list in the menu main built.
  path: number[]
  anchor: DOMRect
  label?: string
  focusFirst: boolean
  // For a submenu: closes it and gives the focus back to its item.
  onClose?: () => void
  // For a submenu: the pointer arrived, so the parent keeps it open.
  onEnter?: () => void
  // At the top level: ← → move along the title bar.
  onSide?: Open['onSide']
}

function List(props: ListProps): React.JSX.Element {
  const { nodes, path, onClose } = props
  const ref = useRef<HTMLDivElement>(null)
  // The open submenu, beside its item, and whether to focus its first item.
  const [sub, setSub] = useState<{ index: number; anchor: DOMRect; focus: boolean } | null>(null)
  const timer = useRef<number>(0)
  const items = (): HTMLElement[] => [
    ...ref.current!.querySelectorAll<HTMLElement>(':scope > * > [data-index]')
  ]
  const itemAt = (index: number): HTMLElement | undefined =>
    items().find((item) => Number(item.dataset.index) === index)
  const openSub = (index: number, focus: boolean): void =>
    setSub({ index, anchor: itemAt(index)!.getBoundingClientRect(), focus })

  useLayoutEffect(() => {
    place(ref.current!, props.anchor, path.length > 0)
    if (props.focusFirst) items()[0]?.focus()
    else ref.current!.focus()
    // Placed once: a menu does not follow its anchor (it closes when the window changes size).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const later = (run: () => void): void => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(run, HOVER_MS)
  }

  const activate = (index: number, keyboard: boolean): void => {
    const node = nodes[index]
    if (!node.enabled) return
    if (node.submenu) {
      clearTimeout(timer.current)
      openSub(index, keyboard)
    } else pick([...path, index])
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const list = items()
    const at = list.indexOf(document.activeElement as HTMLElement)
    const index = at === -1 ? -1 : Number(list[at].dataset.index)
    const [inward, outward] = rtl() ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft']
    const key = event.key
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const step = key === 'ArrowDown' ? 1 : -1
      const from = at === -1 ? (step > 0 ? -1 : 0) : at
      list[(from + step + list.length) % list.length]?.focus()
    } else if (key === 'Home' || key === 'End') {
      list[key === 'Home' ? 0 : list.length - 1]?.focus()
    } else if (key === 'Enter' || key === ' ') {
      if (index !== -1) activate(index, true)
    } else if (key === inward && index !== -1 && nodes[index].submenu) {
      activate(index, true)
    } else if ((key === 'ArrowLeft' || key === 'ArrowRight') && (key === outward || !onClose)) {
      if (onClose) onClose()
      else props.onSide?.(key)
    } else if (key === 'Escape') {
      if (onClose) onClose()
      else closeMenu()
    } else if (key === 'Tab') {
      closeMenu()
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // A letter goes to the next item with that access key or first letter, in any layout.
      const letter = key.toLocaleLowerCase()
      const starts = (item: HTMLElement): boolean => {
        const label = nodes[Number(item.dataset.index)].label.toLocaleLowerCase()
        return label.split('&')[1]?.startsWith(letter) || plain(label).startsWith(letter)
      }
      const order = [...list.slice(at + 1), ...list.slice(0, at + 1)]
      order.find(starts)?.focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={props.label}
      tabIndex={-1}
      dir={rtl() ? 'rtl' : 'ltr'}
      className={`menu ${path.length ? 'menu-sub' : ''}`}
      onKeyDown={onKeyDown}
      onPointerEnter={props.onEnter}
      onPointerLeave={() => {
        // Nothing stays lit when the pointer leaves, unless it went into the open submenu.
        if (!sub && ref.current!.contains(document.activeElement)) ref.current!.focus()
      }}
    >
      {nodes.map((node, index) => {
        if (node.type === 'separator') {
          return <div key={index} role="separator" className="menu-separator" />
        }
        const [before, after = ''] = node.label.split('&')
        const expanded = sub?.index === index
        return (
          <div key={index} role="none">
            <div
              data-index={index}
              role={
                node.type === 'checkbox'
                  ? 'menuitemcheckbox'
                  : node.type === 'radio'
                    ? 'menuitemradio'
                    : 'menuitem'
              }
              tabIndex={-1}
              aria-disabled={!node.enabled || undefined}
              aria-checked={node.type ? node.checked === true : undefined}
              aria-haspopup={node.submenu ? 'menu' : undefined}
              aria-expanded={node.submenu ? expanded : undefined}
              aria-keyshortcuts={node.keys?.replace('Mod', 'Control')}
              className={`menu-item ${node.danger ? 'menu-item-danger' : ''}`}
              // The focus and the text's selection stay put; the menu moves the focus itself.
              onMouseDown={(event) => event.preventDefault()}
              onPointerMove={(event) => {
                if (event.currentTarget === document.activeElement) return
                // A disabled item is not lit by the pointer, only reached by the keyboard.
                ;(node.enabled ? event.currentTarget : ref.current!).focus()
                if (node.enabled && node.submenu) later(() => openSub(index, false))
                else if (sub) later(() => setSub(null))
                else clearTimeout(timer.current)
              }}
              onClick={() => activate(index, false)}
            >
              <span className="menu-check" aria-hidden="true">
                {node.checked &&
                  (node.type === 'radio' ? (
                    <span className="menu-dot" />
                  ) : (
                    <Icon name="check" className="size-3.5" />
                  ))}
              </span>
              <span className="menu-label">
                {before}
                {after && <span className="menu-mnemonic">{after[0]}</span>}
                {after.slice(1)}
              </span>
              {node.keys && (
                <span className="menu-keys" dir="ltr">
                  {keyLabel(node.keys, false)}
                </span>
              )}
              {node.submenu && <Icon name="chevron" className="menu-chevron rtl:-scale-x-100" />}
            </div>
            {expanded && (
              <List
                nodes={node.submenu!}
                path={[...path, index]}
                anchor={sub.anchor}
                label={plain(node.label)}
                focusFirst={sub.focus}
                onEnter={() => clearTimeout(timer.current)}
                onClose={() => {
                  setSub(null)
                  itemAt(index)?.focus()
                }}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// The open menu, if any. Mounted once, at the root of the page.
function Menus(): React.JSX.Element | null {
  const menu = useOpenMenu()

  useEffect(() => {
    if (!menu) return
    // A press outside closes the menu; a title bar group's button opens its own instead.
    const onDown = (event: PointerEvent): void => {
      if (!(event.target as Element).closest?.('.menu, [data-group]')) closeMenu()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('blur', closeMenu)
    window.addEventListener('resize', closeMenu)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('blur', closeMenu)
      window.removeEventListener('resize', closeMenu)
    }
  }, [menu])

  if (!menu) return null
  return (
    <List
      // A new menu is a new list: placed and focused again.
      key={menu.id}
      nodes={menu.nodes}
      path={[]}
      anchor={menu.anchor}
      label={menu.label}
      focusFirst={menu.keyboard}
      onSide={menu.onSide}
    />
  )
}

export default Menus
