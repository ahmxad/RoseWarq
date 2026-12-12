import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import languages from '../../shared/languages.json'
import { defaults, type Settings as Values, validSettings } from '../../shared/settings'
import type { Book, ExportKind, OpenedBook, SearchResults } from '../../shared/types'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from './book/markdown'
import { createSaver } from './book/saver'
import Sidebar from './book/Sidebar'
import { chapterWords } from './book/wordCount'
import Editor from './editor/Editor'
import ExportDialog from './export/ExportDialog'
import { chapterHtml } from './export/print'
import Search from './Search'
import Settings from './Settings'
import Welcome from './Welcome'
import { strings, StringsContext } from './strings'

const fontOf = (code: string): string => languages.find((l) => l.code === code)!.font

// Urdu has one bundled font, so only the English font can be switched.
const englishFonts: string[] = [fontOf('en'), fontOf('ur')]

const button = 'rounded border px-3 py-1 disabled:opacity-40'

// Electron puts its own prefix before the message from the main process.
const message = (error: unknown): string =>
  String(error).replace(/^.*?Error invoking remote method '[^']*': (Error: )?/, '')

interface Chapter {
  // A new key gives each loaded chapter a fresh editor.
  key: number
  id: number
  lang: string
  dir: ChapterMeta['dir']
  content: JSONContent
  // Saving would drop part of the file; read-only until the user accepts that.
  lossy: boolean
  locked: boolean
}

function App(): React.JSX.Element {
  const [library, setLibrary] = useState<OpenedBook | null>(null)
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [busy, setBusy] = useState(false)
  // Counts opened books, so the search starts empty for each.
  const [openCount, setOpenCount] = useState(0)
  const [error, setError] = useState('')
  // The theme main.tsx set from the URL, until the saved settings arrive.
  const [settings, setSettings] = useState<Values>(() =>
    validSettings({ ...defaults, theme: document.documentElement.dataset.theme })
  )
  // Another program changed the open chapter; editing waits for the user's choice.
  const [conflict, setConflict] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // HTML of every chapter, only while a PDF is being made.
  const [printing, setPrinting] = useState<string[] | null>(null)
  const [saver] = useState(() =>
    createSaver((e) => {
      const text = e === null ? '' : message(e)
      if (text.includes('changed on disk')) setConflict(true)
      else setError(text && `Not saved: ${text}`)
    })
  )
  // The open chapter's front matter, last saved Markdown and file time. A rename changes the title,
  // and later saves must use that.
  const meta = useRef<(ChapterMeta & { saved: string; mtime?: number }) | null>(null)
  // The open chapter's latest content, read only when it is saved.
  const latest = useRef<() => JSONContent>(() => ({}))
  const keys = useRef(0)
  const book = library?.book

  const show = async (of: Book, id: number): Promise<void> => {
    const { text, mtime } = await window.api.book.readChapter(id)
    const { meta: front, doc } = fromMarkdown(text, of)
    const lossy = !isLossless(text, of)
    meta.current = { ...front, saved: toMarkdown(doc, front), mtime }
    latest.current = () => doc
    const { lang, dir } = front
    setChapter({ key: ++keys.current, id, lang, dir, content: doc, lossy, locked: lossy })
  }

  // Saves first. Nothing can be typed or clicked while a book or chapter is being swapped.
  const swap = async (task: () => Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      if (await saver.flush()) await task()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  // Saves first, so the export is the book as it is on disk. `make` gets every chapter's file.
  const exportBook = async (
    of: Book,
    kind: ExportKind,
    make: (texts: string[]) => Promise<void>
  ): Promise<void> => {
    // The unsaved chapter cannot be saved until the user chooses, so swap would do nothing.
    if (conflict) {
      return setError(
        `Export ${kind.toUpperCase()} waits for your choice: Reload from disk or Keep mine.`
      )
    }
    await swap(async () => {
      if (!(await window.api.export.choose(of.title, kind))) return
      // Again, for text the editor committed while the dialog was open (an IME finishing a word).
      // A failure shows its own reason (the changed-on-disk banner or "Not saved").
      if (!(await saver.flush())) return
      const texts: string[] = []
      for (const id of of.chapters) texts.push((await window.api.book.readChapter(id)).text)
      await make(texts)
    })
  }

  // Saves first, so the count is the book as it is on disk.
  const bookWords = async (of: Book): Promise<number> => {
    await saver.flush()
    let count = 0
    for (const id of of.chapters)
      count += chapterWords((await window.api.book.readChapter(id)).text)
    return count
  }

  const exportPdf = (of: Book): Promise<void> =>
    exportBook(of, 'pdf', async (texts) => {
      try {
        flushSync(() => setPrinting(texts.map((text) => chapterHtml(text, of))))
        await document.fonts.ready
        await window.api.export.pdf()
      } finally {
        // Frees the whole book's DOM again.
        setPrinting(null)
      }
    })

  const exportDocx = (of: Book): Promise<void> =>
    exportBook(of, 'docx', async (texts) => {
      // Loaded on first use: the DOCX library is not needed at startup.
      const { bookDocx } = await import('./export/docx')
      await window.api.export.docx(await bookDocx(texts, of))
    })

  const exportEpub = (of: Book): Promise<void> =>
    exportBook(of, 'epub', async (texts) => {
      // Loaded on first use, like the DOCX code.
      const { bookEpub, bookFonts } = await import('./export/epub')
      await window.api.export.epub(bookEpub(texts, of, await bookFonts(of)))
    })

  const openWith = async (request: () => Promise<OpenedBook | null>): Promise<void> => {
    await swap(async () => {
      const opened = await request()
      if (!opened) return
      // The main process is on the new book now, so the old chapter must not stay editable.
      setChapter(null)
      setLibrary(opened)
      setOpenCount((count) => count + 1)
      await show(opened.book, opened.book.chapters[0])
    })
    // Main puts an opened book first and drops a recent book that failed to open.
    const { recent } = await window.api.settings.get()
    setSettings((old) => ({ ...old, recent }))
  }

  useEffect(() => {
    window.api.settings.get().then(setSettings, (e) => setError(message(e)))
    const request = window.api.book.startup()
    request.then(
      (opened) => opened && openWith(() => request),
      (e) => setError(message(e))
    )
    // Only on start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // `code` is the physical key, so this also works with an Urdu keyboard layout.
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') void saver.flush()
    }
    // Closing the window waits for the last save.
    const onUnload = (event: BeforeUnloadEvent): void => {
      // Commits a chapter title that is still being typed.
      ;(document.activeElement as HTMLElement | null)?.blur()
      if (!saver.pending()) return
      event.preventDefault()
      void saver.flush().then((saved) => {
        if (!saved) {
          if (!window.confirm('Could not save. Close and lose the latest changes?')) return
          saver.discard()
        }
        window.close()
      })
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [saver])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  // The app's own labels; the book's text keeps its own lang and dir.
  useEffect(() => {
    document.documentElement.lang = settings.uiLang
    document.documentElement.dir = settings.uiLang === 'ur' ? 'rtl' : 'ltr'
  }, [settings.uiLang])

  const t = strings[settings.uiLang]

  // Saves first, so the open chapter is searched as it is on screen.
  const search = async (query: string): Promise<SearchResults> => {
    await saver.flush()
    return window.api.search.query(query)
  }

  const rebuildIndex = async (): Promise<void> => {
    await saver.flush()
    await window.api.search.rebuild()
  }

  const changeSettings = (next: Values): void => {
    setSettings(next)
    window.api.settings.set(next).catch((e) => setError(message(e)))
  }

  // Back to the welcome screen, after the last save.
  const goLibrary = (): Promise<void> =>
    swap(async () => {
      setChapter(null)
      setLibrary(null)
    })

  const addChapter = (of: Book): Promise<void> =>
    swap(async () => {
      const id = await window.api.book.addChapter()
      const next = { ...of, chapters: [...of.chapters, id] }
      setLibrary((old) => old && { book: next, titles: { ...old.titles, [id]: '' } })
      await show(next, id)
    })

  const rename = (id: number, title: string): void => {
    const front = meta.current
    if (!front || title === library?.titles[id]) return
    front.title = title
    setLibrary((old) => old && { ...old, titles: { ...old.titles, [id]: title } })
    void saver.run(async () => {
      front.mtime = await window.api.book.renameChapter(id, title, front.mtime)
    })
  }

  const move = (of: Book, id: number, offset: number): void => {
    const chapters = [...of.chapters]
    const from = chapters.indexOf(id)
    chapters.splice(from, 1)
    chapters.splice(from + offset, 0, id)
    setLibrary((old) => old && { ...old, book: { ...old.book, chapters } })
    void saver.run(() => window.api.book.setChapters(chapters))
  }

  const setFont = (font: string): void => {
    setLibrary((old) => old && { ...old, book: { ...old.book, font } })
    void saver.run(() => window.api.book.setFont(font))
  }

  const queueSave = (): void => {
    const front = meta.current
    if (!chapter || chapter.locked || !front) return
    const { id, lossy } = chapter
    const get = latest.current
    saver.edit(async () => {
      const text = toMarkdown(get(), front)
      // The editor also changes the document by itself; that must not rewrite the file.
      if (text === front.saved) return
      front.mtime = await window.api.book.writeChapter(id, text, lossy, front.mtime)
      front.saved = text
    })
  }

  const onChange = (doc: Node): void => {
    latest.current = () => doc.toJSON()
    queueSave()
  }

  const keepMine = (): void => {
    if (!meta.current) return
    // No check, and a write even if nothing changed since the last save.
    meta.current.mtime = undefined
    meta.current.saved = ''
    setConflict(false)
    queueSave()
    void saver.flush()
  }

  const reload = (of: Book, id: number): void => {
    saver.discard()
    setConflict(false)
    // No save follows that would clear an Export PDF message.
    setError('')
    void swap(() => show(of, id))
  }

  const style = {
    '--font-ur': `'${fontOf('ur')}'`,
    '--font-en': `'${book?.font ?? fontOf('en')}'`,
    '--editor-size': `${settings.fontSize}px`,
    '--editor-line': settings.lineHeight
  } as React.CSSProperties

  return (
    <StringsContext.Provider value={t}>
      <div className="app h-screen" style={style} inert={busy}>
        {!library && (
          <Welcome
            uiLang={settings.uiLang}
            recent={settings.recent}
            fonts={englishFonts}
            error={error}
            onCreate={(lang, title, font) =>
              openWith(() => window.api.book.create(lang, title, font))
            }
            onOpen={() => openWith(window.api.book.open)}
            onOpenRecent={(folder) => openWith(() => window.api.book.openRecent(folder))}
            onUiLang={(uiLang) => changeSettings({ ...settings, uiLang })}
            onSettings={() => setSettingsOpen(true)}
          />
        )}
        {library && book && (
          <main className="mx-auto max-w-5xl p-6">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <button type="button" className={button} onClick={goLibrary}>
                {t.library}
              </button>
              <button type="button" className={button} onClick={() => setSettingsOpen(true)}>
                {t.settings}
              </button>
              {book && (
                <>
                  <button type="button" className={button} onClick={() => setExportOpen(true)}>
                    {t.export}
                  </button>
                  <label>
                    English font{' '}
                    <select
                      className="rounded border px-2 py-1"
                      value={book.font}
                      onChange={(e) => setFont(e.target.value)}
                    >
                      {englishFonts.map((name) => (
                        <option key={name} value={name}>
                          {name.replace(' Variable', '')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span dir="auto">{book.title}</span>
                  <button
                    type="button"
                    className={button}
                    aria-expanded={searchOpen}
                    onClick={() => setSearchOpen((open) => !open)}
                  >
                    {t.search}
                  </button>
                </>
              )}
            </div>
            {error && (
              <p role="alert" className="mb-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex items-start gap-6">
              <Sidebar
                chapters={book.chapters}
                titles={library.titles}
                activeId={chapter?.id}
                onSelect={(id) => swap(() => show(book, id))}
                onRename={(title) => chapter && rename(chapter.id, title)}
                onMove={(offset) => chapter && move(book, chapter.id, offset)}
                onAdd={() => addChapter(book)}
              />
              <div className="min-w-0 flex-1">
                {chapter?.locked && (
                  <p role="status" className="mb-3 rounded border border-warning p-2 text-sm">
                    This chapter has content RoseWarq cannot keep (such as tables, images, code or
                    HTML).{' '}
                    <button
                      type="button"
                      className={button}
                      onClick={() => setChapter({ ...chapter, locked: false })}
                    >
                      Edit anyway
                    </button>
                  </p>
                )}
                {chapter && conflict && (
                  <p role="status" className="mb-3 rounded border border-warning p-2 text-sm">
                    Another program changed this chapter on disk.{' '}
                    <button
                      type="button"
                      className={button}
                      onClick={() => reload(book, chapter.id)}
                    >
                      Reload from disk
                    </button>{' '}
                    <button type="button" className={button} onClick={keepMine}>
                      Keep mine
                    </button>
                  </p>
                )}
                {chapter && (
                  <Editor
                    key={chapter.key}
                    lang={chapter.lang}
                    dir={chapter.dir}
                    content={chapter.content}
                    readOnly={chapter.locked || conflict}
                    onChange={onChange}
                  />
                )}
              </div>
              {searchOpen && (
                <Search
                  key={openCount}
                  chapters={book.chapters}
                  titles={library.titles}
                  search={search}
                  rebuild={rebuildIndex}
                  onOpen={(id) => swap(() => show(book, id))}
                  onClose={() => setSearchOpen(false)}
                />
              )}
            </div>
          </main>
        )}
        <Settings
          open={settingsOpen}
          settings={settings}
          onChange={changeSettings}
          onClose={() => setSettingsOpen(false)}
        />
        {book && (
          <ExportDialog
            open={exportOpen}
            book={book}
            countWords={() => bookWords(book)}
            onExport={(kind) =>
              ({ pdf: exportPdf, docx: exportDocx, epub: exportEpub })[kind](book)
            }
            onClose={() => setExportOpen(false)}
          />
        )}
        {/* Shown only when printing (see main.css); each chapter starts a new page. */}
        {printing && (
          <div className="print-view">
            {printing.map((html, index) => (
              <section key={index} className="editor" dangerouslySetInnerHTML={{ __html: html }} />
            ))}
          </div>
        )}
      </div>
    </StringsContext.Provider>
  )
}

export default App
