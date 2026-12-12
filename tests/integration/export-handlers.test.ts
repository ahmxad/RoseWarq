// The export handlers: the save dialog is answered by the test, the bytes land in a real file.
import { readdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

const { registerExportHandlers } = await import('../../src/main/export')
registerExportHandlers()
const { invoke } = electron
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

describe('export to a chosen file', () => {
  it('writes DOCX and EPUB bytes to the file chosen for that kind', async () => {
    const folder = await tempDir()
    for (const kind of ['docx', 'epub']) {
      const path = join(folder, `book.${kind}`)
      electron.chooseFile(path)
      expect(await invoke('export:choose', 'کتاب', kind)).toBe(true)
      await invoke(`export:${kind}`, bytes(kind))
      expect(await readFile(path, 'utf8')).toBe(kind)
    }
  })

  it('prints the page to the chosen PDF file', async () => {
    const path = join(await tempDir(), 'book.pdf')
    electron.chooseFile(path)
    await invoke('export:choose', 'book', 'pdf')
    await invoke('export:pdf')
    expect((await readFile(path, 'latin1')).startsWith('%PDF-')).toBe(true)
  })

  it('replaces an older export whole and leaves no temporary file', async () => {
    const folder = await tempDir()
    const path = join(folder, 'book.docx')
    await writeFile(path, 'older export')
    electron.chooseFile(path)
    await invoke('export:choose', 'book', 'docx')
    await invoke('export:docx', bytes('new export'))
    expect(await readFile(path, 'utf8')).toBe('new export')
    expect(await readdir(folder)).toEqual(['book.docx'])
  })

  it('writes nothing when the dialog is cancelled or the kind does not match', async () => {
    const folder = await tempDir()
    electron.chooseFile(null)
    expect(await invoke('export:choose', 'book', 'docx')).toBe(false)
    await expect(invoke('export:docx', bytes('x'))).rejects.toThrow('No file chosen')
    electron.chooseFile(join(folder, 'book.pdf'))
    await invoke('export:choose', 'book', 'pdf')
    await expect(invoke('export:epub', bytes('x'))).rejects.toThrow('No file chosen')
    // A mismatch forgets the choice, so the PDF cannot be written either.
    await expect(invoke('export:pdf')).rejects.toThrow('No file chosen')
    expect(await readdir(folder)).toEqual([])
  })

  it('suggests a file name from the title without path characters', async () => {
    for (const [title, name] of [
      ['a/b\\c:*?"<>|d', 'abcd.epub'],
      ['  ', 'book.epub'],
      ['میری کتاب', 'میری کتاب.epub']
    ]) {
      electron.chooseFile(null)
      await invoke('export:choose', title, 'epub')
      expect(electron.saveDialog.mock.lastCall?.[1]).toMatchObject({ defaultPath: name })
    }
  })
})
