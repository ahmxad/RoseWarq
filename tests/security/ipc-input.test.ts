// The renderer is not trusted: each handler must refuse arguments of the wrong type or shape
// before it touches a file. A fresh main process per file, so "no book open" is tested first.
import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBookHandlers } from '../../src/main/book'
import { registerExportHandlers } from '../../src/main/export'
import { registerMenuHandlers } from '../../src/main/menu'
import { registerSearchHandlers } from '../../src/main/search'
import { registerSettingsHandlers } from '../../src/main/settings'
import { defaults, type Settings } from '../../src/shared/settings'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)
const { invoke } = electron

beforeAll(() => {
  registerBookHandlers()
  registerExportHandlers()
  registerSearchHandlers()
  registerSettingsHandlers()
  registerMenuHandlers()
})

const bookOps: [string, ...unknown[]][] = [
  ['book:readChapter', 1],
  ['book:writeChapter', 1, 'x', false],
  ['book:renameChapter', 1, 'x'],
  ['book:addChapter'],
  ['book:setChapters', [1]],
  ['book:setFont', 'x'],
  ['book:setLang', 'en'],
  ['book:readNote', 'book'],
  ['book:writeNote', 'book', 'x'],
  ['book:replaceChapters', []],
  ['book:listSnapshots', 1],
  ['book:readSnapshot', 1, 'x'],
  ['book:createSnapshot', 1, ''],
  ['book:restoreSnapshot', 1, 'x', 1],
  ['book:removeSnapshot', 1, 'x'],
  ['book:importChapters', ['x']],
  ['book:readPlan'],
  ['book:writePlan', 1, { synopsis: '', status: null }],
  ['book:readCompile'],
  ['book:writeCompile', {}, null],
  ['book:resetCompile'],
  ['book:readReferences'],
  ['book:writeReferences', {}, null],
  ['import:choose']
]

async function openBook(): Promise<string> {
  electron.userData ||= await tempDir()
  const parent = await tempDir()
  electron.chooseFolder(parent)
  await invoke('book:create', 'ur', 'کتاب', 'Lora Variable')
  const folder = join(parent, 'کتاب')
  await invoke('book:addChapter')
  await invoke('search:query', 'x')
  return folder
}

describe('Given no open book', () => {
  it('refuses every book operation and searches nothing', async () => {
    for (const [channel, ...args] of bookOps) {
      await expect(invoke(channel, ...args), channel).rejects.toThrow('No book is open')
    }
    expect(await invoke('search:query', 'x')).toEqual({ results: [], skipped: 0 })
    await expect(invoke('search:rebuild')).rejects.toThrow('No book is open')
  })
})

describe('Given an open book', () => {
  const badIds = ['1', -1, 0, 1.5, 2 ** 53, Number.NaN, null, {}, [1], '../book.json', 3]

  it('refuses chapter ids that book.json does not list', async () => {
    await openBook()
    for (const id of badIds) {
      await expect(invoke('book:readChapter', id), String(id)).rejects.toThrow('Unknown chapter')
      await expect(invoke('book:writeChapter', id, 'x', false), String(id)).rejects.toThrow()
    }
  })

  it('refuses text, titles, fonts and languages that are not valid, and leaves the files alone', async () => {
    const folder = await openBook()
    const before = await readFile(join(folder, 'chapters', '0001.md'), 'utf8')
    const book = await readFile(join(folder, 'book.json'), 'utf8')
    for (const value of [null, 1, {}, ['x'], new Uint8Array(1)]) {
      await expect(invoke('book:writeChapter', 1, value, false)).rejects.toThrow('Nothing to save')
      await expect(invoke('book:renameChapter', 1, value)).rejects.toThrow('Not a title')
      await expect(invoke('book:setFont', value)).rejects.toThrow('Not a font')
      await expect(invoke('book:setLang', value)).rejects.toThrow('Unknown language')
    }
    expect(await readFile(join(folder, 'chapters', '0001.md'), 'utf8')).toBe(before)
    expect(await readFile(join(folder, 'book.json'), 'utf8')).toBe(book)
  })

  it('keeps notes inside notes/ and replaces only listed chapters', async () => {
    const folder = await openBook()
    const before = await readFile(join(folder, 'chapters', '0001.md'), 'utf8')
    for (const target of [...badIds, 'notes', '../book.json', '/etc/passwd']) {
      await expect(invoke('book:readNote', target), String(target)).rejects.toThrow()
      await expect(invoke('book:writeNote', target, 'x'), String(target)).rejects.toThrow()
    }
    for (const changes of [null, {}, [{ id: '../book.json', text: 'x', mtime: 1 }], [1, 2, 3]]) {
      await expect(invoke('book:replaceChapters', changes)).rejects.toThrow(
        'Not a list of chapter changes'
      )
    }
    expect(await readFile(join(folder, 'chapters', '0001.md'), 'utf8')).toBe(before)
    expect(await readdir(join(folder, 'notes'))).toEqual([])
  })

  it('writes chapter planning only for listed chapters, as a valid plan', async () => {
    const folder = await openBook()
    const plan = { synopsis: 'x', status: 'done' }
    for (const id of badIds) {
      await expect(invoke('book:writePlan', id, plan), String(id)).rejects.toThrow()
    }
    for (const bad of [
      null,
      'x',
      [],
      { synopsis: 'x' },
      { synopsis: ['x'], status: null },
      { synopsis: 'x', status: 'finished' },
      { synopsis: 'x'.repeat(20_001), status: null },
      { synopsis: 'x', status: { toString: 'done' } }
    ]) {
      await expect(invoke('book:writePlan', 1, bad)).rejects.toThrow('Not a chapter plan')
    }
    for (const mtime of ['1', {}, [1]]) {
      await expect(invoke('book:writePlan', 1, plan, mtime)).rejects.toThrow('Not a file time')
    }
    expect(await readdir(folder)).not.toContain('.rosewarq')
    expect(await invoke('book:readPlan', '../../etc/passwd')).toEqual({ plans: {}, mtime: null })
  })

  it('reads and writes snapshots only of listed chapters, by valid id', async () => {
    const folder = await openBook()
    const before = await readFile(join(folder, 'chapters', '0001.md'), 'utf8')
    for (const id of badIds) {
      await expect(invoke('book:listSnapshots', id), String(id)).rejects.toThrow('Unknown chapter')
      await expect(invoke('book:createSnapshot', id, ''), String(id)).rejects.toThrow()
    }
    for (const snap of ['../../../book.json', '..', '', null, 1, {}, ['x']]) {
      for (const channel of ['book:readSnapshot', 'book:removeSnapshot']) {
        await expect(invoke(channel, 1, snap), String(snap)).rejects.toThrow('Unknown snapshot')
      }
      await expect(invoke('book:restoreSnapshot', 1, snap, 1)).rejects.toThrow()
    }
    for (const title of [null, 1, {}, ['x']]) {
      await expect(invoke('book:createSnapshot', 1, title)).rejects.toThrow('Not a title')
    }
    expect(await readFile(join(folder, 'chapters', '0001.md'), 'utf8')).toBe(before)
    expect(await readdir(folder)).not.toContain('.rosewarq')
  })

  it('imports only a list of texts, and never reads a path the page names', async () => {
    const folder = await openBook()
    const book = await readFile(join(folder, 'book.json'), 'utf8')
    for (const texts of [null, '/etc/passwd', ['../x', 1], [{ path: '/etc/passwd' }], []]) {
      await expect(invoke('book:importChapters', texts)).rejects.toThrow('Not a list of chapters')
    }
    expect(await readFile(join(folder, 'book.json'), 'utf8')).toBe(book)
    // Arguments are ignored: only the dialog's answer is read, and a cancel reads nothing.
    expect(await invoke('import:choose', '/etc/passwd')).toEqual([])
  })

  it('reorders only the same chapters', async () => {
    const folder = await openBook()
    for (const order of [[1], [1, 1, 2], [1, 2, 3], [2, '1'], 'x', null, { 0: 1, 1: 2 }]) {
      await expect(invoke('book:setChapters', order), JSON.stringify(order)).rejects.toThrow(
        'Not the same chapters'
      )
    }
    expect(JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).chapters).toEqual([1, 2])
  })

  it('opens only folders from the recent list', async () => {
    const folder = await openBook()
    for (const path of ['/', join(folder, '..'), `${folder}/`, 1, null]) {
      await expect(invoke('book:openRecent', path), String(path)).rejects.toThrow(
        'Not a recent book'
      )
    }
  })

  it('creates books only in a known language with a usable title and string font', async () => {
    const folder = await tempDir()
    for (const args of [
      ['fr', 'x', 'f'],
      ['ur', {}, 'f'],
      ['ur', '   ', 'f'],
      ['ur', '...', 'f'],
      ['ur', 'NUL', 'f'],
      ['ur', 'x', 7],
      [null, 'x', 'f']
    ]) {
      electron.chooseFolder(folder)
      await expect(invoke('book:create', ...args), JSON.stringify(args)).rejects.toThrow()
    }
    expect(await readdir(folder)).toEqual([])
  })

  it('makes the folder from a hostile title inside the chosen folder', async () => {
    electron.userData ||= await tempDir()
    for (const title of ['../evil', 'a/b', '\\\\server\\share', 'C:\\x', '/etc/passwd']) {
      const parent = await tempDir()
      electron.chooseFolder(parent)
      await invoke('book:create', 'en', title, 'Lora Variable')
      const [made] = await readdir(parent)
      expect(made, title).not.toMatch(/[\\/:]/)
      expect(await readdir(join(parent, made))).toContain('book.json')
    }
  })
})

describe('Given hostile payloads on the other channels', () => {
  it('takes any settings payload and keeps only valid values', async () => {
    electron.userData ||= await tempDir()
    const hostile = [
      null,
      'dark',
      { theme: 'x'.repeat(100_000), fontSize: '20', recent: ['/etc'] },
      JSON.parse('{"__proto__": {"theme": "dark"}, "constructor": 1}')
    ]
    for (const value of hostile) {
      const saved = await invoke<Settings>('settings:set', value)
      expect({ ...saved, recent: [] }).toEqual(defaults)
      expect(saved.recent).not.toContain('/etc')
    }
  })

  it('searches any query as text, and refuses unknown export kinds and payloads', async () => {
    await openBook()
    for (const query of [{}, ['a'], 1, null, '"', 'NEAR(a b)', 'a OR b', '*']) {
      await expect(invoke('search:query', query), String(query)).resolves.toBeDefined()
    }
    for (const kind of ['__proto__', 'constructor', 'toString', 'html', null]) {
      await expect(invoke('export:choose', 'x', kind), String(kind)).rejects.toThrow(
        'Unknown export'
      )
    }
    expect(electron.saveDialog).not.toHaveBeenCalled()
    for (const data of ['text', [1, 2], { length: 1 }, new ArrayBuffer(1), null]) {
      await expect(invoke('export:docx', data)).rejects.toThrow('Not a document')
    }
  })

  it('builds the menu from any state payload, and shows only known context menus', async () => {
    const hostile = [
      null,
      'file.save',
      { enabled: [{ toString: () => 'file.save' }], uiLang: 'fr' },
      { choices: { 'navigate.goto': { items: 'x'.repeat(100_000) } } },
      JSON.parse('{"__proto__": {"enabled": ["file.save"]}, "choices": {"__proto__": 1}}')
    ]
    for (const value of hostile) {
      await expect(invoke('menu:state', value)).resolves.toBeUndefined()
      const save = electron.menu!.flatMap((group) => group.submenu as { id?: string }[])
      expect(save.find((item) => item.id === 'file.save')).toMatchObject({ enabled: false })
    }
    for (const args of [['chapter', 1], ['chapter'], ['../x'], [{}], []]) {
      await expect(invoke('menu:popup', ...args)).rejects.toThrow('Unknown context menu')
    }
    expect(electron.popups).toHaveLength(0)
    // No menu was shown, so no pick can run anything.
    for (const path of [[0], [0, 0], [], null, '0', [{ valueOf: () => 0 }], [Infinity]]) {
      await expect(invoke('menu:click', path)).rejects.toThrow('Unknown menu item')
    }
  })
})
