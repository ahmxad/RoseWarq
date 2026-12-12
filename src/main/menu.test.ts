import type { MenuItemConstructorOptions as Item } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import type { CommandMessage } from '../shared/commands'
import type { MenuState } from '../shared/types'

const electron = await vi.hoisted(() =>
  import('../../tests/support/electron').then((m) => m.fakeElectron())
)
vi.mock('electron', () => electron.module)

const { contextTemplate, menuTemplate, registerMenuHandlers, validMenuState } =
  await import('./menu')
const { overlayColors } = await import('./window')

const state = (change: Partial<MenuState> = {}): MenuState => ({
  ...validMenuState(null),
  ...change
})

// Every item of a template, submenus included.
const all = (items: Item[]): Item[] =>
  items.flatMap((item) => [item, ...(Array.isArray(item.submenu) ? all(item.submenu) : [])])
const find = (items: Item[], id: string): Item => all(items).find((item) => item.id === id)!
const byLabel = (items: Item[], label: string): Item =>
  all(items).find((item) => item.label === label)!

const chapters: MenuState['choices'] = {
  'navigate.goto': {
    items: [
      { value: 1, label: 'پہلا باب' },
      { value: 4, label: 'Two' },
      { value: 2, label: 'Three' }
    ],
    current: 4
  }
}

describe('validMenuState', () => {
  it('gives an empty English menu for anything that is not a state', () => {
    for (const raw of [null, 3, 'x', [], { enabled: 'file.save', choices: 5 }]) {
      expect(validMenuState(raw)).toEqual({
        uiLang: 'en',
        enabled: [],
        checked: [],
        canUndo: false,
        canRedo: false,
        choices: {
          'file.openRecent': { items: [] },
          'view.theme': { items: [] },
          'format.font': { items: [] },
          'navigate.goto': { items: [] }
        }
      })
    }
  })

  it('keeps known commands and well-formed choices only', () => {
    const valid = validMenuState({
      uiLang: 'ur',
      enabled: ['file.save', 'nope', 7, '__proto__'],
      checked: ['view.focus'],
      canUndo: true,
      canRedo: 'yes',
      choices: {
        'navigate.goto': {
          items: [
            { value: 1, label: 'x'.repeat(500) },
            { value: 1.5, label: 'bad id' },
            { value: {}, label: 'bad value' },
            { value: 'a', label: 3 },
            null
          ],
          current: { evil: true }
        },
        'view.theme': { items: [{ value: 'dark', label: 'Midnight' }], current: 'dark' },
        other: { items: [{ value: 1, label: 'ignored' }] }
      }
    })
    expect(valid.uiLang).toBe('ur')
    expect(valid.enabled).toEqual(['file.save'])
    expect(valid.checked).toEqual(['view.focus'])
    expect([valid.canUndo, valid.canRedo]).toEqual([true, false])
    expect(valid.choices['navigate.goto']).toEqual({
      items: [{ value: 1, label: 'x'.repeat(200) }]
    })
    expect(valid.choices['view.theme']).toEqual({
      items: [{ value: 'dark', label: 'Midnight' }],
      current: 'dark'
    })
    expect(valid.choices).not.toHaveProperty('other')
  })

  it('caps huge lists', () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ value: i + 1, label: `${i}` }))
    const valid = validMenuState({
      enabled: Array(1000).fill('file.save'),
      choices: { 'navigate.goto': { items: many } }
    })
    expect(valid.enabled).toHaveLength(200)
    expect(valid.choices['navigate.goto']!.items).toHaveLength(2000)
  })
})

describe('menuTemplate', () => {
  const groups = (items: Item[]): string[] => items.map((item) => String(item.label ?? item.role))

  it('has the ten groups on Windows and Linux, and the app menu first on macOS', () => {
    expect(groups(menuTemplate(state(), false, vi.fn()))).toEqual([
      '&File',
      '&Edit',
      '&View',
      '&Insert',
      'F&ormat',
      '&Book',
      '&Navigate',
      '&Tools',
      '&Window',
      '&Help'
    ])
    const mac = menuTemplate(state(), true, vi.fn())
    expect(mac[0].role).toBe('appMenu')
    expect(groups(mac.slice(1))[0]).toBe('File')
    expect(find(mac, 'tools.settings')).toBeDefined()
    // Settings is in the app menu on macOS, and in Tools elsewhere.
    expect(all(mac).filter((item) => item.id === 'tools.settings')).toHaveLength(1)
  })

  it('disables every command the renderer did not enable', () => {
    const menu = menuTemplate(state({ enabled: ['file.open'] }), false, vi.fn())
    expect(find(menu, 'file.open').enabled).toBe(true)
    for (const id of ['file.save', 'file.exportPdf', 'navigate.next', 'book.newChapter']) {
      expect(find(menu, id).enabled, id).toBe(false)
    }
    expect(find(menu, 'navigate.goto').enabled).toBe(false)
  })

  it('checks what is on, and the current choice', () => {
    const menu = menuTemplate(
      state({
        enabled: ['view.binder', 'navigate.goto', 'format.bold'],
        checked: ['view.binder', 'format.rtl'],
        choices: chapters
      }),
      false,
      vi.fn()
    )
    expect(find(menu, 'view.binder')).toMatchObject({ type: 'checkbox', checked: true })
    expect(find(menu, 'view.focus')).toMatchObject({ type: 'checkbox', checked: false })
    expect(find(menu, 'format.rtl')).toMatchObject({ type: 'radio', checked: true })
    const goto = find(menu, 'navigate.goto').submenu as Item[]
    expect(goto.map((item) => [item.label, item.checked])).toEqual([
      ['پہلا باب', false],
      ['Two', true],
      ['Three', false]
    ])
  })

  it('shows shortcuts without registering them, so the page gets the key', () => {
    const menu = menuTemplate(state(), false, vi.fn())
    expect(find(menu, 'tools.palette')).toMatchObject({
      accelerator: 'CmdOrCtrl+Shift+P',
      registerAccelerator: false
    })
    expect(find(menu, 'file.newBook').accelerator).toBeUndefined()
  })

  it('sends the command, with the chosen value', () => {
    const send = vi.fn<(message: CommandMessage) => void>()
    const menu = menuTemplate(state({ choices: chapters }), false, send)
    const click = (item: Item): void => (item.click as () => void)()
    click(find(menu, 'file.save'))
    click((find(menu, 'navigate.goto').submenu as Item[])[2])
    expect(send.mock.calls).toEqual([[{ id: 'file.save' }], [{ id: 'navigate.goto', arg: 2 }]])
  })

  it('follows the interface language, Electron roles included', () => {
    const menu = menuTemplate(state({ uiLang: 'ur' }), false, vi.fn())
    expect(menu[0].label).toBe('فائل')
    expect(find(menu, 'file.save').label).toBe('محفوظ کریں')
    expect(byLabel(menu, 'واپس کریں').role).toBe('undo')
    expect(byLabel(menu, 'RoseWarq بند کریں').role).toBe('quit')
  })

  it('follows the editor history for undo and redo, and shows an empty choice as none', () => {
    const menu = menuTemplate(state({ canUndo: true }), false, vi.fn())
    expect(byLabel(menu, 'Undo').enabled).toBe(true)
    expect(byLabel(menu, 'Redo').enabled).toBe(false)
    expect((find(menu, 'file.openRecent').submenu as Item[])[0]).toMatchObject({
      label: 'None',
      enabled: false
    })
  })
})

describe('contextTemplate', () => {
  it('offers editing and formatting in the text', () => {
    const menu = contextTemplate(state({ enabled: ['format.bold'] }), 'editor', undefined, vi.fn())
    expect(menu.map((item) => item.role ?? item.id ?? item.label ?? item.type)).toEqual([
      'undo',
      'redo',
      'separator',
      'cut',
      'copy',
      'paste',
      'selectAll',
      'separator',
      'format.bold',
      'format.italic',
      'separator',
      'format.quote',
      'format.bullets',
      'format.numbers',
      'separator',
      'Paragraph Direction'
    ])
    expect(find(menu, 'format.bold').enabled).toBe(true)
  })

  it('acts on the clicked chapter, and moves it only within the book', () => {
    const send = vi.fn<(message: CommandMessage) => void>()
    const on = state({ enabled: ['book.newChapter'], choices: chapters })
    const first = contextTemplate(on, 'chapter', 1, send)
    expect(first[0].label).toBe('Open Chapter')
    expect(find(first, 'book.moveUp').enabled).toBe(false)
    expect(find(first, 'book.moveDown').enabled).toBe(true)
    ;(find(first, 'book.rename').click as () => void)()
    expect(send).toHaveBeenCalledWith({ id: 'book.rename', arg: 1 })
    const last = contextTemplate(on, 'chapter', 2, send)
    expect(find(last, 'book.moveDown').enabled).toBe(false)
    // Without a book nothing can be done to a chapter.
    const none = contextTemplate(state({ choices: chapters }), 'chapter', 4, send)
    expect(find(none, 'book.rename').enabled).toBe(false)
  })
})

describe('menu IPC', () => {
  // The title bar's menus and window buttons are for Windows and Linux; macOS keeps its own.
  registerMenuHandlers('linux')

  it('builds the menu once per change and keeps it out of the window', async () => {
    await electron.invoke('menu:state', { enabled: ['file.open'] })
    const first = electron.menu
    expect(find(first!, 'file.open').enabled).toBe(true)
    // The title bar shows it instead (not on macOS, whose menu is the system's).
    expect(electron.menuBarVisible).toBe(false)
    await electron.invoke('menu:state', { enabled: ['file.open'] })
    expect(electron.menu).toBe(first)
    await electron.invoke('menu:state', { checked: ['view.focus'] })
    expect(electron.menu).not.toBe(first)
    expect(electron.menuBarVisible).toBe(false)
  })

  it('paints the window buttons in the theme and focus mode the page reports', async () => {
    const theme = (current: string): MenuState['choices'] => ({
      'view.theme': { items: [{ value: current, label: current }], current }
    })
    await electron.invoke('menu:state', { choices: theme('dark') })
    expect(electron.overlay).toEqual(overlayColors('dark', false))
    const sets = electron.overlaySets
    await electron.invoke('menu:state', { choices: theme('dark'), enabled: ['file.save'] })
    expect(electron.overlaySets).toBe(sets)
    await electron.invoke('menu:state', { choices: theme('sepia'), checked: ['view.focus'] })
    expect(electron.overlay).toEqual(overlayColors('sepia', true))
    // An unknown theme leaves the colors as they are.
    await electron.invoke('menu:state', { choices: theme('neon') })
    expect(electron.overlay).toEqual(overlayColors('sepia', true))
  })

  it('sends a click to the window that reported the state', async () => {
    const event = (await import('../../tests/support/electron')).appEvent()
    await electron.invokeFrom(event, 'menu:state', { enabled: ['file.save'], uiLang: 'ur' })
    ;(find(electron.menu!, 'file.save').click as () => void)()
    expect(event.sender.send).toHaveBeenCalledWith('command', { id: 'file.save' })
  })

  it('shows context menus only for the text and for chapters of the book', async () => {
    await electron.invoke('menu:state', { choices: chapters })
    await electron.invoke('menu:popup', 'editor')
    await electron.invoke('menu:popup', 'chapter', 4)
    expect(electron.popups).toHaveLength(2)
    for (const [kind, id] of [
      ['chapter', 9],
      ['chapter', '4'],
      ['window', 1],
      [null, undefined]
    ]) {
      await expect(electron.invoke('menu:popup', kind, id)).rejects.toThrow('Unknown context menu')
    }
    expect(electron.popups).toHaveLength(2)
  })

  it('shows a group of the menu bar under a title bar button, and nothing else', async () => {
    electron.popups.length = 0
    electron.popupAt.length = 0
    await electron.invoke('menu:state', { enabled: ['file.open'] })
    await electron.invoke('menu:popup', 'bar', 'file', 10.4, 36)
    expect(find(electron.popups[0], 'file.open').enabled).toBe(true)
    expect(electron.popupAt[0]).toEqual({ x: 10, y: 36 })
    await electron.invoke('menu:popup', 'bar', 'help', 0, 0)
    expect(all(electron.popups[1]).some((item) => item.role === 'about')).toBe(true)
    await electron.invoke('menu:popup', 'bar', 'all', 0, 36)
    expect(electron.popups[2].map((item) => item.label)).toEqual(
      menuTemplate(state(), false, () => {}).map((item) => item.label)
    )
    for (const args of [
      ['nope', 0, 0],
      ['__proto__', 0, 0],
      ['constructor', 0, 0],
      [null, 0, 0],
      ['file', NaN, 0],
      ['file', 0, Infinity],
      ['file', '1', 0],
      ['file']
    ]) {
      await expect(electron.invoke('menu:popup', 'bar', ...args)).rejects.toThrow('Unknown menu')
    }
    expect(electron.popups).toHaveLength(3)
  })
})
