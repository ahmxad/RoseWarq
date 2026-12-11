// All book folder access. No Electron here, so it can be tested.
import { randomUUID } from 'crypto'
import { mkdir, open, readFile, realpath, rename, rm, stat } from 'fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import languages from '../shared/languages.json'
import type { Book, Dir, OpenedBook } from '../shared/types'

// Returns the real path of `path` inside `root`, following symlinks; throws if it leaves the folder.
export async function inside(root: string, path: string): Promise<string> {
  const base = await realpath(root)
  let existing = resolve(base, path)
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
  const rel = relative(base, real)
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`"${path}" is outside the book folder`)
  }
  return real
}

// A crash leaves either the old file or the new one, never half of one.
async function writeAtomic(root: string, path: string, data: string | Buffer): Promise<void> {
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
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}

const chapterPath = (id: number): string => join('chapters', `${String(id).padStart(4, '0')}.md`)

const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0

async function readBook(root: string): Promise<Book> {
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
  if (book?.formatVersion !== 1) return bad('formatVersion')
  if (typeof book.title !== 'string') return bad('title')
  if (!languages.some((l) => l.code === book.lang)) return bad('lang')
  if (book.dir !== 'ltr' && book.dir !== 'rtl') return bad('dir')
  if (typeof book.font !== 'string') return bad('font')
  const { chapters } = book
  if (!Array.isArray(chapters) || !chapters.length || !chapters.every(isId)) return bad('chapters')
  return book as Book
}

export async function readChapter(root: string, id: number): Promise<string> {
  if (!isId(id)) throw new Error('Unknown chapter')
  return readFile(await inside(root, chapterPath(id)), 'utf8')
}

// Never writes anything, so a broken book stays as the user left it.
export async function openBook(root: string): Promise<OpenedBook> {
  const book = await readBook(root)
  return { book, text: await readChapter(root, book.chapters[0]) }
}

export async function createBook(root: string, lang: string): Promise<OpenedBook> {
  const language = languages.find((l) => l.code === lang)
  if (!language) throw new Error('Unknown language')
  for (const path of ['book.json', chapterPath(1)]) {
    const found = await stat(await inside(root, path)).catch(() => null)
    if (found) throw new Error(`This folder already has ${path}. Choose an empty folder.`)
  }
  for (const folder of ['chapters', 'notes', 'assets']) {
    await mkdir(await inside(root, folder), { recursive: true })
  }
  const book: Book = {
    formatVersion: 1,
    title: basename(root),
    lang,
    dir: language.dir as Dir,
    font: languages.find((l) => l.code === 'en')!.font,
    chapters: [1]
  }
  const front = `---\ntitle: ""\nlang: ${lang}\ndir: ${language.dir}\n---\n\n`
  await writeAtomic(root, chapterPath(1), front)
  // Last, so a half-created folder is not a book.
  await writeAtomic(root, 'book.json', JSON.stringify(book, null, 2) + '\n')
  return openBook(root)
}

export async function writeChapter(
  root: string,
  id: number,
  text: string,
  font: string,
  keepOriginal = false
): Promise<void> {
  if (typeof text !== 'string' || typeof font !== 'string') throw new Error('Nothing to save')
  // Throws on a broken book.json, before anything is overwritten.
  const book = await readBook(root)
  if (!book.chapters.includes(id)) throw new Error('Unknown chapter')
  // Chapters the editor cannot fully show are copied once, before their first change.
  if (keepOriginal) {
    const copy = `${chapterPath(id)}.orig`
    if (!(await stat(await inside(root, copy)).catch(() => null))) {
      await writeAtomic(root, copy, await readFile(await inside(root, chapterPath(id))))
    }
  }
  await writeAtomic(root, chapterPath(id), text)
  if (font !== book.font) {
    await writeAtomic(root, 'book.json', JSON.stringify({ ...book, font }, null, 2) + '\n')
  }
}
