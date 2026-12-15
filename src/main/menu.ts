// The application menu and the context menus, built from the command registry and the state the
// renderer reports. A click only sends a command id back; the renderer runs it.
import {
  app,
  BrowserWindow,
  clipboard,
  Menu,
  type MenuItemConstructorOptions,
  shell,
  type WebContents
} from 'electron'
import { existsSync } from 'fs'
import {
  accelerator,
  type CommandId,
  type CommandMessage,
  defs,
  groups,
  isCommandId,
  label
} from '../shared/commands'
import { isReferenceId } from '../shared/references'
import { isSceneId, placeKey, placeOf } from '../shared/scenes'
import { themes, type UiLang, uiLangs } from '../shared/settings'
import type { MenuChoice, MenuNode, MenuState } from '../shared/types'
import { readBook } from './bookFiles'
import * as ipc from './ipc'
import { getSettings } from './settings'
import { overlayColors } from './window'

type Item = MenuItemConstructorOptions
type Send = (message: CommandMessage) => void

const checkboxes = new Set<CommandId>([
  'view.binder',
  'view.inspector',
  'view.notes',
  'view.outline',
  'view.statistics',
  'view.search',
  'view.snapshots',
  'view.references',
  'view.statusBar',
  'view.focus',
  'view.typewriter',
  'format.bold',
  'format.italic',
  'format.quote',
  'format.bullets',
  'format.numbers'
])
const radios = new Set<CommandId>([
  'view.editor',
  'view.corkboard',
  'view.compile',
  'format.paragraph',
  'format.heading1',
  'format.heading2',
  'format.heading3',
  'format.ltr',
  'format.rtl'
])

// Labels of submenus and of Electron's own items, which are English otherwise.
const words = {
  export: { en: 'Export', ur: 'برآمد' },
  direction: { en: 'Paragraph Direction', ur: 'پیراگراف کی سمت' },
  typography: { en: 'Typography', ur: 'ٹائپوگرافی' },
  urduFont: { en: 'Urdu: Noto Nastaliq Urdu', ur: 'اردو: Noto Nastaliq Urdu' },
  openChapter: { en: 'Open Chapter', ur: 'باب کھولیں' },
  openScene: { en: 'Open Scene', ur: 'منظر کھولیں' },
  open: { en: 'Open', ur: 'کھولیں' },
  showInFolder: { en: 'Show in Folder', ur: 'فولڈر میں دکھائیں' },
  copyPath: { en: 'Copy Path', ur: 'پاتھ نقل کریں' },
  undo: { en: 'Undo', ur: 'واپس کریں' },
  redo: { en: 'Redo', ur: 'دوبارہ کریں' },
  cut: { en: 'Cut', ur: 'کاٹیں' },
  copy: { en: 'Copy', ur: 'نقل کریں' },
  paste: { en: 'Paste', ur: 'چسپاں کریں' },
  selectAll: { en: 'Select All', ur: 'سب منتخب کریں' },
  quit: { en: 'Quit RoseWarq', ur: 'RoseWarq بند کریں' },
  about: { en: 'About RoseWarq', ur: 'RoseWarq کے بارے میں' },
  togglefullscreen: { en: 'Full Screen', ur: 'پوری اسکرین' },
  minimize: { en: 'Minimize', ur: 'ونڈو چھوٹی کریں' },
  zoom: { en: 'Zoom', ur: 'ونڈو بڑی کریں' },
  front: { en: 'Bring All to Front', ur: 'سب سامنے لائیں' },
  empty: { en: 'None', ur: 'کوئی نہیں' }
} as const

const separator: Item = { type: 'separator' }

// Every value of `raw` that is valid, so a bad message can only make the menu emptier.
export function validMenuState(raw: unknown): MenuState {
  const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const ids = (list: unknown): CommandId[] =>
    Array.isArray(list) ? list.filter(isCommandId).slice(0, 200) : []
  const choices: MenuState['choices'] = {}
  const rawChoices = (value.choices ?? {}) as Record<string, unknown>
  for (const id of ['file.openRecent', 'view.theme', 'format.font', 'navigate.goto'] as const) {
    const choice = (rawChoices[id] ?? {}) as Partial<Record<keyof MenuChoice, unknown>>
    const ok = (v: unknown): v is string | number =>
      (typeof v === 'string' && v.length <= 4096) || Number.isSafeInteger(v)
    const items = (Array.isArray(choice.items) ? choice.items : [])
      .filter(
        (item): item is MenuChoice['items'][number] =>
          typeof item === 'object' &&
          item !== null &&
          ok(item.value) &&
          typeof item.label === 'string'
      )
      .slice(0, 2000)
      .map(({ value, label }) => ({ value, label: label.slice(0, 200) }))
    choices[id] = { items, ...(ok(choice.current) ? { current: choice.current } : {}) }
  }
  return {
    uiLang: uiLangs.find((lang) => lang === value.uiLang) ?? 'en',
    enabled: ids(value.enabled),
    checked: ids(value.checked),
    canUndo: value.canUndo === true,
    canRedo: value.canRedo === true,
    choices
  }
}

interface Builder {
  item: (id: CommandId, extra?: Item) => Item
  choice: (id: keyof MenuState['choices'], radio?: boolean) => Item
  role: (name: RoleName, extra?: Item) => Item
  word: (key: keyof typeof words) => string
  editRoles: () => Item[]
  direction: Item
}

type RoleName = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll' | 'quit' | 'about'

// One builder for the menu bar and the context menus.
function builder(state: MenuState, send: Send): Builder {
  const lang: UiLang = state.uiLang
  const enabled = new Set(state.enabled)
  const checked = new Set(state.checked)
  const word = (key: keyof typeof words): string => words[key][lang]

  const item = (id: CommandId, extra: Item = {}): Item => {
    const { keys } = defs[id]
    return {
      id,
      label: label(id, lang),
      enabled: enabled.has(id),
      // Windows and Linux only show the key: the renderer handles it by physical key, so it also
      // works with an Urdu layout. macOS ignores this and gives the key to the menu first.
      ...(keys ? { accelerator: accelerator(keys), registerAccelerator: false } : {}),
      ...(checkboxes.has(id) || radios.has(id)
        ? { type: checkboxes.has(id) ? 'checkbox' : 'radio', checked: checked.has(id) }
        : {}),
      click: () => send({ id }),
      ...extra
    }
  }

  // A submenu of values, such as the themes or the chapters; the current one is checked.
  const choice = (id: keyof MenuState['choices'], radio = true): Item => {
    const { items, current } = state.choices[id] ?? { items: [] }
    return {
      id,
      label: label(id, lang),
      enabled: enabled.has(id) && items.length > 0,
      submenu: items.length
        ? items.map(({ value, label }) => ({
            label,
            ...(radio ? { type: 'radio' as const, checked: value === current } : {}),
            click: () => send({ id, arg: value })
          }))
        : [{ label: word('empty'), enabled: false }]
    }
  }

  const role = (name: RoleName, extra: Item = {}): Item => ({
    role: name,
    label: word(name),
    ...extra
  })

  const editRoles = (): Item[] => [
    // Undo and redo stay native (the editor's history handles them) but follow its state.
    role('undo', { enabled: state.canUndo }),
    role('redo', { enabled: state.canRedo }),
    separator,
    role('cut'),
    role('copy'),
    role('paste'),
    role('selectAll')
  ]

  const direction: Item = {
    label: word('direction'),
    submenu: [item('format.ltr'), item('format.rtl')]
  }

  return { item, choice, role, word, editRoles, direction }
}

export function menuTemplate(state: MenuState, mac: boolean, send: Send): Item[] {
  const { item, choice, role, word, editRoles, direction } = builder(state, send)
  const lang = state.uiLang
  const group = (name: keyof typeof groups, submenu: Item[]): Item => ({
    label: mac ? groups[name][lang].replaceAll('&', '') : groups[name][lang],
    submenu
  })
  return [
    ...(mac
      ? [
          {
            role: 'appMenu' as const,
            submenu: [
              role('about'),
              separator,
              item('tools.settings'),
              separator,
              { role: 'services' as const },
              separator,
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              separator,
              role('quit')
            ]
          }
        ]
      : []),
    group('file', [
      item('file.newBook'),
      item('file.open'),
      choice('file.openRecent', false),
      separator,
      item('file.save'),
      item('file.close'),
      separator,
      item('file.import'),
      {
        label: word('export'),
        submenu: [item('file.exportPdf'), item('file.exportDocx'), item('file.exportEpub')]
      },
      ...(mac ? [] : [separator, role('quit')])
    ]),
    group('edit', [...editRoles(), separator, item('edit.find'), item('edit.findInBook')]),
    group('view', [
      item('view.editor'),
      item('view.corkboard'),
      item('view.compile'),
      item('view.preview'),
      separator,
      item('view.binder'),
      item('view.inspector'),
      item('view.statusBar'),
      separator,
      item('view.notes'),
      item('view.outline'),
      item('view.statistics'),
      item('view.search'),
      item('view.snapshots'),
      item('view.references'),
      separator,
      item('view.focus'),
      item('view.typewriter'),
      { role: 'togglefullscreen', label: word('togglefullscreen') },
      separator,
      item('view.zoomIn'),
      item('view.zoomOut'),
      item('view.zoomReset'),
      separator,
      choice('view.theme')
    ]),
    group('insert', [item('insert.sceneBreak')]),
    group('format', [
      item('format.paragraph'),
      item('format.heading1'),
      item('format.heading2'),
      item('format.heading3'),
      separator,
      item('format.bold'),
      item('format.italic'),
      separator,
      item('format.quote'),
      item('format.bullets'),
      item('format.numbers'),
      separator,
      direction,
      {
        label: word('typography'),
        submenu: [
          choice('format.font'),
          { label: word('urduFont'), type: 'checkbox', checked: true, enabled: false },
          separator,
          item('format.textSettings')
        ]
      }
    ]),
    group('book', [
      item('book.newChapter'),
      item('book.newScene'),
      item('book.rename'),
      item('book.editSynopsis'),
      item('book.moveUp'),
      item('book.moveDown'),
      separator,
      item('book.languageTypography'),
      item('book.rebuildIndex')
    ]),
    group('navigate', [
      item('navigate.quickOpen'),
      separator,
      item('navigate.previous'),
      item('navigate.next'),
      item('navigate.first'),
      item('navigate.last'),
      separator,
      choice('navigate.goto'),
      separator,
      item('navigate.manuscript')
    ]),
    group('tools', [
      item('tools.palette'),
      item('tools.shortcuts'),
      ...(mac ? [] : [item('tools.settings')])
    ]),
    group('window', [
      { role: 'minimize', label: word('minimize') },
      ...(mac
        ? [
            { role: 'zoom' as const, label: word('zoom') },
            separator,
            { role: 'front' as const, label: word('front') }
          ]
        : [])
    ]),
    group('help', [
      // The same command as in Tools; only the first item may carry the id.
      { ...item('tools.shortcuts'), id: undefined },
      ...(mac ? [] : [role('about')])
    ])
  ]
}

// The menu for a right click in the text, on chapter `id` in the navigator or the corkboard, on
// scene `id` ("chapter:scene") or on reference `id` in the navigator. `position`: where the scene is in
// its chapter, which only the page knows.
export function contextTemplate(
  state: MenuState,
  kind: 'editor' | 'chapter' | 'scene' | 'reference',
  id: number | string | undefined,
  send: Send,
  position?: unknown
): Item[] {
  const { item, word, editRoles, direction } = builder(state, send)
  if (kind === 'editor') {
    return [
      ...editRoles(),
      separator,
      item('format.bold'),
      item('format.italic'),
      separator,
      item('format.quote'),
      item('format.bullets'),
      item('format.numbers'),
      separator,
      direction
    ]
  }
  // Each item names the chapter, scene or reference that was clicked, never whichever one is open
  // by then.
  const chapters = (state.choices['navigate.goto']?.items ?? []).map((c) => c.value)
  const index = chapters.indexOf(id!)
  const on = (command: CommandId, also = true): Item =>
    item(command, {
      enabled: state.enabled.includes('book.newChapter') && also,
      click: () => send({ id: command, arg: id })
    })
  // An unknown `position` turns both Move items off: neither move is known to be possible.
  if (kind === 'scene') {
    return [
      { ...on('navigate.goto'), label: word('openScene') },
      separator,
      on('scene.rename'),
      on('scene.moveUp', position === 'middle' || position === 'last'),
      on('scene.moveDown', position === 'middle' || position === 'first'),
      separator,
      on('book.newScene'),
      separator,
      on('scene.delete')
    ]
  }
  if (kind === 'reference') return [on('reference.rename'), separator, on('reference.delete')]
  return [
    { ...on('navigate.goto'), label: word('openChapter') },
    on('book.editSynopsis'),
    on('book.newScene'),
    separator,
    on('book.rename'),
    on('book.moveUp', index > 0),
    on('book.moveDown', index < chapters.length - 1),
    separator,
    item('book.newChapter')
  ]
}

// The menu of a book in the welcome screen's recent list. `found`: its folder is there; `book`: its
// book.json can be read. Showing and copying run here; the rest go to the renderer with the folder.
export function recentTemplate(
  state: MenuState,
  folder: string,
  { found, book }: { found: boolean; book: boolean },
  send: Send
): Item[] {
  const { item, word } = builder(state, send)
  const on = (command: CommandId, also = true): Item =>
    item(command, {
      enabled: state.enabled.includes(command) && also,
      click: () => send({ id: command, arg: folder })
    })
  return [
    { ...on('file.openRecent', book), label: word('open') },
    { label: word('showInFolder'), enabled: found, click: () => shell.showItemInFolder(folder) },
    { label: word('copyPath'), click: () => clipboard.writeText(folder) },
    separator,
    on('file.removeRecent'),
    separator,
    on('file.deleteBook', book)
  ]
}

// The keys Electron gives these roles itself, shown beside them in the page's menus.
const roleKeys: Partial<Record<string, string>> = {
  undo: 'Mod+Z',
  redo: 'Mod+Shift+Z',
  cut: 'Mod+X',
  copy: 'Mod+C',
  paste: 'Mod+V',
  selectAll: 'Mod+A',
  togglefullscreen: 'F11'
}

// A menu as plain data, for the page to draw (Windows and Linux).
export function toNodes(items: Item[], platform: NodeJS.Platform): MenuNode[] {
  return items.map((item) => {
    if (item.type === 'separator') return { label: '', type: 'separator', enabled: false }
    // Windows quits with Alt+F4, which the system handles; Electron gives Quit no key there.
    const roleKey =
      item.role === 'quit' ? (platform === 'win32' ? undefined : 'Mod+Q') : roleKeys[item.role!]
    const keys = item.accelerator?.toString().replace('CmdOrCtrl', 'Mod') ?? roleKey
    return {
      label: item.label ?? '',
      enabled: item.enabled !== false,
      ...(item.type === 'checkbox' || item.type === 'radio'
        ? { type: item.type, checked: item.checked === true }
        : {}),
      ...(keys ? { keys } : {}),
      ...(isCommandId(item.id) && defs[item.id].danger ? { danger: true as const } : {}),
      ...(Array.isArray(item.submenu) ? { submenu: toNodes(item.submenu, platform) } : {})
    }
  })
}

// What a role item does when the page's menu picks it; the native menu does the same itself.
const roleActions: Partial<
  Record<string, (contents: WebContents, window: BrowserWindow | null) => void>
> = {
  undo: (contents) => contents.undo(),
  redo: (contents) => contents.redo(),
  cut: (contents) => contents.cut(),
  copy: (contents) => contents.copy(),
  paste: (contents) => contents.paste(),
  selectAll: (contents) => contents.selectAll(),
  quit: () => app.quit(),
  about: () => app.showAboutPanel(),
  togglefullscreen: (_, window) => window?.setFullScreen(!window.isFullScreen()),
  minimize: (_, window) => window?.minimize()
}

// `platform` is a parameter so tests can check the Windows and Linux bar on any OS.
export function registerMenuHandlers(platform: NodeJS.Platform = process.platform): void {
  const mac = platform === 'darwin'
  let state = validMenuState(null)
  let built = ''
  let overlay = ''
  // The menu the page shows now (not on macOS): a click names an item of this one only.
  let open: Item[] = []
  ipc.handle('menu:state', (event, raw: unknown) => {
    state = validMenuState(raw)
    const window = BrowserWindow.fromWebContents(event.sender)
    if (window && !mac) {
      // The window buttons keep the color of the bar under them.
      const theme = themes.find((name) => name === state.choices['view.theme']?.current)
      const colors = JSON.stringify(
        overlayColors(theme ?? 'light', state.checked.includes('view.focus'))
      )
      if (theme && colors !== overlay) {
        overlay = colors
        window.setTitleBarOverlay(JSON.parse(colors))
      }
    }
    const json = JSON.stringify(state)
    if (json === built) return
    built = json
    const send = commandSender(event.sender)
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(state, mac, send)))
    // The page's title bar shows the menus (as popups of this menu), so the window has no bar.
    // After each rebuild, which puts the bar back; hidden later, it would resize the page.
    if (!mac) window?.setMenuBarVisibility(false)
  })
  ipc.handle(
    'menu:popup',
    async (event, kind: unknown, id: unknown, x: unknown, y: unknown, position?: unknown) => {
      const window = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const send = commandSender(event.sender)
      if (kind === 'bar') {
        // A title bar button: its group of the menu bar ('all' for every group), below the button.
        const template = menuTemplate(state, mac, send)
        const index = Object.keys(groups).indexOf(id as string)
        const submenu =
          id === 'all' ? template : index >= 0 && template[index + (mac ? 1 : 0)].submenu
        const at = (value: unknown): number =>
          typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : NaN
        if (!Array.isArray(submenu) || Number.isNaN(at(x)) || Number.isNaN(at(y))) {
          throw new Error('Unknown menu')
        }
        if (!mac) {
          open = submenu
          return toNodes(submenu, platform)
        }
        Menu.buildFromTemplate(submenu).popup({ window, x: at(x), y: at(y) })
        return
      }
      if (kind === 'recent') {
        if (typeof id !== 'string' || !(await getSettings()).recent.includes(id)) {
          throw new Error('Unknown context menu')
        }
        const book = await readBook(id).then(
          () => true,
          () => false
        )
        const template = recentTemplate(state, id, { found: existsSync(id), book }, send)
        if (!mac) {
          open = template
          return toNodes(template, platform)
        }
        // Under the button that opened it.
        const at = (value: unknown): number | undefined =>
          typeof value === 'number' && Number.isFinite(value)
            ? Math.max(0, Math.round(value))
            : undefined
        Menu.buildFromTemplate(template).popup({ window, x: at(x), y: at(y) })
        return
      }
      const chapters = state.choices['navigate.goto']?.items.map((c) => c.value) ?? []
      const place = typeof id === 'string' ? placeOf(id) : undefined
      const known =
        kind === 'editor' ||
        (kind === 'chapter' && chapters.includes(id as number)) ||
        (kind === 'scene' &&
          place !== undefined &&
          isSceneId(place.scene) &&
          placeKey(place) === id &&
          chapters.includes(place.id)) ||
        (kind === 'reference' && isReferenceId(id))
      if (!known) throw new Error('Unknown context menu')
      const template = contextTemplate(state, kind, id as number | string, send, position)
      if (!mac) {
        open = template
        return toNodes(template, platform)
      }
      Menu.buildFromTemplate(template).popup({ window })
      return
    }
  )
  // A pick in the page's menu: `path` is the item's index in the menu, then in each submenu.
  ipc.handle('menu:click', (event, path: unknown) => {
    const items = open
    open = []
    let item: Item | undefined
    let list: Item[] | undefined = items
    if (!Array.isArray(path) || path.length === 0 || path.length > 4) {
      throw new Error('Unknown menu item')
    }
    for (const index of path) {
      item = Number.isSafeInteger(index) && index >= 0 ? list?.[index as number] : undefined
      list = Array.isArray(item?.submenu) ? item.submenu : undefined
    }
    if (!item || item.type === 'separator' || item.submenu || item.enabled === false) {
      throw new Error('Unknown menu item')
    }
    if (item.role)
      roleActions[item.role]?.(event.sender, BrowserWindow.fromWebContents(event.sender))
    // The builder's clicks take no arguments.
    else (item.click as (() => void) | undefined)?.()
  })
}

const commandSender =
  (contents: WebContents): Send =>
  (message) => {
    if (!contents.isDestroyed()) contents.send('command', message)
  }
