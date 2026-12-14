import { useSyncExternalStore } from 'react'
import type { MenuNode, ScenePosition } from '../../../shared/types'

// Which menu the page shows (Windows and Linux): main builds every menu and runs every pick
// (menu.ts); Menu.tsx draws the one open here.

export interface Open {
  nodes: MenuNode[]
  // Under a title bar button (its rect), or at a point (a zero-size rect).
  anchor: DOMRect
  label?: string
  // The title bar group shown, if any: its button is marked open and ← → move to the next one.
  // For a recent book's menu, its folder: its button is marked open.
  group?: string
  // Opened by keyboard: the first item gets the focus.
  keyboard: boolean
  onSide?: (key: 'ArrowLeft' | 'ArrowRight') => void
  // Where the focus goes back to when the menu closes.
  restore: HTMLElement | null
  // A new number for each menu shown.
  id: number
}

let open: Open | null = null
let shown = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const emit = (): void => listeners.forEach((listener) => listener())

export function openMenu(menu: Omit<Open, 'restore' | 'id'>): void {
  // A modal dialog makes the rest of the page inert, menus included.
  if (document.querySelector('dialog:modal')) return
  // Moving to the next group keeps the place the focus came from.
  const restore = open?.restore ?? (document.activeElement as HTMLElement | null)
  open = { ...menu, restore, id: ++shown }
  // The title bar stops moving the window, so a click on its empty part closes the menu.
  document.documentElement.dataset.menu = ''
  emit()
}

export function closeMenu(): void {
  if (!open) return
  const { restore } = open
  open = null
  delete document.documentElement.dataset.menu
  emit()
  restore?.focus()
}

export const useOpenMenu = (): Open | null => useSyncExternalStore(subscribe, () => open)

// Shows main's context menu for the text, a chapter, a scene or a reference at the pointer (a
// zero-size `anchor`), or for a recent book under its button. `keyboard`: opened with a key, so the
// first item gets the focus. `scene`: where a scene is in its chapter, for its Move items.
export async function contextMenu(
  kind: 'editor' | 'chapter' | 'recent' | 'scene' | 'reference',
  id: number | string | undefined,
  anchor: DOMRect,
  keyboard = false,
  label?: string,
  scene?: ScenePosition
): Promise<void> {
  const { left, bottom } = anchor
  const nodes = await (
    kind === 'editor' || kind === 'chapter'
      ? window.api.menu.popup(kind, id as number | undefined, left, bottom)
      : // Two calls, as TypeScript matches each call to one overload.
        kind === 'recent'
        ? window.api.menu.popup(kind, String(id), left, bottom)
        : window.api.menu.popup(kind, String(id), left, bottom, scene)
  ).catch(() => undefined)
  if (nodes)
    openMenu({ nodes, anchor, keyboard, label, group: kind === 'recent' ? String(id) : undefined })
}

// The focus is back where it was before main runs the item, so Copy and Paste act on the text.
export function pick(path: number[]): void {
  closeMenu()
  void window.api.menu.click(path).catch(() => {})
}

export const rtl = (): boolean => document.documentElement.dir === 'rtl'
const MARGIN = 4

// Places `menu` under `anchor` (a title bar button), at it (a point), or beside it (the item a
// submenu belongs to): toward the end of the line, flipped or moved so it stays in the window.
export function place(menu: HTMLElement, anchor: DOMRect, beside: boolean): void {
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
