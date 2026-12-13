import { createHash } from 'crypto'
import { app } from 'electron'
import { existsSync } from 'fs'
import { mkdir, rm } from 'fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { dirname, join } from 'path'
import { readTitle } from '../shared/frontMatter'
import type { SearchResults } from '../shared/types'
import * as files from './bookFiles'
import * as ipc from './ipc'
import { ftsQuery, indexText, normalize, sceneOf, snippet } from './searchText'

// One row per chapter (rowid = chapter id). `title` and `body` are normalized for matching; `text`
// is the original words for snippets; `scenes` is where each scene starts in `text` (JSON);
// `mtime` tells which chapters changed since they were indexed. An index without `scenes` fails
// with an SQLite error and is built again.
const SCHEMA = `create virtual table if not exists chapters using fts5(
  title, body, text unindexed, scenes unindexed, mtime unindexed,
  tokenize = "unicode61 categories 'L* N* Co Mn'")`

let db: DatabaseSync | null = null
let file = ''
let root = ''
// Chapters the last update could not read; they are left out of the results.
let skipped = 0
// Index work runs one task at a time; the database is only used inside a task.
let queue: Promise<unknown> = Promise.resolve()

function queued<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch((error) => console.error('Search index:', error))
  return result
}

function connect(): void {
  db?.close()
  db = new DatabaseSync(file)
  db.exec(SCHEMA)
}

// Indexes the chapters whose file changed since the last time, and drops removed chapters.
async function update(index: DatabaseSync): Promise<void> {
  const indexed = new Map(
    index
      .prepare('select rowid as id, mtime from chapters')
      .all()
      .map((row) => [Number(row.id), Number(row.mtime)])
  )
  const { chapters } = await files.readBook(root)
  skipped = 0
  index.exec('begin')
  try {
    for (const id of chapters) {
      const known = indexed.get(id)
      indexed.delete(id)
      let chapter: { text: string; mtime: number }
      try {
        if (known === (await files.mtimeOf(root, id))) continue
        chapter = await files.readChapter(root, id)
      } catch {
        // An unreadable chapter must not stop the search, nor show its old text.
        skipped++
        index.prepare('delete from chapters where rowid = ?').run(id)
        continue
      }
      const { text, mtime } = chapter
      const words = indexText(text)
      index.prepare('delete from chapters where rowid = ?').run(id)
      index
        .prepare(
          'insert into chapters (rowid, title, body, text, scenes, mtime) values (?, ?, ?, ?, ?, ?)'
        )
        .run(
          id,
          normalize(readTitle(text)),
          normalize(words.text),
          words.text,
          JSON.stringify(words.scenes),
          mtime
        )
    }
    for (const id of indexed.keys()) index.prepare('delete from chapters where rowid = ?').run(id)
    index.exec('commit')
  } catch (error) {
    // SQLite may have rolled back already; a second rollback would hide the real error.
    if (index.isTransaction) index.exec('rollback')
    throw error
  }
}

// Runs `task` on an up-to-date index. A missing index file is built again, and a broken one is
// deleted and built again; the book itself is never touched.
async function withIndex<T>(task: (index: DatabaseSync) => T): Promise<T> {
  try {
    if (!db || !existsSync(file)) connect()
    await update(db!)
    return task(db!)
  } catch (error) {
    if ((error as { code?: string }).code !== 'ERR_SQLITE_ERROR') throw error
    return rebuild(task)
  }
}

// Deletes the index file and builds it again from the chapter files.
async function rebuild<T>(task: (index: DatabaseSync) => T): Promise<T> {
  db?.close()
  db = null
  for (const suffix of ['', '-wal', '-journal']) await rm(file + suffix, { force: true })
  connect()
  await update(db!)
  return task(db!)
}

// The index lives in userData, never in the book folder.
const indexFile = (folder: string): string =>
  join(app.getPath('userData'), 'index', `${createHash('sha256').update(folder).digest('hex')}.db`)

// Called when a book opens.
export const openIndex = (folder: string): Promise<void> =>
  queued(async () => {
    db?.close()
    db = null
    root = folder
    file = indexFile(folder)
    await mkdir(dirname(file), { recursive: true })
    await withIndex(() => {})
  })

// After a book went to the Trash: its index is the app's own copy of its words, so it goes too.
export const removeIndex = (folder: string): Promise<void> =>
  queued(async () => {
    if (root === folder) {
      db?.close()
      db = null
      root = ''
    }
    for (const suffix of ['', '-wal', '-journal'])
      await rm(indexFile(folder) + suffix, { force: true })
  })

// Called after every change to the book.
export const updateIndex = (): Promise<void> => queued(() => withIndex(() => {}))

export function registerSearchHandlers(): void {
  ipc.handle('search:rebuild', () =>
    queued(async () => {
      if (!root) throw new Error('No book is open')
      await rebuild(() => {})
    })
  )
  ipc.handle('search:query', (_, query: string) =>
    queued(async (): Promise<SearchResults> => {
      const match = ftsQuery(String(query))
      if (!root || !match) return { results: [], skipped: 0 }
      const results = await withIndex((index) =>
        index
          .prepare(
            'select rowid as id, text, scenes from chapters where chapters match ? order by rank limit 50'
          )
          .all(match)
          .map((row) => {
            const text = String(row.text)
            const scene = sceneOf({ text, scenes: JSON.parse(String(row.scenes)) }, String(query))
            return {
              id: Number(row.id),
              ...(scene ? { scene } : {}),
              snippet: snippet(text, String(query))
            }
          })
      )
      return { results, skipped }
    })
  )
}
