// Chapter planning (synopsis and status) in .rosewarq/planning.json. Only the corkboard reads it:
// it is not in book.json or the chapter files, so the binder order, counts, search, snapshots and
// exports never see it. Entries are kept by chapter id, so reordering never touches this file.
import { mkdir, readFile, stat } from 'fs/promises'
import { join } from 'path'
import { type ChapterPlan, isPlan, planEntries, planEntry, planOf } from '../shared/plan'
import { bookWith, inside, readBook, writeAtomic } from './bookFiles'

const FILE = join('.rosewarq', 'planning.json')

export interface PlanFile {
  // Plans of the book's chapters that have one.
  plans: Record<number, ChapterPlan>
  // null: no file yet.
  mtime: number | null
}

async function readEntries(
  root: string
): Promise<{ entries: Record<string, unknown>; mtime: number | null }> {
  const path = await inside(root, FILE)
  // Before reading, so a change during the read is reported later rather than missed.
  const mtime = (await stat(path).catch(() => null))?.mtimeMs ?? null
  if (mtime === null) return { entries: {}, mtime }
  return { entries: planEntries(await readFile(path, 'utf8')), mtime }
}

async function writeEntries(root: string, entries: Record<string, unknown>): Promise<number> {
  await mkdir(await inside(root, '.rosewarq'), { recursive: true })
  await writeAtomic(
    root,
    FILE,
    JSON.stringify({ formatVersion: 1, chapters: entries }, null, 2) + '\n'
  )
  return (await stat(await inside(root, FILE))).mtimeMs
}

// Entries for chapters book.json does not list are left out here, and kept in the file.
export async function readPlan(root: string): Promise<PlanFile> {
  const { chapters } = await readBook(root)
  const { entries, mtime } = await readEntries(root)
  const plans: Record<number, ChapterPlan> = {}
  for (const id of chapters) {
    if (Object.hasOwn(entries, String(id))) plans[id] = planOf(entries[String(id)])
  }
  return { plans, mtime }
}

// Sets one chapter's plan. `mtime` from the last read or write: null = the file must not exist
// yet; undefined skips the check. Returns the file's new mtime.
export async function writePlan(
  root: string,
  id: number,
  plan: ChapterPlan,
  mtime?: number | null
): Promise<number> {
  if (!isPlan(plan)) throw new Error('Not a chapter plan')
  await bookWith(root, id)
  if (mtime !== undefined && mtime !== null && typeof mtime !== 'number') {
    throw new Error('Not a file time')
  }
  const { entries, mtime: now } = await readEntries(root)
  if (mtime !== undefined && now !== mtime) {
    throw new Error('Chapter planning was changed on disk by another program')
  }
  const entry = planEntry(plan)
  const next = { ...entries }
  if (Object.keys(entry).length) next[String(id)] = entry
  else delete next[String(id)]
  return writeEntries(root, next)
}

// Drops what is kept for `ids`, which are new chapters: an entry left by a chapter that another
// program removed must not attach to a new chapter with its id. Writes only if there was one.
export async function forget(root: string, ids: number[]): Promise<void> {
  const { entries } = await readEntries(root)
  const next = { ...entries }
  for (const id of ids) delete next[String(id)]
  if (Object.keys(next).length !== Object.keys(entries).length) await writeEntries(root, next)
}
