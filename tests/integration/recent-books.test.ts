// Removing a book from the recent list, and moving a book to the Trash, through main's handlers on
// real folders. The Trash is a temp folder: the fake shell.trashItem moves the book into it.
import { createHash } from 'crypto'
import { existsSync } from 'fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  symlink,
  writeFile
} from 'fs/promises'
import { tmpdir } from 'os'
import { join, sep } from 'path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerBookHandlers } from '../../src/main/book'
import { registerSearchHandlers } from '../../src/main/search'
import { registerSettingsHandlers } from '../../src/main/settings'
import type { Settings } from '../../src/shared/settings'
import { chapterFile, createTestBook } from '../support/factories'
import { removeDir, tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

const { invoke } = electron
const settled = (): Promise<unknown> => invoke('search:query', 'x')
const recent = async (): Promise<string[]> => (await invoke<Settings>('settings:get')).recent
const indexOf = (folder: string): string =>
  join(electron.userData, 'index', `${createHash('sha256').update(folder).digest('hex')}.db`)

beforeAll(async () => {
  electron.userData = await realpath(await mkdtemp(join(tmpdir(), 'rw-userdata-')))
  registerBookHandlers()
  registerSearchHandlers()
  registerSettingsHandlers()
})
afterAll(async () => {
  await settled().catch(() => {})
  await removeDir(electron.userData)
})
beforeEach(async () => {
  electron.trash = await tempDir('rw-trash-')
  electron.trashItem.mockClear()
})

// A book with a chapter, book notes, an asset and a snapshot, opened once so it is recent and
// has a search index.
async function fullBook(): Promise<string> {
  const folder = join(await tempDir(), 'Book')
  await mkdir(folder)
  await createTestBook(folder, { title: 'کتاب' })
  await mkdir(join(folder, 'assets'))
  await writeFile(join(folder, 'assets', 'map.png'), 'png')
  electron.chooseFolder(folder)
  await invoke('book:open')
  await invoke('book:writeNote', 'book', 'notes', null)
  await invoke('book:createSnapshot', 1, 'first')
  await settled()
  return folder
}

// Book-relative paths with forward slashes on every OS: readdir gives Windows' backslashes there.
const tree = async (folder: string): Promise<string[]> =>
  (await readdir(folder, { recursive: true }))
    .map((path) => String(path).split(sep).join('/'))
    .sort()

describe('Given a recent book', () => {
  it('when it is removed from recent books, then only the entry goes and every file stays', async () => {
    const folder = await fullBook()
    const before = await tree(folder)
    const chapter = await readFile(join(folder, chapterFile(1)), 'utf8')
    await invoke('book:removeRecent', folder)
    expect(await recent()).not.toContain(folder)
    expect(await tree(folder)).toEqual(before)
    expect(await readFile(join(folder, chapterFile(1)), 'utf8')).toBe(chapter)
    expect(electron.trashItem).not.toHaveBeenCalled()
  })

  it('when it is moved to the Trash, then the whole folder moves together and its entry and index go', async () => {
    const folder = await fullBook()
    const before = await tree(folder)
    expect(before).toEqual(expect.arrayContaining(['assets/map.png', 'notes/book.md']))
    expect(before.some((path) => path.startsWith('.rosewarq/snapshots/0001/'))).toBe(true)
    expect(existsSync(indexOf(folder))).toBe(true)

    await invoke('book:trash', folder)

    expect(electron.trashItem).toHaveBeenCalledWith(folder)
    expect(existsSync(folder)).toBe(false)
    expect(await tree(join(electron.trash, 'Book'))).toEqual(before)
    expect(await recent()).not.toContain(folder)
    expect(existsSync(indexOf(folder))).toBe(false)
  })

  it('when it was the book main had open, then main stops using it', async () => {
    const folder = await fullBook()
    await invoke('book:trash', folder)
    await expect(invoke('book:readChapter', 1)).rejects.toThrow('No book is open')
  })

  it('when the Trash refuses it, then the folder, its entry and its index stay', async () => {
    const folder = await fullBook()
    const before = await tree(folder)
    electron.trashItem.mockRejectedValueOnce(new Error('Permission denied.'))
    await expect(invoke('book:trash', folder)).rejects.toThrow(
      'Could not move "کتاب" to the Trash: Permission denied. Nothing was deleted.'
    )
    expect(await tree(folder)).toEqual(before)
    expect(await recent()).toContain(folder)
    expect(existsSync(indexOf(folder))).toBe(true)
  })

  it('when its folder is gone, then nothing is trashed and the entry stays to be removed', async () => {
    const folder = await fullBook()
    await rename(folder, `${folder}-moved`)
    await expect(invoke('book:trash', folder)).rejects.toThrow('is no longer at')
    expect(electron.trashItem).not.toHaveBeenCalled()
    expect(await recent()).toContain(folder)
  })
})

describe('Given a path that is not a safe recent book', () => {
  it.each([
    ['a path not in the recent list', (folder: string) => `${folder}/../Other`],
    ['a value that is not a path', () => 42 as unknown as string],
    ['a relative path', () => 'Book']
  ])('when %s is sent, then nothing is trashed or removed', async (_, path) => {
    const folder = await fullBook()
    await expect(invoke('book:trash', path(folder))).rejects.toThrow('Not a recent book')
    await expect(invoke('book:removeRecent', path(folder))).rejects.toThrow('Not a recent book')
    expect(electron.trashItem).not.toHaveBeenCalled()
    expect(await recent()).toContain(folder)
  })

  it('when the recent book is a symlink to a book, then neither the link nor the book is trashed', async () => {
    const folder = await fullBook()
    const link = join(await tempDir(), 'Link')
    await symlink(folder, link, 'dir')
    electron.chooseFolder(link)
    await invoke('book:open')
    await expect(invoke('book:trash', link)).rejects.toThrow('is not a book folder')
    expect(electron.trashItem).not.toHaveBeenCalled()
    expect(existsSync(join(folder, 'book.json'))).toBe(true)
  })

  it('when the recent folder holds no valid book, then it is not trashed', async () => {
    const folder = await fullBook()
    await writeFile(join(folder, 'book.json'), '{}')
    await expect(invoke('book:trash', folder)).rejects.toThrow('book.json')
    expect(electron.trashItem).not.toHaveBeenCalled()
    expect(existsSync(join(folder, chapterFile(1)))).toBe(true)
  })

  it.each(['home', 'inside home'])(
    'when the book folder is the %s folder, then it is not trashed',
    async (where) => {
      const folder = await fullBook()
      electron.home = where === 'home' ? folder : join(folder, 'me')
      try {
        await expect(invoke('book:trash', folder)).rejects.toThrow('holds more than a book')
        expect(electron.trashItem).not.toHaveBeenCalled()
        expect(existsSync(join(folder, 'book.json'))).toBe(true)
      } finally {
        electron.home = '/test-home'
      }
    }
  )
})
