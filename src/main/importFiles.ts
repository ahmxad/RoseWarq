// Importing Markdown and text files as new chapters. No Electron here, so it can be tested.
// Main reads the files the writer picked; the renderer gets only their names and text, and sends
// back finished chapter files. The source files are only ever read.
import { readFile, rm, stat } from 'fs/promises'
import { basename, extname, join } from 'path'
import type { ImportSource } from '../shared/types'
import {
  allowScenes,
  chapterPath,
  exists,
  inside,
  readBook,
  writeAtomic,
  writeBook
} from './bookFiles'
import { snapshotFolder } from './snapshots'

const MiB = 1024 * 1024
// A novel of 100,000 words is about 1 MiB. Preparing 5 MiB for the preview takes about 3 s, during
// which the window waits, so a batch stops at 10 MiB (timings in docs/TESTING.md).
export const IMPORT_LIMITS = { fileBytes: 5 * MiB, batchBytes: 10 * MiB, files: 100 }

const FORMATS: Record<string, 'md' | 'txt'> = { '.md': 'md', '.markdown': 'md', '.txt': 'txt' }

// UTF-8, or UTF-16 when a byte order mark says so. Anything else is refused, never guessed.
export function decode(data: Buffer): string {
  let text: string
  if (data[0] === 0xff && data[1] === 0xfe) {
    if (data.length % 2) throw new Error('This UTF-16 file is cut off.')
    text = data.subarray(2).toString('utf16le')
  } else if (data[0] === 0xfe && data[1] === 0xff) {
    if (data.length % 2) throw new Error('This UTF-16 file is cut off.')
    text = Buffer.from(data.subarray(2)).swap16().toString('utf16le')
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(data)
    } catch {
      throw new Error('This file is not UTF-8 text. Save it as UTF-8 in another editor first.')
    }
  }
  if (text.includes('\0')) throw new Error('This file is not text.')
  return text
}

// The picked files, in the order given, each with its text or the reason it cannot be imported.
export async function readSources(paths: string[]): Promise<ImportSource[]> {
  let total = 0
  const sources: ImportSource[] = []
  for (const [index, path] of paths.entries()) {
    const name = basename(path)
    try {
      const format = FORMATS[extname(name).toLowerCase()]
      if (!format) throw new Error('Only .md and .txt files can be imported.')
      if (index >= IMPORT_LIMITS.files) {
        throw new Error(`At most ${IMPORT_LIMITS.files} files can be imported at once.`)
      }
      const info = await stat(path)
      if (!info.isFile()) throw new Error('This is not a file.')
      if (info.size > IMPORT_LIMITS.fileBytes) {
        throw new Error(`This file is larger than ${IMPORT_LIMITS.fileBytes / MiB} MB.`)
      }
      if (total + info.size > IMPORT_LIMITS.batchBytes) {
        throw new Error(`Together the files are larger than ${IMPORT_LIMITS.batchBytes / MiB} MB.`)
      }
      total += info.size
      sources.push({ name, format, text: decode(await readFile(path)) })
    } catch (error) {
      sources.push({ name, error: (error as Error).message })
    }
  }
  return sources
}

// Adds the chapter files after the book's chapters and returns their ids. Every new id has no
// chapter file, notes or snapshots yet, so nothing is overwritten or inherited. book.json is
// written last: if anything fails it is unchanged, and the files this call wrote are removed.
export async function importChapters(root: string, texts: unknown): Promise<number[]> {
  if (
    !Array.isArray(texts) ||
    !texts.length ||
    texts.length > IMPORT_LIMITS.files ||
    !texts.every((text) => typeof text === 'string') ||
    // Converted text is a little longer than its source.
    texts.reduce((sum, text) => sum + Buffer.byteLength(text), 0) > 2 * IMPORT_LIMITS.batchBytes
  ) {
    throw new Error('Not a list of chapters to import')
  }
  // Before book.json is read, as it is written again below.
  await allowScenes(root, texts)
  const book = await readBook(root)
  const taken = async (id: number): Promise<boolean> =>
    book.chapters.includes(id) ||
    (await exists(root, chapterPath(id))) ||
    (await exists(root, join('notes', chapterPath(id)))) ||
    (await exists(root, snapshotFolder(id)))
  const ids: number[] = []
  let next = 1
  for (let i = 0; i < texts.length; i++) {
    while (await taken(next)) next++
    ids.push(next++)
  }
  const written: number[] = []
  try {
    for (const [i, id] of ids.entries()) {
      // Checked again just before the write. shortcut: a file another program creates between
      // this check and the rename would be replaced; RoseWarq itself writes one thing at a time.
      if (await exists(root, chapterPath(id))) throw new Error(`${chapterPath(id)} appeared`)
      await writeAtomic(root, chapterPath(id), texts[i])
      written.push(i)
    }
    await writeBook(root, { ...book, chapters: [...book.chapters, ...ids] })
  } catch (error) {
    const left: string[] = []
    for (const i of written) {
      const path = chapterPath(ids[i])
      try {
        // Only a file that still holds exactly what this call wrote is removed.
        const file = await inside(root, path)
        if ((await readFile(file, 'utf8')) === texts[i]) await rm(file)
        else left.push(path)
      } catch {
        left.push(path)
      }
    }
    const reason = (error as Error).message
    throw new Error(
      left.length
        ? `Nothing was imported (${reason}). These new files could not be removed: ${left.join(', ')}`
        : `Nothing was imported: ${reason}`,
      { cause: error }
    )
  }
  return ids
}
