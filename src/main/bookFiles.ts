// All book folder access. No Electron here, so it can be tested.
import { randomUUID } from 'crypto'
import { mkdir, open, readFile, realpath, rename, rm, rmdir, stat } from 'fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import { setTimeout as sleep } from 'timers/promises'
import { frontMatter, readTitle, splitChapter, withTitle } from '../shared/frontMatter'
import languages from '../shared/languages.json'
import { isReferenceId } from '../shared/references'
import { scenesIn } from '../shared/scenes'
import type { Book, ChapterFile, Dir, NoteTarget, OpenedBook } from '../shared/types'

// True when `rel`, a relative path, goes outside the folder it is relative to.
export const leaves = (rel: string): boolean =>
  rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)

// Returns the real path of `path` inside `root`, following symlinks; throws if it leaves the folder.
export async function inside(root: string, path: string): Promise<string> {
  const outside = new Error(`"${path}" is outside the book folder`)
  const base = await realpath(root)
  let existing = resolve(base, path)
  // Before touching the disk: a path such as \\server\share must not be looked up at all.
  if (leaves(relative(base, existing))) throw outside
  const missing: string[] = []
  for (;;) {
    try {
      existing = await realpath(existing)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      missing.unshift(basename(existing))
      existing = dirname(existing)
    }
  }
  const real = join(existing, ...missing)
  if (leaves(relative(base, real))) throw outside
  return real
}

// A crash leaves either the old file or the new one, never half of one.
export async function writeAtomic(
  root: string,
  path: string,
  data: string | Buffer
): Promise<void> {
  const target = await inside(root, path)
  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    // 'wx' never follows or reuses an existing file.
    const file = await open(temporary, 'wx')
    try {
      await file.writeFile(data, 'utf8')
      await file.sync()
    } finally {
      await file.close()
    }
    await replace(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}

// On Windows a sync or antivirus program that holds the file for a moment makes the rename fail
// with one of these codes; it works a little later.
const BUSY = ['EPERM', 'EACCES', 'EBUSY']

async function replace(from: string, to: string): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (tries === 5 || !BUSY.includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      await sleep(100)
    }
  }
}

export const chapterPath = (id: number): string =>
  join('chapters', `${String(id).padStart(4, '0')}.md`)

const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0

// Version 2 books may have scenes (docs/adr/0003); version 1 books have none.
const FORMAT = 2

export async function readBook(root: string): Promise<Book> {
  const text = await readFile(await inside(root, 'book.json'), 'utf8')
  let book: Partial<Book> | null
  try {
    book = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new Error(`book.json is not valid JSON: ${(error as Error).message}`, { cause: error })
  }
  const bad = (field: string): never => {
    throw new Error(`book.json has a missing or wrong "${field}"`)
  }
  const version = book?.formatVersion
  if (typeof version === 'number' && Number.isSafeInteger(version) && version > FORMAT) {
    throw new Error(
      `This book was saved by a newer RoseWarq (format ${version}). Update RoseWarq to open it.`
    )
  }
  if (!book || (book.formatVersion !== 1 && book.formatVersion !== FORMAT)) {
    return bad('formatVersion')
  }
  if (typeof book.title !== 'string') return bad('title')
  if (!languages.some((l) => l.code === book.lang)) return bad('lang')
  if (book.dir !== 'ltr' && book.dir !== 'rtl') return bad('dir')
  if (typeof book.font !== 'string') return bad('font')
  const { chapters } = book
  if (!Array.isArray(chapters) || !chapters.length || !chapters.every(isId)) return bad('chapters')
  // Never repaired here: which copy the writer meant is theirs to decide.
  const twice = chapters.find((id, index) => chapters.indexOf(id) !== index)
  if (twice !== undefined) {
    throw new Error(`book.json lists chapter ${twice} more than once; remove one to open the book`)
  }
  return book as Book
}

export async function writeBook(root: string, book: Book): Promise<void> {
  await writeAtomic(root, 'book.json', JSON.stringify(book, null, 2) + '\n')
}

// Before chapter texts with scenes are written: book.json moves to format 2 first, so that a
// RoseWarq from before scenes refuses the book rather than mangling its markers. A crash between
// the two writes leaves a format 2 book without scenes, which is harmless.
export async function allowScenes(root: string, texts: string[]): Promise<void> {
  if (!texts.some((text) => scenesIn(text).length)) return
  const book = await readBook(root)
  if (book.formatVersion === 1) await writeBook(root, { ...book, formatVersion: 2 })
}

const readFileOf = async (root: string, id: number): Promise<string> =>
  readFile(await inside(root, chapterPath(id)), 'utf8')

// The ids from the renderer are only used if book.json lists them.
export async function bookWith(root: string, id: number): Promise<Book> {
  const book = await readBook(root)
  if (!book.chapters.includes(id)) throw new Error('Unknown chapter')
  return book
}

export const mtimeOf = async (root: string, id: number): Promise<number> =>
  (await stat(await inside(root, chapterPath(id)))).mtimeMs

// `mtime` is the file's time when the editor last read or wrote it; undefined skips the check.
export async function unchanged(
  root: string,
  id: number,
  mtime: number | undefined
): Promise<void> {
  if (mtime !== undefined && (await mtimeOf(root, id)) !== mtime) {
    throw new Error('This chapter was changed on disk by another program')
  }
}

export async function readChapter(root: string, id: number): Promise<ChapterFile> {
  await bookWith(root, id)
  // Before reading, so a change during the read is reported later rather than missed.
  const mtime = await mtimeOf(root, id)
  return { text: await readFileOf(root, id), mtime }
}

// Never writes anything, so a broken book stays as the user left it.
export async function openBook(root: string): Promise<OpenedBook> {
  const book = await readBook(root)
  // shortcut: reads every chapter for its title, read only the first lines if opening gets slow.
  const texts = await Promise.all(book.chapters.map((id) => readFileOf(root, id)))
  const entries = <T>(of: (text: string) => T): Record<number, T> =>
    Object.fromEntries(book.chapters.map((id, i) => [id, of(texts[i])]))
  return {
    book,
    titles: entries(readTitle),
    scenes: entries(scenesIn)
  }
}

export const exists = async (root: string, path: string): Promise<boolean> =>
  (await stat(await inside(root, path)).catch(() => null)) !== null

// An empty title gives the folder's name; no font gives the bundled English font.
// A folder name for `title` that Windows, macOS and Linux all accept, or '' if there is none.
export function folderName(title: string): string {
  const name = title
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .replace(/[. ]+$/, '')
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name) ? '' : name
}

// Creates the book in a new folder named after its title inside `parent`; never reuses a folder.
export async function createBookIn(
  parent: string,
  lang: string,
  title: unknown,
  font?: unknown
): Promise<{ folder: string; opened: OpenedBook }> {
  if (typeof title !== 'string' || !title.trim()) throw new Error('A book needs a title.')
  const name = folderName(title)
  if (!name) throw new Error('Choose a title that can be a folder name.')
  const folder = await inside(parent, name)
  try {
    // Not recursive: it fails if the folder is already there, with no gap to race.
    await mkdir(folder)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    throw new Error(`A folder named "${name}" is already there. Choose another place or title.`, {
      cause: error
    })
  }
  try {
    return { folder, opened: await createBook(folder, lang, title, font) }
  } catch (error) {
    // rmdir removes the folder only if nothing was written into it; its own failure is ignored.
    await Promise.allSettled([rmdir(folder)])
    throw error
  }
}

export async function createBook(
  root: string,
  lang: string,
  title: unknown = '',
  font: unknown = languages.find((l) => l.code === 'en')!.font
): Promise<OpenedBook> {
  const language = languages.find((l) => l.code === lang)
  if (!language) throw new Error('Unknown language')
  if (typeof title !== 'string') throw new Error('Not a title')
  if (typeof font !== 'string') throw new Error('Not a font')
  for (const path of ['book.json', chapterPath(1)]) {
    if (await exists(root, path)) {
      throw new Error(`This folder already has ${path}. Choose an empty folder.`)
    }
  }
  for (const folder of ['chapters', 'notes', 'assets']) {
    await mkdir(await inside(root, folder), { recursive: true })
  }
  const book: Book = {
    formatVersion: 1,
    title: title.trim() || basename(root),
    lang,
    dir: language.dir as Dir,
    font,
    chapters: [1]
  }
  await writeAtomic(root, chapterPath(1), frontMatter('', book.lang, book.dir))
  // Last, so a half-created folder is not a book.
  await writeBook(root, book)
  return openBook(root)
}

export async function writeChapter(
  root: string,
  id: number,
  text: string,
  keepOriginal = false,
  mtime?: number
): Promise<number> {
  if (typeof text !== 'string') throw new Error('Nothing to save')
  await bookWith(root, id)
  await unchanged(root, id, mtime)
  // Chapters the editor cannot fully show are copied once, before their first change.
  if (keepOriginal && !(await exists(root, `${chapterPath(id)}.orig`))) {
    const original = await readFile(await inside(root, chapterPath(id)))
    await writeAtomic(root, `${chapterPath(id)}.orig`, original)
  }
  await allowScenes(root, [text])
  await writeAtomic(root, chapterPath(id), text)
  return mtimeOf(root, id)
}

export async function renameChapter(
  root: string,
  id: number,
  title: string,
  mtime?: number
): Promise<number> {
  if (typeof title !== 'string') throw new Error('Not a title')
  const { text } = await readChapter(root, id)
  await unchanged(root, id, mtime)
  await writeAtomic(root, chapterPath(id), withTitle(text, title))
  return mtimeOf(root, id)
}

// Takes the lowest id with no file, so a file that book.json does not list is never overwritten.
export async function addChapter(root: string): Promise<number> {
  const book = await readBook(root)
  let id = 1
  while (book.chapters.includes(id) || (await exists(root, chapterPath(id)))) id++
  await writeAtomic(root, chapterPath(id), frontMatter('', book.lang, book.dir))
  await writeBook(root, { ...book, chapters: [...book.chapters, id] })
  return id
}

// Reordering only: the same chapters, in a new order. `expected` is the order the writer saw; if
// another program changed book.json since, nothing is written.
export async function setChapters(
  root: string,
  chapters: number[],
  expected?: number[]
): Promise<void> {
  const book = await readBook(root)
  if (expected !== undefined && String(expected) !== String(book.chapters)) {
    throw new Error('The chapter order was changed on disk by another program')
  }
  const sorted = (ids: number[]): string => String([...ids].sort((a, b) => a - b))
  // Ids must be numbers: ["1"] sorts like [1] but would break book.json.
  if (
    !Array.isArray(chapters) ||
    !chapters.every(isId) ||
    sorted(chapters) !== sorted(book.chapters)
  ) {
    throw new Error('Not the same chapters')
  }
  await writeBook(root, { ...book, chapters })
}

// Notes sit beside the chapters, never in book.json, so counts, search and exports never see them.
// A reference's notes (docs/adr/0004).
export const referenceNote = (id: string): string => join('notes', 'references', `${id}.md`)

async function notePath(root: string, target: unknown): Promise<string> {
  if (target === 'book') return join('notes', 'book.md')
  if (typeof target === 'string' && target.startsWith('ref:')) {
    const id = target.slice(4)
    if (!isReferenceId(id)) throw new Error('Not a reference')
    return referenceNote(id)
  }
  await bookWith(root, target as number)
  return join('notes', chapterPath(target as number))
}

const statOf = async (root: string, path: string): Promise<number | null> =>
  (await stat(await inside(root, path)).catch(() => null))?.mtimeMs ?? null

// null when the note was never written.
export async function readNote(root: string, target: NoteTarget): Promise<ChapterFile | null> {
  const path = await notePath(root, target)
  const mtime = await statOf(root, path)
  if (mtime === null) return null
  return { text: await readFile(await inside(root, path), 'utf8'), mtime }
}

// `mtime` from the last read or write; null = the note must not exist yet; undefined skips the check.
export async function writeNote(
  root: string,
  target: NoteTarget,
  text: string,
  mtime?: number | null
): Promise<number> {
  if (typeof text !== 'string') throw new Error('Nothing to save')
  const path = await notePath(root, target)
  if (mtime !== undefined && (await statOf(root, path)) !== mtime) {
    throw new Error('This note was changed on disk by another program')
  }
  await mkdir(await inside(root, dirname(path)), { recursive: true })
  await writeAtomic(root, path, text)
  return (await statOf(root, path))!
}

export async function setFont(root: string, font: string): Promise<void> {
  if (typeof font !== 'string') throw new Error('Not a font')
  await writeBook(root, { ...(await readBook(root)), font })
}

// The book's writing language, for new chapters and the compiled book. A chapter with no text yet
// follows it, so a book just created can still change; chapters with text keep their own language.
// Returns the ids of the chapters rewritten.
export async function setLang(root: string, lang: string): Promise<number[]> {
  const language = languages.find((l) => l.code === lang)
  if (!language) throw new Error('Unknown language')
  const book = await readBook(root)
  const dir = language.dir as Dir
  await writeBook(root, { ...book, lang, dir })
  const rewritten: number[] = []
  for (const id of book.chapters) {
    const text = await readFileOf(root, id)
    const { values, body } = splitChapter(text)
    if (body.trim() || (values.get('lang') === lang && values.get('dir') === dir)) continue
    await writeAtomic(root, chapterPath(id), frontMatter(readTitle(text), lang, dir))
    rewritten.push(id)
  }
  return rewritten
}
