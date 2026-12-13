// Compile settings on real folders: the book's in .rosewarq/compile.json, never in book.json or the
// chapter files; the writer's presets in userData, also exported to and imported from a file.
import { readFile, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { openBook } from '../../src/main/bookFiles'
import {
  listPresets,
  readCompile,
  removePreset,
  resetCompile,
  savePreset,
  writeCompile
} from '../../src/main/compile'
import { registerSettingsHandlers } from '../../src/main/settings'
import { compileDefaults, presets } from '../../src/shared/compile'
import { chapterFile, createTestBook } from '../support/factories'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

const compileFile = (root: string): string => join(root, '.rosewarq', 'compile.json')

const changed = (): typeof compileDefaults => {
  const file = structuredClone(compileDefaults)
  file.format.page.facing = true
  file.matter.author = 'مصنف'
  return file
}

describe('Given a book', () => {
  it('without compile settings, has none and nothing is created', async () => {
    const root = await tempDir()
    await createTestBook(root)
    expect(await readCompile(root)).toEqual({ file: null, mtime: null })
    await expect(readFile(compileFile(root))).rejects.toThrow('ENOENT')
  })

  it('keeps its settings across a reopen and never changes book.json or the chapters', async () => {
    const root = await tempDir()
    await createTestBook(root, { chapters: [{}, {}] })
    const book = await openBook(root)
    const json = await readFile(join(root, 'book.json'), 'utf8')
    const chapter = await readFile(join(root, chapterFile(1)), 'utf8')
    const mtime = await writeCompile(root, changed(), null)
    expect(await readCompile(root)).toEqual({ file: changed(), mtime })
    expect(await openBook(root)).toEqual(book)
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(json)
    expect(await readFile(join(root, chapterFile(1)), 'utf8')).toBe(chapter)
  })

  it('refuses to write over a file another program changed', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const mtime = await writeCompile(root, compileDefaults, null)
    await expect(writeCompile(root, changed(), null)).rejects.toThrow('changed on disk')
    await utimes(compileFile(root), new Date(), new Date(Date.now() + 5000))
    await expect(writeCompile(root, changed(), mtime)).rejects.toThrow('changed on disk')
    expect((await readCompile(root)).file).toEqual(compileDefaults)
  })

  it('refuses a damaged or newer file, and never writes over it', async () => {
    const root = await tempDir()
    await createTestBook(root)
    await writeCompile(root, compileDefaults, null)
    for (const text of ['{"formatVersion":1,', '{"formatVersion":2,"format":{}}']) {
      await writeFile(compileFile(root), text)
      await expect(readCompile(root)).rejects.toThrow(/JSON|formatVersion/)
      const { mtimeMs } = await import('fs/promises').then((fs) => fs.stat(compileFile(root)))
      await expect(writeCompile(root, changed(), mtimeMs)).rejects.toThrow(/JSON|formatVersion/)
      expect(await readFile(compileFile(root), 'utf8')).toBe(text)
    }
  })

  it('is reset to the defaults over a damaged file only when asked', async () => {
    const root = await tempDir()
    await createTestBook(root)
    await import('fs/promises').then((fs) => fs.mkdir(join(root, '.rosewarq')))
    await writeFile(compileFile(root), '{"formatVersion":1,')
    const mtime = await resetCompile(root)
    expect(await readCompile(root)).toEqual({ file: compileDefaults, mtime })
  })

  it('writes only whole, valid settings', async () => {
    const root = await tempDir()
    await createTestBook(root)
    const bad = changed() as unknown as { format: { page: { width: number } } }
    bad.format.page.width = 5000
    for (const value of [null, 'x', {}, bad]) {
      await expect(writeCompile(root, value, null)).rejects.toThrow('Not compile settings')
    }
    for (const mtime of ['1', {}]) {
      await expect(writeCompile(root, compileDefaults, mtime as never)).rejects.toThrow(
        'Not a file time'
      )
    }
    expect(await readCompile(root)).toEqual({ file: null, mtime: null })
  })
})

describe('Presets', () => {
  const paperback = { name: 'My paperback', format: presets[1].format }

  it('are saved by name for every book, replaced by name and removed', async () => {
    const folder = await tempDir()
    expect(await listPresets(folder)).toEqual([])
    await savePreset(folder, paperback)
    await savePreset(folder, { name: 'Urdu', format: presets[2].format })
    expect(await savePreset(folder, { ...paperback, format: presets[3].format })).toEqual([
      { name: 'Urdu', format: presets[2].format },
      { ...paperback, format: presets[3].format }
    ])
    expect(await removePreset(folder, 'Urdu')).toEqual([
      { ...paperback, format: presets[3].format }
    ])
    expect(await removePreset(folder, 'missing')).toHaveLength(1)
    expect(await listPresets(folder)).toHaveLength(1)
  })

  it('refuse an invalid preset and never write over a damaged file', async () => {
    const folder = await tempDir()
    for (const bad of [null, { name: '', format: paperback.format }, { name: ' x', format: {} }]) {
      await expect(savePreset(folder, bad)).rejects.toThrow('Not a preset')
    }
    await writeFile(join(folder, 'compile-presets.json'), '{"formatVersion":9}')
    await expect(listPresets(folder)).rejects.toThrow('formatVersion')
    await expect(savePreset(folder, paperback)).rejects.toThrow('formatVersion')
    expect(await readFile(join(folder, 'compile-presets.json'), 'utf8')).toBe('{"formatVersion":9}')
  })

  describe('through the dialogs', () => {
    beforeAll(() => registerSettingsHandlers())

    it('export to a file the writer picks, and import it in another profile', async () => {
      electron.userData = await tempDir()
      const out = join(await tempDir(), 'paperback.json')
      await electron.invoke('compile:savePreset', paperback)
      electron.chooseFile(out)
      expect(await electron.invoke('compile:exportPreset', paperback)).toBe(true)
      expect(JSON.parse(await readFile(out, 'utf8'))).toEqual({ formatVersion: 1, ...paperback })

      electron.userData = await tempDir()
      electron.openDialog.mockResolvedValueOnce({ canceled: false, filePaths: [out] })
      expect(await electron.invoke('compile:importPreset')).toEqual([paperback])
      expect(await electron.invoke('compile:presets')).toEqual([paperback])
    })

    it('do nothing when cancelled, and refuse a file that is not a preset', async () => {
      electron.userData = await tempDir()
      electron.chooseFile(null)
      expect(await electron.invoke('compile:exportPreset', paperback)).toBe(false)
      expect(await electron.invoke('compile:importPreset')).toBeNull()
      const notPreset = join(await tempDir(), 'x.json')
      await writeFile(notPreset, '{"formatVersion":1,"name":""}')
      electron.openDialog.mockResolvedValueOnce({ canceled: false, filePaths: [notPreset] })
      await expect(electron.invoke('compile:importPreset')).rejects.toThrow('no name')
      await expect(electron.invoke('compile:exportPreset', { name: 'x' })).rejects.toThrow(
        'Not a preset'
      )
      expect(await electron.invoke('compile:presets')).toEqual([])
    })
  })
})
