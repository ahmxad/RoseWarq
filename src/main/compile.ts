// Compile settings: the book's own in .rosewarq/compile.json, and the writer's presets for every
// book in userData/compile-presets.json. Neither is ever in book.json or the chapter files. No
// Electron here, so it can be tested.
import { mkdir, readFile, stat } from 'fs/promises'
import { join } from 'path'
import {
  type CompileFile,
  compileDefaults,
  isCompile,
  parseCompile,
  type Preset
} from '../shared/compile'
import { inside, writeAtomic } from './bookFiles'

const FILE = join('.rosewarq', 'compile.json')
// Far more than any real settings; only a limit on what the page may send.
const SIZE_MAX = 4 * 1024 * 1024

const mtimeOf = async (path: string): Promise<number | null> =>
  (await stat(path).catch(() => null))?.mtimeMs ?? null

// The book's settings and the file's time; null for both when there is no file yet. Throws for a
// damaged or newer file, which is then never written.
export async function readCompile(
  root: string
): Promise<{ file: CompileFile | null; mtime: number | null }> {
  const path = await inside(root, FILE)
  // Before reading, so a change during the read is reported later rather than missed.
  const mtime = await mtimeOf(path)
  if (mtime === null) return { file: null, mtime }
  return { file: parseCompile(await readFile(path, 'utf8')), mtime }
}

// `mtime` from the last read or write: null = the file must not exist yet. Returns the new mtime.
export async function writeCompile(
  root: string,
  file: unknown,
  mtime: number | null
): Promise<number> {
  if (mtime !== null && typeof mtime !== 'number') throw new Error('Not a file time')
  const text = JSON.stringify(file, null, 2) + '\n'
  if (!isCompile(file) || text.length > SIZE_MAX) throw new Error('Not compile settings')
  const path = await inside(root, FILE)
  if ((await mtimeOf(path)) !== mtime) {
    throw new Error('The compile settings were changed on disk by another program')
  }
  // A damaged or newer file is never replaced.
  if (mtime !== null) parseCompile(await readFile(path, 'utf8'))
  await mkdir(await inside(root, '.rosewarq'), { recursive: true })
  await writeAtomic(root, FILE, text)
  return (await mtimeOf(path))!
}

// Replaces the settings, even a damaged or newer file, with the defaults: only on the writer's
// confirmed request. Returns the new mtime.
export async function resetCompile(root: string): Promise<number> {
  const path = await inside(root, FILE)
  await mkdir(await inside(root, '.rosewarq'), { recursive: true })
  await writeAtomic(root, FILE, JSON.stringify(compileDefaults, null, 2) + '\n')
  return (await mtimeOf(path))!
}

const PRESETS = 'compile-presets.json'

export const validPreset = (value: unknown): value is Preset => {
  if (typeof value !== 'object' || value === null) return false
  const { name, format } = value as Record<string, unknown>
  return (
    typeof name === 'string' &&
    name.trim() === name &&
    name.length > 0 &&
    name.length <= 100 &&
    isCompile({ ...compileDefaults, format })
  )
}

// The writer's presets. A missing file has none; a damaged one is an error, never overwritten.
export async function listPresets(folder: string): Promise<Preset[]> {
  const text = await readFile(join(folder, PRESETS), 'utf8').catch((error) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  })
  if (text === null) return []
  const file = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown> | null
  if (file?.formatVersion !== 1 || !Array.isArray(file.presets)) {
    throw new Error(`${PRESETS} has a missing or unknown "formatVersion"`)
  }
  return file.presets.filter(validPreset)
}

const writePresets = (folder: string, presets: Preset[]): Promise<void> =>
  writeAtomic(folder, PRESETS, JSON.stringify({ formatVersion: 1, presets }, null, 2) + '\n')

// Adds a preset, or replaces the one with its name. Returns the list.
export async function savePreset(folder: string, preset: unknown): Promise<Preset[]> {
  if (!validPreset(preset)) throw new Error('Not a preset')
  const { name, format } = preset
  const presets = [...(await listPresets(folder)).filter((p) => p.name !== name), { name, format }]
  await writePresets(folder, presets)
  return presets
}

export async function removePreset(folder: string, name: unknown): Promise<Preset[]> {
  const presets = await listPresets(folder)
  const left = presets.filter((p) => p.name !== name)
  if (left.length !== presets.length) await writePresets(folder, left)
  return left
}
