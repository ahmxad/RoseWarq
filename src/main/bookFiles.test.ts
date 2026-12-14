import {
  chmod,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  utimes,
  writeFile
} from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  addChapter,
  createBook,
  createBookIn,
  folderName,
  inside,
  openBook,
  readChapter,
  renameChapter,
  setChapters,
  setFont,
  setLang,
  writeChapter
} from './bookFiles'

let temporary: string
let root: string
beforeEach(async () => {
  temporary = await mkdtemp(join(tmpdir(), 'rw-'))
  root = await mkdtemp(join(temporary, 'book-'))
})
afterEach(() => rm(temporary, { recursive: true, force: true }))

describe('book folder', () => {
  it('rejects paths that leave the folder', async () => {
    for (const path of ['..', '../x', 'chapters/../../x', temporary, '/etc/passwd']) {
      await expect(inside(root, path), path).rejects.toThrow('outside')
    }
    await expect(inside(root, 'chapters/0001.md')).resolves.toContain('0001.md')
    await expect(inside(root, '..notes')).resolves.toContain('..notes')
  })

  // Creating symlinks needs extra rights on Windows.
  it.skipIf(process.platform === 'win32')('rejects symlinks that leave the folder', async () => {
    await createBook(root, 'ur')
    await rm(join(root, 'chapters'), { recursive: true })
    await symlink(temporary, join(root, 'chapters'))
    await expect(writeChapter(root, 1, 'x')).rejects.toThrow('outside')
    await expect(readChapter(root, 1)).rejects.toThrow('outside')
    await expect(addChapter(root)).rejects.toThrow('outside')
    expect(await readdir(temporary)).toHaveLength(1)
  })

  it('creates, saves and reopens, leaving no temporary files', async () => {
    await createBook(root, 'ur')
    await writeChapter(root, 1, 'متن')
    expect((await readChapter(root, 1)).text).toBe('متن')
    expect(await readdir(join(root, 'chapters'))).toEqual(['0001.md'])
    await expect(writeChapter(root, 2, 'x')).rejects.toThrow('Unknown chapter')
    await expect(readChapter(root, '../book.json' as never)).rejects.toThrow('Unknown chapter')
    await expect(createBook(root, 'ur')).rejects.toThrow('already')
  })

  it('adds, renames and reorders chapters', async () => {
    await createBook(root, 'ur')
    // A file that book.json does not list is left alone.
    await writeFile(join(root, 'chapters', '0002.md'), 'orphan')
    expect(await addChapter(root)).toBe(3)
    await writeChapter(root, 3, '---\nauthor: me\n---\nbody')
    await renameChapter(root, 3, 'دوم: "x"')
    expect((await readChapter(root, 3)).text).toBe(
      '---\ntitle: "دوم: \\"x\\""\nauthor: me\n---\nbody'
    )

    const before = (await readChapter(root, 1)).text
    await setChapters(root, [3, 1])
    const { book, titles } = await openBook(root)
    expect(book.chapters).toEqual([3, 1])
    expect(titles).toEqual({ 1: '', 3: 'دوم: "x"' })
    expect((await readChapter(root, 1)).text).toBe(before)
    await expect(setChapters(root, [1])).rejects.toThrow('same chapters')
    // Another program reordered book.json: a move from the old order writes nothing.
    await expect(setChapters(root, [3, 1], [1, 3])).rejects.toThrow('changed on disk')
    expect((await openBook(root)).book.chapters).toEqual([3, 1])
    await setChapters(root, [1, 3], [3, 1])
    await setChapters(root, [3, 1], [1, 3])
    await setFont(root, 'Noto')
    expect((await openBook(root)).book).toEqual({ ...book, font: 'Noto' })
  })

  it('refuses to overwrite a chapter another program changed', async () => {
    await createBook(root, 'ur')
    const { mtime } = await readChapter(root, 1)
    const next = await writeChapter(root, 1, 'mine', false, mtime)
    // Some file systems keep whole seconds, so make the outside change visibly later.
    await writeFile(join(root, 'chapters', '0001.md'), 'theirs')
    await utimes(join(root, 'chapters', '0001.md'), new Date(), new Date(next + 5000))
    await expect(writeChapter(root, 1, 'again', false, next)).rejects.toThrow('changed on disk')
    await expect(renameChapter(root, 1, 't', next)).rejects.toThrow('changed on disk')
    expect((await readChapter(root, 1)).text).toBe('theirs')
    // "Keep mine" skips the check.
    await writeChapter(root, 1, 'mine anyway')
    expect((await readChapter(root, 1)).text).toBe('mine anyway')
  })

  it('keeps one copy of the original when asked', async () => {
    await createBook(root, 'ur')
    const original = (await readChapter(root, 1)).text
    await writeChapter(root, 1, 'second', true)
    await writeChapter(root, 1, 'third', true)
    expect(await readFile(join(root, 'chapters', '0001.md.orig'), 'utf8')).toBe(original)
  })

  it('creates a book with its title and font, or the folder name', async () => {
    const { book } = await createBook(root, 'en', '  کتاب  ', 'Noto Nastaliq Urdu')
    expect([book.title, book.font]).toEqual(['کتاب', 'Noto Nastaliq Urdu'])
    const other = await mkdtemp(join(temporary, 'named-'))
    expect((await createBook(other, 'ur', ' ')).book.title).toMatch(/^named-/)
  })

  it('refuses a chapter listed twice, and keeps any order of unique ids', async () => {
    await createBook(root, 'en')
    await addChapter(root)
    await addChapter(root)
    const book = JSON.parse(await readFile(join(root, 'book.json'), 'utf8'))
    for (const [chapters, twice] of [
      [[1, 1, 2, 3], 1],
      [[3, 1, 2, 3], 3]
    ] as const) {
      const text = JSON.stringify({ ...book, chapters })
      await writeFile(join(root, 'book.json'), text)
      await expect(openBook(root)).rejects.toThrow(`chapter ${twice} more than once`)
      await expect(writeChapter(root, 2, 'x')).rejects.toThrow('more than once')
      expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(text)
    }
    await writeFile(join(root, 'book.json'), JSON.stringify({ ...book, chapters: [3, 1, 2] }))
    expect((await openBook(root)).book.chapters).toEqual([3, 1, 2])
  })

  it('changes the writing language; chapters with no text yet follow it, written ones keep theirs', async () => {
    await createBook(root, 'ur')
    await addChapter(root)
    await renameChapter(root, 2, 'دوسرا')
    await addChapter(root)
    const written = '---\ntitle: ""\nlang: ur\ndir: rtl\n---\n\nکچھ لکھا ہے۔\n'
    await writeChapter(root, 3, written)
    expect(await setLang(root, 'en')).toEqual([1, 2])
    expect((await openBook(root)).book).toMatchObject({ lang: 'en', dir: 'ltr' })
    expect((await readChapter(root, 1)).text).toBe('---\ntitle: ""\nlang: en\ndir: ltr\n---\n\n')
    expect((await readChapter(root, 2)).text).toContain('title: "دوسرا"\nlang: en\ndir: ltr')
    expect((await readChapter(root, 3)).text).toBe(written)
    // The same language again rewrites nothing.
    expect(await setLang(root, 'en')).toEqual([])
    const book = await readFile(join(root, 'book.json'), 'utf8')
    for (const bad of ['fr', '', null, 1]) {
      await expect(setLang(root, bad as string)).rejects.toThrow('Unknown language')
    }
    expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(book)
  })

  it('never overwrites a malformed book.json', async () => {
    await createBook(root, 'en')
    for (const broken of ['{', 'null', '{"formatVersion":1,"chapters":["../x"]}']) {
      await writeFile(join(root, 'book.json'), broken)
      // Started one at a time: a promise that rejects before it is awaited is unhandled.
      for (const attempt of [
        () => openBook(root),
        () => writeChapter(root, 1, 'x'),
        () => addChapter(root),
        () => setFont(root, 'other'),
        () => setLang(root, 'en'),
        () => setChapters(root, [1])
      ]) {
        await expect(attempt()).rejects.toThrow('book.json')
      }
      await expect(createBook(root, 'en')).rejects.toThrow('already')
      expect(await readFile(join(root, 'book.json'), 'utf8')).toBe(broken)
    }
  })
})

describe('new book folder', () => {
  it('names the folder after the title, as every OS accepts', () => {
    expect(folderName('میری کتاب')).toBe('میری کتاب')
    expect(folderName(' Part 1: "Rain" / Sun? ')).toBe('Part 1 Rain Sun')
    expect(folderName('The end...')).toBe('The end')
    expect(folderName('a\u0000b\tc')).toBe('a b c')
    expect(folderName('x'.repeat(150))).toHaveLength(100)
    for (const bad of ['..', '.', '???', 'CON', 'nul.txt', 'COM1', 'lpt9']) {
      expect(folderName(bad), bad).toBe('')
    }
    expect(folderName('Console')).toBe('Console')
  })

  it('creates the book in its own new folder and never reuses one', async () => {
    const { folder, opened } = await createBookIn(temporary, 'ur', 'Rain: a story')
    expect(folder).toBe(join(await realpath(temporary), 'Rain a story'))
    expect(opened.book.title).toBe('Rain: a story')
    await expect(createBookIn(temporary, 'en', 'Rain a story')).rejects.toThrow(
      'A folder named "Rain a story" is already there'
    )
    expect(JSON.parse(await readFile(join(folder, 'book.json'), 'utf8')).lang).toBe('ur')
  })

  it('refuses unusable titles and leaves no folder behind on failure', async () => {
    await expect(createBookIn(root, 'ur', '  ')).rejects.toThrow('A book needs a title.')
    await expect(createBookIn(root, 'ur', 7)).rejects.toThrow('A book needs a title.')
    await expect(createBookIn(root, 'ur', 'aux')).rejects.toThrow('can be a folder name')
    await expect(createBookIn(root, 'fr', 'x')).rejects.toThrow('Unknown language')
    await expect(createBookIn(join(root, 'missing', 'deeper'), 'ur', 'x')).rejects.toThrow('ENOENT')
    await expect(createBook(root, 'ur', {})).rejects.toThrow('Not a title')
    // A file where the folder should be: ENOTDIR on macOS and Linux, ENOENT on Windows.
    await writeFile(join(temporary, 'file'), '')
    await expect(createBookIn(join(temporary, 'file'), 'ur', 'x')).rejects.toThrow(/ENOTDIR|ENOENT/)
    expect(await readFile(join(temporary, 'file'), 'utf8')).toBe('')
    await rm(join(temporary, 'file'))
    expect(await readdir(root)).toEqual([])
  })

  it.skipIf(process.platform === 'win32')('passes on a folder it cannot write to', async () => {
    await chmod(root, 0o500)
    await expect(createBookIn(root, 'ur', 'x')).rejects.toThrow('EACCES')
    await chmod(root, 0o700)
  })
})
