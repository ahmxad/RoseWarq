import type { MenuItemConstructorOptions as Item } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import type { CommandMessage } from '../shared/commands'
import type { MenuNode, MenuState } from '../shared/types'

const electron = await vi.hoisted(() =>
  import('../../tests/support/electron').then((m) => m.fakeElectron())
)
vi.mock('electron', () => electron.module)

const {
  contextTemplate,
  menuTemplate,
  recentTemplate,
  registerMenuHandlers,
  toNodes,
  validMenuState
} = await import('./menu')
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
    expect(find(menu, 'view.editor')).toMatchObject({ type: 'radio', accelerator: 'CmdOrCtrl+1' })
    expect(find(menu, 'view.corkboard')).toMatchObject({
      type: 'radio',
      accelerator: 'CmdOrCtrl+2'
    })
    expect(find(menu, 'view.compile')).toMatchObject({ type: 'radio', accelerator: 'CmdOrCtrl+3' })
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
    expect(first.map((item) => item.id ?? item.type)).toEqual([
      'navigate.goto',
      'book.editSynopsis',
      'book.newScene',
      'separator',
      'book.rename',
      'book.moveUp',
      'book.moveDown',
      'separator',
      'book.newChapter'
    ])
    expect(first[0].label).toBe('Open Chapter')
    expect(find(first, 'book.moveUp').label).toBe('Move Chapter Earlier')
    ;(find(first, 'book.editSynopsis').click as () => void)()
    expect(send).toHaveBeenCalledWith({ id: 'book.editSynopsis', arg: 1 })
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

  it('offers New Scene on a chapter', () => {
    const send = vi.fn<(message: CommandMessage) => void>()
    const menu = contextTemplate(
      state({ enabled: ['book.newChapter'], choices: chapters }),
      'chapter',
      2,
      send
    )
    ;(find(menu, 'book.newScene').click as () => void)()
    expect(send).toHaveBeenCalledWith({ id: 'book.newScene', arg: 2 })
  })

  it('acts on the clicked scene of its chapter', () => {
    const send = vi.fn<(message: CommandMessage) => void>()
    const on = state({ enabled: ['book.newChapter'], choices: chapters })
    const menu = contextTemplate(on, 'scene', '2:k3f9a2b1', send)
    expect(menu.map((item) => item.id ?? item.type)).toEqual([
      'navigate.goto',
      'separator',
      'scene.rename',
      'scene.moveUp',
      'scene.moveDown',
      'separator',
      'book.newScene',
      'separator',
      'scene.delete'
    ])
    expect(menu[0].label).toBe('Open Scene')
    ;(find(menu, 'scene.delete').click as () => void)()
    expect(send).toHaveBeenCalledWith({ id: 'scene.delete', arg: '2:k3f9a2b1' })
    // New Scene goes into the scene's chapter, after the scene.
    ;(find(menu, 'book.newScene').click as () => void)()
    expect(send).toHaveBeenCalledWith({ id: 'book.newScene', arg: '2:k3f9a2b1' })
  })

  it('acts on the clicked reference', () => {
    const send = vi.fn<(message: CommandMessage) => void>()
    const menu = contextTemplate(state({ enabled: ['book.newChapter'] }), 'reference', 'r1', send)
    expect(menu.map((item) => item.id ?? item.type)).toEqual([
      'reference.rename',
      'separator',
      'reference.delete'
    ])
    ;(find(menu, 'reference.rename').click as () => void)()
    expect(send).toHaveBeenCalledWith({ id: 'reference.rename', arg: 'r1' })
  })
})

describe('recentTemplate', () => {
  const folder = '/books/کتاب'
  const enabled: MenuState['enabled'] = ['file.openRecent', 'file.removeRecent', 'file.deleteBook']

  it('offers open, show, copy, remove and a delete marked as dangerous, in that order', () => {
    const send = vi.fn<(message: CommandMessage) => void>()
    const menu = recentTemplate(state({ enabled }), folder, { found: true, book: true }, send)
    expect(menu.map((item) => item.label ?? item.type)).toEqual([
      'Open',
      'Show in Folder',
      'Copy Path',
      'separator',
      'Remove from Recent Books',
      'separator',
      'Delete Book…'
    ])
    const nodes = toNodes(menu, 'linux')
    expect(nodes.filter((node) => node.danger).map((node) => node.label)).toEqual(['Delete Book…'])
    expect(nodes.every((node) => node.type === 'separator' || node.enabled)).toBe(true)
    for (const id of ['file.openRecent', 'file.removeRecent', 'file.deleteBook']) {
      ;(find(menu, id).click as () => void)()
      expect(send).toHaveBeenLastCalledWith({ id, arg: folder })
    }
    ;(byLabel(menu, 'Show in Folder').click as () => void)()
    expect(electron.showItemInFolder).toHaveBeenCalledWith(folder)
    ;(byLabel(menu, 'Copy Path').click as () => void)()
    expect(electron.clipboardText).toBe(folder)
  })

  it('only removes a book whose folder or book.json is gone', () => {
    const gone = recentTemplate(state({ enabled }), folder, { found: false, book: false }, vi.fn())
    expect(gone.filter((item) => item.enabled === false).map((item) => item.label)).toEqual([
      'Open',
      'Show in Folder',
      'Delete Book…'
    ])
    // Not offered while a book is open: the renderer does not enable them.
    const busy = recentTemplate(state(), folder, { found: true, book: true }, vi.fn())
    expect(find(busy, 'file.deleteBook').enabled).toBe(false)
    expect(find(busy, 'file.removeRecent').enabled).toBe(false)
  })

  it('is in Urdu with an Urdu interface', () => {
    const menu = recentTemplate(
      state({ uiLang: 'ur' }),
      folder,
      { found: true, book: true },
      vi.fn()
    )
    expect(menu[0].label).toBe('کھولیں')
    expect(find(menu, 'file.deleteBook').label).toBe('کتاب حذف کریں…')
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

  it('serves context menus only for the text and for chapters of the book, to the page', async () => {
    await electron.invoke('menu:state', { choices: chapters, enabled: ['format.bold'] })
    const text = await electron.invoke<MenuNode[]>('menu:popup', 'editor', undefined, 5, 6)
    expect(text).toEqual(
      toNodes(
        contextTemplate(state({ enabled: ['format.bold'] }), 'editor', undefined, vi.fn()),
        'linux'
      )
    )
    const chapter = await electron.invoke<MenuNode[]>('menu:popup', 'chapter', 4, 0, 0)
    expect(chapter[0].label).toBe('Open Chapter')
    const scene = await electron.invoke<MenuNode[]>('menu:popup', 'scene', '4:abc', 0, 0)
    expect(scene[0].label).toBe('Open Scene')
    const reference = await electron.invoke<MenuNode[]>('menu:popup', 'reference', 'r1', 0, 0)
    expect(reference[0].label).toBe('Rename Reference')
    for (const [kind, id] of [
      ['chapter', 9],
      ['chapter', '4'],
      ['scene', '9:abc'],
      ['scene', '4:ABC'],
      ['scene', '04:abc'],
      ['scene', '4:abc:x'],
      ['scene', '4'],
      ['scene', 4],
      ['reference', '../x'],
      ['reference', 4],
      ['window', 1],
      [null, undefined]
    ]) {
      await expect(electron.invoke('menu:popup', kind, id)).rejects.toThrow('Unknown context menu')
    }
    // Windows and Linux draw them in the page, never natively.
    expect(electron.popups).toHaveLength(0)
  })

  it('disables Move Scene Earlier at the first scene, Later at the last, and both when unsure', async () => {
    await electron.invoke('menu:state', { choices: chapters, enabled: ['book.newChapter'] })
    const moves = async (...at: unknown[]): Promise<boolean[]> =>
      (await electron.invoke<MenuNode[]>('menu:popup', 'scene', '4:abc', 0, 0, ...at))
        .filter((node) => node.label.startsWith('Move Scene'))
        .map((node) => node.enabled)
    expect(await moves('first')).toEqual([false, true])
    expect(await moves('last')).toEqual([true, false])
    expect(await moves('only')).toEqual([false, false])
    expect(await moves('middle')).toEqual([true, true])
    // Unknown or missing: off, so no item offers a move that may not be possible.
    for (const odd of [[], ['top'], [{ toString: () => 'first' }], [1]]) {
      expect(await moves(...odd)).toEqual([false, false])
    }
  })

  it('serves a recent book menu only for a folder of the recent list', async () => {
    const { tempDir } = await import('../../tests/support/tempDir')
    const { updateSettings } = await import('./settings')
    const { createTestBook } = await import('../../tests/support/factories')
    electron.userData = await tempDir()
    const book = await tempDir()
    await createTestBook(book)
    await updateSettings((old) => ({ ...old, recent: [book, '/gone/book'] }))
    await electron.invoke('menu:state', { enabled: ['file.openRecent', 'file.deleteBook'] })
    const nodes = await electron.invoke<MenuNode[]>('menu:popup', 'recent', book, 10, 20)
    expect(nodes.map((node) => node.enabled)).toEqual([true, true, true, false, false, false, true])
    const gone = await electron.invoke<MenuNode[]>('menu:popup', 'recent', '/gone/book', 0, 0)
    expect(gone.at(-1)).toMatchObject({ label: 'Delete Book…', enabled: false, danger: true })
    for (const id of ['/other', `${book}/..`, 4, undefined]) {
      await expect(electron.invoke('menu:popup', 'recent', id, 0, 0)).rejects.toThrow(
        'Unknown context menu'
      )
    }
    expect(electron.popups).toHaveLength(0)
  })

  it('serves a group of the menu bar for a title bar button, and nothing else', async () => {
    await electron.invoke('menu:state', { enabled: ['file.open'] })
    const file = await electron.invoke<MenuNode[]>('menu:popup', 'bar', 'file', 10.4, 36)
    expect(file.find((node) => node.label === 'Open Book…')).toEqual({
      label: 'Open Book…',
      enabled: true,
      keys: 'Mod+O'
    })
    const help = await electron.invoke<MenuNode[]>('menu:popup', 'bar', 'help', 0, 0)
    expect(help.map((node) => node.label)).toEqual(['Keyboard Shortcuts', 'About RoseWarq'])
    const every = await electron.invoke<MenuNode[]>('menu:popup', 'bar', 'all', 0, 36)
    expect(every.map((node) => node.label)).toEqual(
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
    expect(electron.popups).toHaveLength(0)
  })

  it('runs the picked item of the menu shown last, once, and refuses anything else', async () => {
    const event = (await import('../../tests/support/electron')).appEvent()
    await electron.invokeFrom(event, 'menu:state', { enabled: ['file.open', 'tools.palette'] })
    // File › Open Book…, then nothing more from that menu.
    await electron.invokeFrom(event, 'menu:popup', 'bar', 'file', 0, 0)
    await electron.invokeFrom(event, 'menu:click', [1])
    expect(event.sender.send).toHaveBeenCalledWith('command', { id: 'file.open' })
    await expect(electron.invokeFrom(event, 'menu:click', [1])).rejects.toThrow('Unknown menu item')

    // Disabled items, separators, submenus and paths that are not there.
    for (const path of [
      [0],
      [3],
      [8],
      [8, 9],
      [-1],
      [1.5],
      ['1'],
      [],
      [1, 0, 0, 0, 0],
      null,
      'x'
    ]) {
      await electron.invokeFrom(event, 'menu:popup', 'bar', 'file', 0, 0)
      await expect(electron.invokeFrom(event, 'menu:click', path), String(path)).rejects.toThrow(
        'Unknown menu item'
      )
    }
    expect(event.sender.send).toHaveBeenCalledTimes(1)

    // A choice in a submenu sends its value; roles run in the page or the window.
    await electron.invokeFrom(event, 'menu:state', {
      enabled: ['view.theme'],
      choices: { 'view.theme': { items: [{ value: 'dark', label: 'Midnight' }] } }
    })
    const all = await electron.invokeFrom<MenuNode[]>(event, 'menu:popup', 'bar', 'all', 0, 0)
    const view = all.findIndex((node) => node.label === '&View')
    const theme = all[view].submenu!.findIndex((node) => node.label === 'Theme')
    await electron.invokeFrom(event, 'menu:click', [view, theme, 0])
    expect(event.sender.send).toHaveBeenLastCalledWith('command', { id: 'view.theme', arg: 'dark' })
    const full = all[view].submenu!.findIndex((node) => node.label === 'Full Screen')
    expect(all[view].submenu![full].keys).toBe('F11')
    await electron.invokeFrom(event, 'menu:popup', 'bar', 'all', 0, 0)
    await electron.invokeFrom(event, 'menu:click', [view, full])
    expect(electron.fullScreen).toBe(true)
    const text = await electron.invokeFrom<MenuNode[]>(
      event,
      'menu:popup',
      'editor',
      undefined,
      0,
      0
    )
    const copy = text.findIndex((node) => node.label === 'Copy')
    expect(text[copy].keys).toBe('Mod+C')
    await electron.invokeFrom(event, 'menu:click', [copy])
    expect(event.sender.copy).toHaveBeenCalledTimes(1)
  })
})

describe('toNodes', () => {
  it('keeps labels, access keys, checks, disabled items, keys and submenus', () => {
    const nodes = toNodes(
      menuTemplate(
        state({ enabled: ['format.bold', 'format.ltr'], checked: ['format.bold'] }),
        false,
        vi.fn()
      ),
      'linux'
    )
    const format = nodes.find((node) => node.label === 'F&ormat')!.submenu!
    expect(format.find((node) => node.label === 'Bold')).toEqual({
      label: 'Bold',
      enabled: true,
      type: 'checkbox',
      checked: true,
      keys: 'Mod+B'
    })
    expect(format.find((node) => node.label === 'Italic')).toMatchObject({
      enabled: false,
      checked: false
    })
    expect(format.find((node) => node.type === 'separator')).toEqual({
      label: '',
      type: 'separator',
      enabled: false
    })
    const direction = format.find((node) => node.label === 'Paragraph Direction')!
    expect(direction.submenu![0]).toMatchObject({ type: 'radio', enabled: true })
    const file = (platform: NodeJS.Platform): MenuNode[] =>
      toNodes(menuTemplate(state(), false, vi.fn()), platform)[0].submenu!
    expect(file('linux').at(-1)).toMatchObject({ label: 'Quit RoseWarq', keys: 'Mod+Q' })
    expect(file('win32').at(-1)).not.toHaveProperty('keys')
  })
})
