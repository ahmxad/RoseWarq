// References (docs/adr/0004): the index in notes/references.json, each one's notes in
// notes/references/<id>.md. Not the book's text: never in book.json, the chapters, the search
// index or an export. No Electron here, so it can be tested.
import { mkdir, readFile, rm, stat } from 'fs/promises'
import { join } from 'path'
import { isReferences, parseReferences, type ReferenceFile } from '../shared/references'
import { inside, referenceNote, writeAtomic } from './bookFiles'

const FILE = join('notes', 'references.json')

const mtimeOf = async (path: string): Promise<number | null> =>
  (await stat(path).catch(() => null))?.mtimeMs ?? null

// null for both when there is no file yet. Throws for a damaged or newer file.
export async function readReferences(
  root: string
): Promise<{ file: ReferenceFile | null; mtime: number | null }> {
  const path = await inside(root, FILE)
  // Before reading, so a change during the read is reported later rather than missed.
  const mtime = await mtimeOf(path)
  if (mtime === null) return { file: null, mtime }
  return { file: parseReferences(await readFile(path, 'utf8')), mtime }
}

// `mtime` from the last read or write: null = the file must not exist yet. The note files of
// references no longer listed are removed after. Returns the new mtime.
export async function writeReferences(
  root: string,
  file: unknown,
  mtime: number | null
): Promise<number> {
  if (mtime !== null && typeof mtime !== 'number') throw new Error('Not a file time')
  if (!isReferences(file)) throw new Error('Not a reference list')
  const path = await inside(root, FILE)
  if ((await mtimeOf(path)) !== mtime) {
    throw new Error('The references were changed on disk by another program')
  }
  // A damaged or newer file is never replaced.
  const old = mtime === null ? [] : parseReferences(await readFile(path, 'utf8')).references
  // Only the known fields: the page cannot store anything else in the book folder.
  const references = file.references.map(({ id, kind, name, aliases, links }) => ({
    id,
    kind,
    name,
    aliases,
    links
  }))
  await mkdir(await inside(root, 'notes'), { recursive: true })
  await writeAtomic(root, FILE, JSON.stringify({ formatVersion: 1, references }, null, 2) + '\n')
  const now = (await mtimeOf(path))!
  const kept = new Set(references.map(({ id }) => id))
  for (const { id } of old) {
    if (!kept.has(id)) await rm(await inside(root, referenceNote(id)), { force: true })
  }
  return now
}
