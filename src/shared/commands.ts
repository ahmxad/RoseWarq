// Every action the menu bar, the palette, the context menus and the shortcuts can run. One list, so
// they cannot disagree. Main builds the menu from it; the renderer runs the actions.
import type { UiLang } from './settings'

export const groups = {
  file: { en: '&File', ur: 'فائل' },
  edit: { en: '&Edit', ur: 'ترمیم' },
  view: { en: '&View', ur: 'دیکھیں' },
  insert: { en: '&Insert', ur: 'داخل کریں' },
  format: { en: 'F&ormat', ur: 'فارمیٹ' },
  book: { en: '&Book', ur: 'کتاب' },
  navigate: { en: '&Navigate', ur: 'نیویگیشن' },
  tools: { en: '&Tools', ur: 'اوزار' },
  window: { en: '&Window', ur: 'ونڈو' },
  help: { en: '&Help', ur: 'مدد' }
} as const
export type Group = keyof typeof groups

export interface CommandDef {
  group: Group
  en: string
  ur: string
  // 'Mod' is Cmd on macOS and Ctrl elsewhere; the last part is the key ("Shift+F8", "Mod+,").
  keys?: string
  // TipTap handles the key itself; the renderer must not run it a second time.
  editorKey?: true
  // Runs with a value (a folder, theme, font or chapter id), so it is a submenu, not one entry.
  arg?: true
  // Destroys something: drawn in the danger color.
  danger?: true
}

export const commands = {
  'file.newBook': { group: 'file', en: 'New Book', ur: 'نئی کتاب' },
  'file.open': { group: 'file', en: 'Open Book…', ur: 'کتاب کھولیں…', keys: 'Mod+O' },
  'file.openRecent': { group: 'file', en: 'Open Recent', ur: 'حالیہ کتابیں', arg: true },
  'file.removeRecent': {
    group: 'file',
    en: 'Remove from Recent Books',
    ur: 'حالیہ کتابوں سے ہٹائیں',
    arg: true
  },
  'file.deleteBook': {
    group: 'file',
    en: 'Delete Book…',
    ur: 'کتاب حذف کریں…',
    arg: true,
    danger: true
  },
  'file.close': { group: 'file', en: 'Close Book', ur: 'کتاب بند کریں' },
  'file.save': { group: 'file', en: 'Save', ur: 'محفوظ کریں', keys: 'Mod+S' },
  'file.import': {
    group: 'file',
    en: 'Import Markdown or Text…',
    ur: 'مارک ڈاؤن یا متن درآمد کریں…'
  },
  'file.exportPdf': { group: 'file', en: 'Export PDF…', ur: 'PDF برآمد کریں…' },
  'file.exportDocx': { group: 'file', en: 'Export Word (DOCX)…', ur: 'ورڈ (DOCX) برآمد کریں…' },
  'file.exportEpub': { group: 'file', en: 'Export EPUB…', ur: 'EPUB برآمد کریں…' },
  'edit.find': {
    group: 'edit',
    en: 'Find and Replace in Chapter',
    ur: 'باب میں تلاش اور تبدیلی',
    keys: 'Mod+F'
  },
  // VS Code's key for search across files.
  'edit.findInBook': {
    group: 'edit',
    en: 'Find and Replace in Book',
    ur: 'کتاب میں تلاش اور تبدیلی',
    keys: 'Mod+Shift+H'
  },
  // Scrivener's keys for its text and corkboard views.
  'view.editor': { group: 'view', en: 'Editor', ur: 'مسودہ', keys: 'Mod+1' },
  'view.corkboard': { group: 'view', en: 'Corkboard', ur: 'کارک بورڈ', keys: 'Mod+2' },
  'view.compile': { group: 'view', en: 'Compile Studio', ur: 'ترتیبِ کتاب', keys: 'Mod+3' },
  // The Compile Studio on its Preview tab.
  'view.preview': { group: 'view', en: 'Final Preview', ur: 'حتمی جائزہ' },
  'view.binder': { group: 'view', en: 'Book Navigator', ur: 'کتاب کا نقشہ', keys: 'Shift+F8' },
  'view.inspector': {
    group: 'view',
    en: 'Inspector',
    ur: 'معلوماتی پینل',
    keys: 'Mod+Alt+I'
  },
  'view.notes': { group: 'view', en: 'Notes', ur: 'نوٹس' },
  'view.outline': { group: 'view', en: 'Outline', ur: 'خاکہ' },
  'view.statistics': { group: 'view', en: 'Statistics and Goal', ur: 'اعداد و شمار اور ہدف' },
  'view.search': { group: 'view', en: 'Search', ur: 'تلاش' },
  'view.snapshots': { group: 'view', en: 'Snapshots', ur: 'محفوظ نسخے' },
  'view.references': { group: 'view', en: 'References', ur: 'حوالہ جات' },
  'view.typewriter': { group: 'view', en: 'Typewriter Mode', ur: 'ٹائپ رائٹر موڈ' },
  'view.statusBar': { group: 'view', en: 'Status Bar', ur: 'اسٹیٹس بار' },
  'view.focus': { group: 'view', en: 'Focus Mode', ur: 'یکسوئی موڈ', keys: 'Mod+Shift+F' },
  'view.zoomIn': { group: 'view', en: 'Zoom In', ur: 'بڑا کریں', keys: 'Mod+=' },
  'view.zoomOut': { group: 'view', en: 'Zoom Out', ur: 'چھوٹا کریں', keys: 'Mod+-' },
  'view.zoomReset': { group: 'view', en: 'Actual Size', ur: 'اصل سائز', keys: 'Mod+0' },
  'view.theme': { group: 'view', en: 'Theme', ur: 'تھیم', arg: true },
  'insert.sceneBreak': { group: 'insert', en: 'Scene Break', ur: 'منظر کا وقفہ' },
  'format.paragraph': {
    group: 'format',
    en: 'Paragraph',
    ur: 'پیراگراف',
    keys: 'Mod+Alt+0',
    editorKey: true
  },
  'format.heading1': {
    group: 'format',
    en: 'Heading 1',
    ur: 'سرخی ۱',
    keys: 'Mod+Alt+1',
    editorKey: true
  },
  'format.heading2': {
    group: 'format',
    en: 'Heading 2',
    ur: 'سرخی ۲',
    keys: 'Mod+Alt+2',
    editorKey: true
  },
  'format.heading3': {
    group: 'format',
    en: 'Heading 3',
    ur: 'سرخی ۳',
    keys: 'Mod+Alt+3',
    editorKey: true
  },
  'format.bold': { group: 'format', en: 'Bold', ur: 'جلی', keys: 'Mod+B', editorKey: true },
  'format.italic': { group: 'format', en: 'Italic', ur: 'ترچھا', keys: 'Mod+I', editorKey: true },
  'format.quote': {
    group: 'format',
    en: 'Blockquote',
    ur: 'اقتباس',
    keys: 'Mod+Shift+B',
    editorKey: true
  },
  'format.bullets': {
    group: 'format',
    en: 'Bulleted List',
    ur: 'نکاتی فہرست',
    keys: 'Mod+Shift+8',
    editorKey: true
  },
  'format.numbers': {
    group: 'format',
    en: 'Numbered List',
    ur: 'نمبر وار فہرست',
    keys: 'Mod+Shift+7',
    editorKey: true
  },
  'format.ltr': { group: 'format', en: 'Left to Right', ur: 'بائیں سے دائیں' },
  'format.rtl': { group: 'format', en: 'Right to Left', ur: 'دائیں سے بائیں' },
  'format.font': { group: 'format', en: 'English Font', ur: 'انگریزی فونٹ', arg: true },
  'format.textSettings': {
    group: 'format',
    en: 'Text Size and Line Height…',
    ur: 'متن کا سائز اور سطروں کا فاصلہ…'
  },
  'book.newChapter': { group: 'book', en: 'New Chapter', ur: 'نیا باب' },
  // In the open chapter, or the chapter (an id) or after the scene ("chapter:scene") clicked.
  'book.newScene': { group: 'book', en: 'New Scene', ur: 'نیا منظر' },
  // On the scene the caret is in, or the scene ("chapter:scene") clicked in the navigator.
  'scene.rename': { group: 'book', en: 'Rename Scene', ur: 'منظر کا نام بدلیں' },
  'scene.moveUp': { group: 'book', en: 'Move Scene Earlier', ur: 'منظر پہلے لے جائیں' },
  'scene.moveDown': { group: 'book', en: 'Move Scene Later', ur: 'منظر بعد میں لے جائیں' },
  'scene.delete': { group: 'book', en: 'Delete Scene…', ur: 'منظر حذف کریں…', danger: true },
  // On a character, location or note (its id) in the navigator.
  'reference.rename': { group: 'book', en: 'Rename Reference', ur: 'حوالے کا نام بدلیں' },
  'reference.delete': {
    group: 'book',
    en: 'Delete Reference…',
    ur: 'حوالہ حذف کریں…',
    danger: true
  },
  'book.rename': { group: 'book', en: 'Rename Chapter', ur: 'باب کا نام بدلیں', keys: 'F2' },
  'book.editSynopsis': { group: 'book', en: 'Edit Synopsis', ur: 'خلاصہ لکھیں' },
  // Alt+arrow keys belong to the focused binder row or card only: in the text they would surprise.
  // Earlier and later, not up and down: on the corkboard the chapters run in rows.
  'book.moveUp': { group: 'book', en: 'Move Chapter Earlier', ur: 'باب پہلے لے جائیں' },
  'book.moveDown': { group: 'book', en: 'Move Chapter Later', ur: 'باب بعد میں لے جائیں' },
  // The Settings dialog, at the open book's writing language and English font.
  'book.languageTypography': {
    group: 'book',
    en: 'Language and Typography…',
    ur: 'زبان اور فونٹ…'
  },
  'book.rebuildIndex': {
    group: 'book',
    en: 'Rebuild Search Index',
    ur: 'تلاش کا اشاریہ دوبارہ بنائیں'
  },
  'navigate.previous': {
    group: 'navigate',
    en: 'Previous Chapter',
    ur: 'پچھلا باب',
    keys: 'Mod+PageUp'
  },
  'navigate.next': { group: 'navigate', en: 'Next Chapter', ur: 'اگلا باب', keys: 'Mod+PageDown' },
  'navigate.first': { group: 'navigate', en: 'First Chapter', ur: 'پہلا باب' },
  'navigate.last': { group: 'navigate', en: 'Last Chapter', ur: 'آخری باب' },
  'navigate.quickOpen': {
    group: 'navigate',
    en: 'Quick Open Chapter…',
    ur: 'باب فوراً کھولیں…',
    keys: 'Mod+P'
  },
  'navigate.goto': { group: 'navigate', en: 'Go to Chapter', ur: 'باب پر جائیں', arg: true },
  'navigate.manuscript': { group: 'navigate', en: 'Return to Manuscript', ur: 'مسودے پر واپس' },
  'tools.palette': {
    group: 'tools',
    en: 'Command Palette…',
    ur: 'کمانڈ پیلیٹ…',
    keys: 'Mod+Shift+P'
  },
  'tools.shortcuts': {
    group: 'tools',
    en: 'Keyboard Shortcuts',
    ur: 'کی بورڈ شارٹ کٹس',
    keys: 'Mod+/'
  },
  'tools.settings': { group: 'tools', en: 'Settings…', ur: 'ترتیبات…', keys: 'Mod+,' }
} as const satisfies Record<string, CommandDef>

export type CommandId = keyof typeof commands

// The same list with every field optional, for code that reads any command.
export const defs: Record<CommandId, CommandDef> = commands

export const isCommandId = (value: unknown): value is CommandId =>
  typeof value === 'string' && Object.hasOwn(commands, value)

// What main sends when a menu item is clicked.
export interface CommandMessage {
  id: CommandId
  arg?: string | number
}

export const label = (id: CommandId, lang: UiLang): string => defs[id][lang]

const codes: Record<string, string> = {
  ',': 'Comma',
  '/': 'Slash',
  '=': 'Equal',
  '-': 'Minus',
  Up: 'ArrowUp',
  Down: 'ArrowDown'
}

// KeyboardEvent.code of the last part of `keys`: the physical key, so any keyboard layout works.
export function keyCode(key: string): string {
  if (/^[A-Z]$/.test(key)) return `Key${key}`
  if (/^\d$/.test(key)) return `Digit${key}`
  return codes[key] ?? key
}

const split = (keys: string): { mods: string[]; key: string } => {
  const parts = keys.split('+')
  return { mods: parts.slice(0, -1), key: parts[parts.length - 1] }
}

type Keys = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

export function matches(keys: string, event: Keys, mac: boolean): boolean {
  const { mods, key } = split(keys)
  const [mod, other] = mac ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey]
  return (
    event.code === keyCode(key) &&
    mod === mods.includes('Mod') &&
    !other &&
    event.shiftKey === mods.includes('Shift') &&
    event.altKey === mods.includes('Alt')
  )
}

// The command whose shortcut `event` is, unless TipTap handles that key itself.
export const commandForKey = (event: Keys, mac: boolean): CommandId | undefined =>
  (Object.keys(defs) as CommandId[]).find((id) => {
    const { keys, editorKey } = defs[id]
    return keys !== undefined && !editorKey && matches(keys, event, mac)
  })

// Electron's accelerator for the menu.
export const accelerator = (keys: string): string => keys.replace('Mod', 'CmdOrCtrl')

// How a shortcut is written next to a command: "⌘⇧P" on macOS, "Ctrl+Shift+P" elsewhere.
export function keyLabel(keys: string, mac: boolean): string {
  if (!mac) return keys.replace('Mod', 'Ctrl')
  const { mods, key } = split(keys)
  const symbols: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥' }
  return mods.map((m) => symbols[m]).join('') + key
}
