import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuNode } from '../../../shared/types'
import { closeMenu, contextMenu, openMenu, pick, place, rtl } from './menus'

const nodes: MenuNode[] = [{ label: 'Open', enabled: true }]
const api = { popup: vi.fn(), click: vi.fn() }

beforeEach(() => {
  api.popup.mockResolvedValue(nodes)
  api.click.mockResolvedValue(undefined)
  Object.assign(window, { api: { menu: api } })
})
afterEach(() => {
  closeMenu()
  document.body.replaceChildren()
  document.documentElement.dir = 'ltr'
})

// A menu 200 × 150 px.
function menu(): HTMLElement {
  const element = document.createElement('div')
  Object.assign(element.style, { position: 'fixed', width: '200px', height: '150px' })
  document.body.append(element)
  return element
}

const at = (element: HTMLElement): [number, number] => [
  parseFloat(element.style.left),
  parseFloat(element.style.top)
]

describe('place', () => {
  it('hangs a menu from its button, lined up with the start of the line', () => {
    const element = menu()
    place(element, new DOMRect(50, 0, 40, 36), false)
    expect(at(element)).toEqual([50, 36])
    expect(element.style.maxHeight).toBe(`${window.innerHeight - 8}px`)

    document.documentElement.dir = 'rtl'
    expect(rtl()).toBe(true)
    place(element, new DOMRect(300, 0, 40, 36), false)
    expect(at(element)).toEqual([340 - 200, 36])
  })

  it('keeps a menu inside the window at its edges', () => {
    const element = menu()
    place(element, new DOMRect(window.innerWidth - 20, 0, 20, 36), false)
    expect(at(element)).toEqual([window.innerWidth - 4 - 200, 36])
    document.documentElement.dir = 'rtl'
    place(element, new DOMRect(0, 0, 20, 36), false)
    expect(at(element)[0]).toBe(4)
  })

  it('opens a context menu near the bottom upward, from the pointer', () => {
    const element = menu()
    const bottom = window.innerHeight - 20
    place(element, new DOMRect(100, bottom, 0, 0), false)
    expect(at(element)).toEqual([100, bottom - 150])
    // A button's menu never turns upward; it is moved up only as far as it must.
    place(element, new DOMRect(100, bottom - 36, 40, 36), false)
    expect(at(element)).toEqual([100, window.innerHeight - 4 - 150])
  })

  it('opens a submenu beside its item, toward the end of the line, or the other side if it must', () => {
    const element = menu()
    const item = (left: number): DOMRect => new DOMRect(left, 100, 180, 28)
    place(element, item(20), true)
    expect(at(element)).toEqual([20 + 180 + 4, 100 - 5])
    // No room after it: before it.
    place(element, item(window.innerWidth - 200), true)
    expect(at(element)[0]).toBe(window.innerWidth - 200 - 4 - 200)

    document.documentElement.dir = 'rtl'
    place(element, item(window.innerWidth - 200), true)
    expect(at(element)[0]).toBe(window.innerWidth - 200 - 4 - 200)
    place(element, item(20), true)
    expect(at(element)[0]).toBe(20 + 180 + 4)
  })
})

describe('openMenu and closeMenu', () => {
  it('marks the page while a menu is open and gives the focus back when it closes', () => {
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    openMenu({ nodes, anchor: new DOMRect(), keyboard: true })
    expect(document.documentElement.dataset.menu).toBe('')
    document.body.appendChild(document.createElement('input')).focus()
    // The next group keeps the first one's place to go back to.
    openMenu({ nodes, anchor: new DOMRect(), keyboard: true, group: 'edit' })
    closeMenu()
    expect(document.documentElement.dataset.menu).toBeUndefined()
    expect(document.activeElement).toBe(button)
    // Closing again does nothing.
    closeMenu()
    expect(document.activeElement).toBe(button)
  })

  it('opens no menu while a modal dialog is open', () => {
    document.body.appendChild(document.createElement('dialog')).showModal()
    openMenu({ nodes, anchor: new DOMRect(), keyboard: false })
    expect(document.documentElement.dataset.menu).toBeUndefined()
  })
})

describe('contextMenu and pick', () => {
  it('asks main for the menu of what was clicked, at the pointer', async () => {
    await contextMenu('chapter', 3, new DOMRect(10, 20, 0, 0))
    expect(api.popup).toHaveBeenLastCalledWith('chapter', 3, 10, 20)
    await contextMenu('scene', '3:abc', new DOMRect(10, 20, 0, 0), true, 'River', 'first')
    expect(api.popup).toHaveBeenLastCalledWith('scene', '3:abc', 10, 20, 'first')
    await contextMenu('recent', '/books/A', new DOMRect(10, 20, 30, 30))
    expect(api.popup).toHaveBeenLastCalledWith('recent', '/books/A', 10, 50)
    expect(document.documentElement.dataset.menu).toBe('')
  })

  it('shows nothing when main has no menu to give', async () => {
    api.popup.mockRejectedValue(new Error('Unknown context menu'))
    await contextMenu('reference', 'abc', new DOMRect())
    expect(document.documentElement.dataset.menu).toBeUndefined()
  })

  it('closes the menu before main runs the item, and ignores a failed run', async () => {
    openMenu({ nodes, anchor: new DOMRect(), keyboard: false })
    api.click.mockRejectedValue(new Error('gone'))
    pick([0, 2])
    expect(document.documentElement.dataset.menu).toBeUndefined()
    expect(api.click).toHaveBeenCalledWith([0, 2])
    await Promise.resolve()
  })
})
