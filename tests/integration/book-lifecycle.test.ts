// The book IPC handlers on real folders, with the folder dialog answered by the test.
import { mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBookHandlers } from '../../src/main/book'
import { registerSearchHandlers } from '../../src/main/search'
import { registerSettingsHandlers } from '../../src/main/settings'
import type { OpenedBook, RecentBook } from '../../src/shared/types'
import { chapterFile, createTestBook, english, urdu } from '../support/factories'
import { removeDir, tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

const { invoke } = electron
// Opening a book starts indexing in the background; a query waits for it to finish.
const settled = (): Promise<unknown> => invoke('search:query', 'x')

beforeAll(async () => {
  electron.userData = await mkdtemp(join(tmpdir(), 'rw-userdata-'))
  registerBookHandlers()
  registerSearchHandlers()
  registerSettingsHandlers()
})
afterAll(async () => {
  // The last book's folder is gone by now, so this query may fail; it only waits.
  await settled().catch(() => {})
  await removeDir(electron.userData)
})

async function create(
  lang = 'ur',
  title = 'میری کتاب'
): Promise<{ folder: string; opened: OpenedBook }> {
  const parent = await tempDir()
  electron.chooseFolder(parent)
  const opened = await invoke<OpenedBook>('book:create', lang, title, 'Lora Variable')
  await settled()
  return { folder: join(parent, title.trim()), opened }
}

describe('Given a place to keep a new book', () => {
  it('when the writer creates an Urdu book, then a folder with its title holds a version 1 book', async () => {
    const { folder, opened } = await create('ur', '  میری کتاب  ')
    const onDisk = JSON.parse(await readFile(join(folder, 'book.json'), 'utf8'))
    expect(onDisk).toEqual({
      formatVersion: 1,
      title: 'میری کتاب',
      lang: 'ur',
      dir: 'rtl',
      font: 'Lora Variable',
      chapters: [1]
    })
    expect(opened).toEqual({ book: onDisk, titles: { 1: '' }, scenes: { 1: [] } })
    expect(electron.openDialog).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ buttonLabel: 'Create book here', defaultPath: '/documents' })
    )
    expect((await readdir(folder)).sort()).toEqual(['assets', 'book.json', 'chapters', 'notes'])
    expect(await readFile(join(folder, chapterFile(1)), 'utf8')).toBe(
      '---\ntitle: ""\nlang: ur\ndir: rtl\n---\n\n'
    )
    const recent = await invoke<RecentBook[]>('book:recentInfo')
    expect(recent[0]).toEqual({ folder, title: 'میری کتاب', lang: 'ur' })
  })

  it('when the title is empty, then nothing is created', async () => {
    const parent = await tempDir()
    electron.chooseFolder(parent)
    await expect(invoke('book:create', 'en', ' ', 'Lora Variable')).rejects.toThrow(
      'A book needs a title.'
    )
    expect(await readdir(parent)).toEqual([])
  })

  it('when the title has characters a folder cannot, then the folder drops them and the title keeps them', async () => {
    const parent = await tempDir()
    electron.chooseFolder(parent)
    const opened = await invoke<OpenedBook>('book:create', 'en', 'Part 1: Rain?', 'Lora Variable')
    await settled()
    expect(opened.book.title).toBe('Part 1: Rain?')
    expect(await readdir(parent)).toEqual(['Part 1 Rain'])
  })

  it('when the writer cancels the dialog, then nothing is created and the open book stays', async () => {
    const { folder } = await create()
    electron.chooseFolder(null)
    expect(await invoke('book:create', 'en', 'x', 'Lora Variable')).toBeNull()
    electron.chooseFolder(null)
    expect(await invoke('book:open')).toBeNull()
    await invoke('book:writeChapter', 1, 'still here')
    expect(await readFile(join(folder, chapterFile(1)), 'utf8')).toBe('still here')
  })

  it('when a folder with that title is already there, then it is left exactly as it was', async () => {
    const { folder } = await create()
    const before = await readFile(join(folder, 'book.json'), 'utf8')
    electron.chooseFolder(dirname(folder))
    await expect(invoke('book:create', 'en', 'میری کتاب', 'Lora Variable')).rejects.toThrow(
      'A folder named "میری کتاب" is already there. Choose another place or title.'
    )
    expect(await readFile(join(folder, 'book.json'), 'utf8')).toBe(before)
  })
})

describe('Given an open book', () => {
  it('when chapters are written, added, renamed and reordered, then reopening shows all of it', async () => {
    const { folder } = await create()
    const text = `---\ntitle: "پہلا"\nlang: ur\ndir: rtl\n---\n\n${urdu}\n`
    const mtime = await invoke<number>('book:writeChapter', 1, text, false)
    expect(typeof mtime).toBe('number')
    expect(await invoke('book:addChapter')).toBe(2)
    expect(await invoke('book:addChapter')).toBe(3)
    await invoke('book:renameChapter', 2, 'Second')
    await invoke('book:writeChapter', 3, `---\ntitle: "تیسرا"\n---\n\n${english}\n`, false)
    await invoke('book:setChapters', [3, 1, 2])
    await settled()

    const reopened = await invoke<OpenedBook>('book:openRecent', folder)
    expect(reopened.book.chapters).toEqual([3, 1, 2])
    expect(reopened.titles).toEqual({ 1: 'پہلا', 2: 'Second', 3: 'تیسرا' })
    expect((await invoke<{ text: string }>('book:readChapter', 1)).text).toBe(text)
    expect((await readdir(join(folder, 'chapters'))).sort()).toEqual([
      '0001.md',
      '0002.md',
      '0003.md'
    ])
  })

  it('when another program changed a chapter, then the stale save is refused and its text kept', async () => {
    const { folder } = await create()
    const { mtime } = await invoke<{ mtime: number }>('book:readChapter', 1)
    // A later time than the editor's copy, as if another editor saved.
    await writeFile(join(folder, chapterFile(1)), 'from another editor')
    const { utimes } = await import('fs/promises')
    await utimes(join(folder, chapterFile(1)), new Date(), new Date(mtime + 5000))
    await expect(invoke('book:writeChapter', 1, 'from RoseWarq', false, mtime)).rejects.toThrow(
      'changed on disk'
    )
    expect(await readFile(join(folder, chapterFile(1)), 'utf8')).toBe('from another editor')
  })

  it('when a chapter the editor cannot fully show is saved, then the original is copied once', async () => {
    const { folder } = await create()
    await writeFile(join(folder, chapterFile(1)), '| table |')
    await invoke('book:writeChapter', 1, 'first save', true)
    await invoke('book:writeChapter', 1, 'second save', true)
    expect(await readFile(join(folder, `${chapterFile(1)}.orig`), 'utf8')).toBe('| table |')
    expect(await readFile(join(folder, chapterFile(1)), 'utf8')).toBe('second save')
  })

  it('when a chapter removed by another program leaves planning, then a new chapter with its id starts with none', async () => {
    const { folder } = await create()
    expect(await invoke('book:addChapter')).toBe(2)
    await invoke('book:writePlan', 2, { synopsis: 'old', status: 'done' })
    await invoke('book:writePlan', 1, { synopsis: 'kept', status: null })
    // Another program drops chapter 2 from book.json and deletes its file.
    const book = JSON.parse(await readFile(join(folder, 'book.json'), 'utf8'))
    await writeFile(join(folder, 'book.json'), JSON.stringify({ ...book, chapters: [1] }))
    await rm(join(folder, chapterFile(2)))
    expect(await invoke('book:addChapter')).toBe(2)
    expect(await invoke('book:importChapters', ['x'])).toEqual([3])
    expect((await invoke<{ plans: unknown }>('book:readPlan')).plans).toEqual({
      1: { synopsis: 'kept', status: null }
    })
  })

  it('when a broken book is opened, then the open fails, the file is untouched and the old book stays', async () => {
    const { folder } = await create()
    const broken = await tempDir()
    await writeFile(join(broken, 'book.json'), '{ "formatVersion": 1, ')
    electron.chooseFolder(broken)
    await expect(invoke('book:open')).rejects.toThrow('not valid JSON')
    expect(await readFile(join(broken, 'book.json'), 'utf8')).toBe('{ "formatVersion": 1, ')
    expect(await readdir(broken)).toEqual(['book.json'])
    await invoke('book:writeChapter', 1, 'old book')
    expect(await readFile(join(folder, chapterFile(1)), 'utf8')).toBe('old book')
  })
})

describe('Given the recent books list', () => {
  it('when a recent book was deleted, then opening it fails and removes it from the list', async () => {
    const { folder } = await create()
    await rm(folder, { recursive: true })
    await expect(invoke('book:openRecent', folder)).rejects.toThrow('removed from recent')
    const recent = await invoke<RecentBook[]>('book:recentInfo')
    expect(recent.map((r) => r.folder)).not.toContain(folder)
  })

  it('when a recent book is broken, then it is listed as broken and not changed', async () => {
    const { folder } = await create()
    await writeFile(join(folder, 'book.json'), 'not json')
    const recent = await invoke<RecentBook[]>('book:recentInfo')
    expect(recent.find((r) => r.folder === folder)).toEqual({ folder, broken: true })
    expect(await readFile(join(folder, 'book.json'), 'utf8')).toBe('not json')
  })

  it('when the app starts with --book, then that book opens', async () => {
    const folder = await tempDir()
    await createTestBook(folder, { lang: 'en', title: 'Startup' })
    electron.switches.book = folder
    const opened = await invoke<OpenedBook>('book:startup')
    delete electron.switches.book
    await settled()
    expect(opened.book.title).toBe('Startup')
    expect(await invoke('book:startup')).toBeNull()
  })
})

describe('Given a hand-edited book.json that lists a chapter twice', () => {
  it('when the writer opens it, then it fails with a clear message and no file changes', async () => {
    const { folder } = await create()
    await invoke('book:addChapter')
    await settled()
    const book = JSON.parse(await readFile(join(folder, 'book.json'), 'utf8'))
    const text = JSON.stringify({ ...book, chapters: [2, 1, 2] })
    await writeFile(join(folder, 'book.json'), text)
    const chapters = await Promise.all([1, 2].map((id) => readFile(join(folder, chapterFile(id)))))

    electron.chooseFolder(folder)
    await expect(invoke('book:open')).rejects.toThrow(
      'book.json lists chapter 2 more than once; remove one to open the book'
    )
    await expect(invoke('book:openRecent', folder)).rejects.toThrow(
      'lists chapter 2 more than once; remove one to open the book It was removed from recent books.'
    )
    expect(await readFile(join(folder, 'book.json'), 'utf8')).toBe(text)
    for (const [index, id] of [1, 2].entries()) {
      expect(await readFile(join(folder, chapterFile(id)))).toEqual(chapters[index])
    }
    expect((await readdir(join(folder, 'chapters'))).sort()).toEqual(['0001.md', '0002.md'])
  })
})
