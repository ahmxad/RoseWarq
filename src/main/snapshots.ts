// Chapter snapshots: exact copies of a chapter file in .rosewarq/snapshots/<chapter>/. They are
// never listed in book.json, so the binder, counts, search and exports never see them. Nothing
// here deletes a snapshot except removeSnapshot, which the writer asks for; there is no pruning.
import { createHash, randomBytes } from 'crypto'
import { mkdir, readdir, readFile, rm, stat } from 'fs/promises'
import { join } from 'path'
import type { Snapshot } from '../shared/types'
import {
  allowScenes,
  bookWith,
  chapterPath,
  exists,
  inside,
  mtimeOf,
  readBook,
  unchanged,
  writeAtomic
} from './bookFiles'

type Reason = Snapshot['reason']
type Meta = Omit<Snapshot, 'damaged'> & { formatVersion: 1; chapter: number; sha256: string }

// A UTC time to the millisecond and a random part: sorts by time and is a valid file name anywhere.
const ID = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z-[0-9a-f]{8}$/
const TITLE_MAX = 200

export const isSnapshotId = (id: unknown): id is string => typeof id === 'string' && ID.test(id)

export const newSnapshotId = (now = new Date()): string =>
  `${now.toISOString().replace(/[-:.]/g, '')}-${randomBytes(4).toString('hex')}`

const createdOf = (id: string): string => {
  const [, y, mo, d, h, mi, s, ms] = ID.exec(id)!
  return `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`
}

export const snapshotFolder = (chapter: number): string =>
  join('.rosewarq', 'snapshots', String(chapter).padStart(4, '0'))

const fileOf = (chapter: number, id: string, ext: 'md' | 'json'): string =>
  join(snapshotFolder(chapter), `${id}.${ext}`)

export const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex')

const REASONS: Reason[] = ['manual', 'replace', 'restore']

// The metadata if every field is as written by takeSnapshot, otherwise null.
export function parseMeta(text: string, chapter: number, id: string): Meta | null {
  let meta: Partial<Meta> | null
  try {
    meta = JSON.parse(text)
  } catch {
    return null
  }
  const optional = (value: unknown, ok: (value: unknown) => boolean): boolean =>
    value === undefined || ok(value)
  const valid =
    typeof meta === 'object' &&
    meta !== null &&
    meta.formatVersion === 1 &&
    meta.id === id &&
    meta.chapter === chapter &&
    meta.created === createdOf(id) &&
    typeof meta.title === 'string' &&
    meta.title.length <= TITLE_MAX &&
    REASONS.includes(meta.reason as Reason) &&
    typeof meta.sha256 === 'string' &&
    /^[0-9a-f]{64}$/.test(meta.sha256) &&
    Number.isSafeInteger(meta.bytes) &&
    meta.bytes! >= 0 &&
    optional(meta.operation, isSnapshotId) &&
    optional(meta.chapters, (n) => Number.isSafeInteger(n) && (n as number) > 0) &&
    optional(meta.restored, isSnapshotId)
  return valid ? (meta as Meta) : null
}

// The metadata without the fields only main needs.
const toSnapshot = (meta: Meta): Snapshot => {
  const snapshot: Partial<Meta> = { ...meta }
  delete snapshot.formatVersion
  delete snapshot.chapter
  delete snapshot.sha256
  return snapshot as Snapshot
}

function cleanTitle(title: unknown): string {
  if (typeof title !== 'string') throw new Error('Not a title')
  // eslint-disable-next-line no-control-regex
  const clean = title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  if (clean.length > TITLE_MAX) throw new Error(`A snapshot title has at most ${TITLE_MAX} letters`)
  return clean
}

// Writes `data` as a new snapshot, the text first and its metadata last, then reads it back.
// A crash in between leaves a text without metadata, which is listed as damaged, never lost.
async function takeSnapshot(
  root: string,
  chapter: number,
  data: Buffer,
  fields: Pick<Snapshot, 'title' | 'reason' | 'operation' | 'chapters' | 'restored'>
): Promise<Snapshot> {
  await mkdir(await inside(root, snapshotFolder(chapter)), { recursive: true })
  let id = newSnapshotId()
  while (await exists(root, fileOf(chapter, id, 'md'))) id = newSnapshotId()
  const hash = sha256(data)
  const meta: Meta = {
    formatVersion: 1,
    id,
    chapter,
    created: createdOf(id),
    ...fields,
    sha256: hash,
    bytes: data.length
  }
  await writeAtomic(root, fileOf(chapter, id, 'md'), data)
  await writeAtomic(root, fileOf(chapter, id, 'json'), JSON.stringify(meta, null, 2) + '\n')
  if (sha256(await readFile(await inside(root, fileOf(chapter, id, 'md')))) !== hash) {
    throw new Error('The snapshot could not be read back as written')
  }
  return toSnapshot(meta)
}

const chapterBytes = async (root: string, chapter: number): Promise<Buffer> =>
  readFile(await inside(root, chapterPath(chapter)))

// A snapshot of the chapter file as it is on disk now.
export async function createSnapshot(
  root: string,
  chapter: number,
  title: unknown
): Promise<Snapshot> {
  const clean = cleanTitle(title)
  await bookWith(root, chapter)
  return takeSnapshot(root, chapter, await chapterBytes(root, chapter), {
    title: clean,
    reason: 'manual'
  })
}

// The chapter's snapshots, newest first. Reads only the small metadata files.
export async function listSnapshots(root: string, chapter: number): Promise<Snapshot[]> {
  await bookWith(root, chapter)
  let names: string[]
  try {
    names = await readdir(await inside(root, snapshotFolder(chapter)))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const ids = names
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.slice(0, -3))
    .filter(isSnapshotId)
  const list: Snapshot[] = []
  for (const id of ids) {
    try {
      const md = await inside(root, fileOf(chapter, id, 'md'))
      const json = await readFile(await inside(root, fileOf(chapter, id, 'json')), 'utf8').catch(
        () => ''
      )
      const meta = parseMeta(json, chapter, id)
      list.push(
        meta
          ? toSnapshot(meta)
          : {
              id,
              created: createdOf(id),
              title: '',
              reason: 'manual',
              bytes: (await stat(md)).size,
              damaged: true
            }
      )
    } catch {
      // A link out of the book folder is not a snapshot of this book.
    }
  }
  return list.sort((a, b) => (a.id < b.id ? 1 : -1))
}

async function readSnapshotBytes(
  root: string,
  chapter: number,
  id: unknown
): Promise<{ data: Buffer; intact: boolean }> {
  await bookWith(root, chapter)
  if (!isSnapshotId(id)) throw new Error('Unknown snapshot')
  let data: Buffer
  try {
    data = await readFile(await inside(root, fileOf(chapter, id, 'md')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    throw new Error('This snapshot is no longer there', { cause: error })
  }
  const json = await readFile(await inside(root, fileOf(chapter, id, 'json')), 'utf8').catch(
    () => ''
  )
  const meta = parseMeta(json, chapter, id)
  return { data, intact: meta?.sha256 === sha256(data) }
}

// The snapshot's text; `intact` is false when its metadata is missing or no longer matches it.
export async function readSnapshot(
  root: string,
  chapter: number,
  id: string
): Promise<{ text: string; intact: boolean }> {
  const { data, intact } = await readSnapshotBytes(root, chapter, id)
  return { text: data.toString('utf8'), intact }
}

// Puts the snapshot's text back. The chapter as it is now is snapshotted first, so this can be
// undone; `mtime` (from the read the writer compared with) refuses a file changed since.
export async function restoreSnapshot(
  root: string,
  chapter: number,
  id: string,
  mtime: number
): Promise<number> {
  if (typeof mtime !== 'number') throw new Error('Not a file time')
  const { data } = await readSnapshotBytes(root, chapter, id)
  await unchanged(root, chapter, mtime)
  await takeSnapshot(root, chapter, await chapterBytes(root, chapter), {
    title: '',
    reason: 'restore',
    restored: id
  })
  await unchanged(root, chapter, mtime)
  await allowScenes(root, [data.toString('utf8')])
  await writeAtomic(root, chapterPath(chapter), data)
  return mtimeOf(root, chapter)
}

// Deletes one snapshot: its text and its metadata, nothing else.
export async function removeSnapshot(root: string, chapter: number, id: string): Promise<void> {
  await bookWith(root, chapter)
  if (!isSnapshotId(id)) throw new Error('Unknown snapshot')
  await rm(await inside(root, fileOf(chapter, id, 'md')))
  await rm(await inside(root, fileOf(chapter, id, 'json')), { force: true })
}

export interface ChapterChange {
  id: number
  text: string
  // The file's time when the change was computed.
  mtime: number
}

// Book-wide Replace All. All or nothing: every file is checked and snapshotted before the first
// write, and a failed write puts back the chapters already written.
export async function replaceChapters(root: string, changes: ChapterChange[]): Promise<void> {
  const book = await readBook(root)
  if (
    !Array.isArray(changes) ||
    changes.length > book.chapters.length ||
    !changes.every(
      (c) =>
        typeof c === 'object' &&
        c !== null &&
        book.chapters.includes(c.id) &&
        typeof c.text === 'string' &&
        typeof c.mtime === 'number'
    ) ||
    new Set(changes.map((c) => c.id)).size !== changes.length
  ) {
    throw new Error('Not a list of chapter changes')
  }
  const originals: Buffer[] = []
  for (const { id, mtime } of changes) {
    await unchanged(root, id, mtime)
    originals.push(await chapterBytes(root, id))
  }
  const operation = newSnapshotId()
  const taken: [number, string][] = []
  try {
    for (const [i, { id }] of changes.entries()) {
      const fields = { title: '', reason: 'replace' as const, operation, chapters: changes.length }
      taken.push([id, (await takeSnapshot(root, id, originals[i], fields)).id])
    }
  } catch (error) {
    // Only the snapshots this call just made; nothing was replaced, so they are not needed.
    await Promise.allSettled(taken.map(([id, snap]) => removeSnapshot(root, id, snap)))
    throw new Error(
      `Nothing was replaced: a safety snapshot could not be saved (${(error as Error).message})`,
      { cause: error }
    )
  }
  await allowScenes(
    root,
    changes.map(({ text }) => text)
  )
  let written = 0
  try {
    for (const { id, text } of changes) {
      await writeAtomic(root, chapterPath(id), text)
      written++
    }
  } catch (error) {
    const lost: string[] = []
    for (let i = 0; i < written; i++) {
      try {
        await writeAtomic(root, chapterPath(changes[i].id), originals[i])
      } catch {
        lost.push(chapterPath(changes[i].id))
      }
    }
    if (!lost.length) throw error
    throw new Error(
      `Replace All failed (${(error as Error).message}) and ${lost.join(', ')} could not be put ` +
        'back. Their earlier text is in Snapshots.',
      { cause: error }
    )
  }
}
