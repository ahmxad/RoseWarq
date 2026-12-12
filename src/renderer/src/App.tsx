import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import type { Editor as TipTap } from '@tiptap/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import languages from '../../shared/languages.json'
import {
  defaults,
  type Settings as Values,
  themes,
  type UiLang,
  validSettings
} from '../../shared/settings'
import type { Book, ExportKind, MenuState, OpenedBook, SearchResults } from '../../shared/types'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from './book/markdown'
import { createSaver, type Saver } from './book/saver'
import Sidebar from './book/Sidebar'
import { chapterWords } from './book/wordCount'
import { setDirection } from './editor/direction'
import Editor from './editor/Editor'
import type { Format } from './editor/format'
import ExportDialog from './export/ExportDialog'
import { chapterHtml } from './export/print'
import Palette from './Palette'
import Search from './Search'
import Header from './Header'
import Settings from './Settings'
import StatusBar from './StatusBar'
import Welcome from './Welcome'
import { strings, StringsContext } from './strings'
import Icon from './ui/Icon'
import { type Action, type Actions, useCommands } from './useCommands'
import { zooms } from './zoom'

type SaveState = 'saved' | 'saving' | 'failed'

// The interface language App last set, for handlers that outlive a render.
const uiLang = (): UiLang => (document.documentElement.lang === 'ur' ? 'ur' : 'en')

// Same width as the binder's overlay rule in main.css.
const narrow = matchMedia('(max-width: 899px)')

const fontOf = (code: string): string => languages.find((l) => l.code === code)!.font

// Urdu has one bundled font, so only the English font can be switched.
const englishFonts: string[] = [fontOf('en'), fontOf('ur')]

// A bar above the manuscript for a problem that needs the user.
const notice =
  'flex shrink-0 items-center gap-3 border-b border-warning/40 bg-warning/10 px-4 py-2 text-[13px]'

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
  // False when the chapter is opened to rename it: its title field has the focus.
  autofocus: boolean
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
  const [palette, setPalette] = useState<'commands' | 'shortcuts' | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // On a narrow window the binder lies over the page (main.css), so it starts closed there.
  const [binderOpen, setBinderOpen] = useState(() => !narrow.matches)
  const [binderWidth, setBinderWidth] = useState(232)
  // Only the manuscript is shown.
  const [focus, setFocus] = useState(false)
  const [statusBar, setStatusBar] = useState(true)
  // The open chapter's title is being edited in the binder.
  const [renaming, setRenaming] = useState(false)
  // The open chapter's editor and what its selection is in, for the menu.
  const [editor, setEditor] = useState<TipTap | null>(null)
  const [format, setFormat] = useState<Format | null>(null)
  // The open chapter's word count, from the editor.
  const [words, setWords] = useState(0)
  // HTML of every chapter, only while a PDF is being made.
  const [printing, setPrinting] = useState<string[] | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saver] = useState(() => {
    const created: Saver = createSaver((e) => {
      const text = e === null ? '' : message(e)
      if (text.includes('changed on disk')) setConflict(true)
      else setError(text && strings[uiLang()].notSavedError(text))
      // "Saved" only once nothing is waiting; the saver counts this task until it returns.
      if (e !== null) setSaveState('failed')
      else setTimeout(() => !created.pending() && setSaveState('saved'))
    })
    return created
  })
  // Words of each chapter opened since the book was: at first sight and now.
  const session = useRef(new Map<number, { first: number; now: number }>())
  const [sessionWords, setSessionWords] = useState(0)
  // View size of the manuscript; never saved, and never changes the text size setting.
  const [zoom, setZoom] = useState(1)
  // The open chapter's front matter, last saved Markdown and file time. A rename changes the title,
  // and later saves must use that.
  const meta = useRef<(ChapterMeta & { saved: string; mtime?: number }) | null>(null)
  // The open chapter's latest content, read only when it is saved.
  const latest = useRef<() => JSONContent>(() => ({}))
  const keys = useRef(0)
  const book = library?.book

  const show = async (of: Book, id: number, autofocus = true): Promise<void> => {
    const { text, mtime } = await window.api.book.readChapter(id)
    const { meta: front, doc } = fromMarkdown(text, of)
    const lossy = !isLossless(text, of)
    meta.current = { ...front, saved: toMarkdown(doc, front), mtime }
    latest.current = () => doc
    const { lang, dir } = front
    setChapter({
      key: ++keys.current,
      id,
      lang,
      dir,
      content: doc,
      lossy,
      locked: lossy,
      autofocus
    })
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
      return setError(strings[uiLang()].exportWaits)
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
      session.current.clear()
      setSessionWords(0)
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
    // Closing the window waits for the last save.
    const onUnload = (event: BeforeUnloadEvent): void => {
      // Commits a chapter title that is still being typed.
      ;(document.activeElement as HTMLElement | null)?.blur()
      if (!saver.pending()) return
      event.preventDefault()
      void saver.flush().then((saved) => {
        if (!saved) {
          if (!window.confirm(strings[uiLang()].closeUnsaved)) return
          saver.discard()
        }
        window.close()
      })
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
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

  useEffect(() => {
    if (!focus) return
    // Escape leaves focus mode unless it closes a dialog. The editor marks every Escape as handled.
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setFocus(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus])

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
      setFocus(false)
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
    setSaveState('saving')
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

  const onWords = (id: number, count: number): void => {
    setWords(count)
    const seen = session.current.get(id) ?? { first: count, now: count }
    seen.now = count
    session.current.set(id, seen)
    let change = 0
    for (const { first, now } of session.current.values()) change += now - first
    setSessionWords(change)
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

  const chapterIndex = chapter && book ? book.chapters.indexOf(chapter.id) + 1 : 0
  const chapterName = (chapter && library?.titles[chapter.id]) || t.chapter(chapterIndex)

  const openSearch = (): void => {
    setFocus(false)
    setSearchOpen(true)
    // Already open: back to its box.
    document.querySelector<HTMLInputElement>('.search-panel input')?.focus()
  }

  const goTo = (id: unknown): void => {
    if (book && typeof id === 'number' && book.chapters.includes(id) && id !== chapter?.id) {
      void swap(() => show(book, id))
    }
  }

  // The open chapter, or the one a context menu names.
  const target = (id: unknown): number | undefined =>
    typeof id === 'number' ? (book?.chapters.includes(id) ? id : undefined) : chapter?.id

  const startRename = (id: unknown): void => {
    const which = target(id)
    if (!book || which === undefined) return
    setFocus(false)
    setBinderOpen(true)
    if (which === chapter?.id) setRenaming(true)
    else void swap(() => show(book, which, false)).then(() => setRenaming(true))
  }

  const moveChapter = (id: unknown, offset: -1 | 1): void => {
    const which = target(id)
    if (!book || which === undefined) return
    const to = book.chapters.indexOf(which) + offset
    if (to >= 0 && to < book.chapters.length) move(book, which, offset)
  }

  // Every command the app can run now. A command with a value (from a submenu or a context menu)
  // checks that value itself.
  const at = chapterIndex - 1
  const last = (book?.chapters.length ?? 0) - 1
  const step = zooms.indexOf(zoom)
  const writable = editor !== null && chapter !== null && !chapter.locked && !conflict
  const studio = book !== undefined
  const edit = (
    run: (chain: ReturnType<TipTap['chain']>) => ReturnType<TipTap['chain']>,
    checked?: boolean
  ): Action => ({
    run: () => editor && run(editor.chain().focus()).run(),
    enabled: writable,
    checked: writable && checked
  })
  const actions: Actions = {
    'file.newBook': {
      run: () =>
        void goLibrary().then(() =>
          // The welcome screen's only required field is the new book's title.
          document.querySelector<HTMLInputElement>('input[required]')?.focus()
        )
    },
    'file.open': { run: () => void openWith(window.api.book.open) },
    'file.openRecent': {
      run: (folder) =>
        typeof folder === 'string' && void openWith(() => window.api.book.openRecent(folder))
    },
    'file.close': { run: () => void goLibrary(), enabled: studio },
    'file.save': { run: () => void saver.flush(), enabled: studio },
    'file.exportPdf': { run: () => book && void exportPdf(book), enabled: studio },
    'file.exportDocx': { run: () => book && void exportDocx(book), enabled: studio },
    'file.exportEpub': { run: () => book && void exportEpub(book), enabled: studio },
    'edit.find': { run: openSearch, enabled: studio },
    'view.binder': { run: () => setBinderOpen((on) => !on), enabled: studio, checked: binderOpen },
    'view.search': { run: () => setSearchOpen((on) => !on), enabled: studio, checked: searchOpen },
    'view.statusBar': { run: () => setStatusBar((on) => !on), enabled: studio, checked: statusBar },
    'view.focus': { run: () => setFocus((on) => !on), enabled: studio, checked: focus },
    'view.zoomIn': {
      run: () => setZoom(zooms[step + 1]),
      enabled: studio && step < zooms.length - 1
    },
    'view.zoomOut': { run: () => setZoom(zooms[step - 1]), enabled: studio && step > 0 },
    'view.zoomReset': { run: () => setZoom(1), enabled: studio && zoom !== 1 },
    'view.theme': {
      run: (value) => {
        const theme = themes.find((name) => name === value)
        if (theme) changeSettings({ ...settings, theme })
      }
    },
    'insert.sceneBreak': edit((c) => c.setHorizontalRule()),
    'format.paragraph': edit((c) => c.setParagraph(), format?.block === 'p'),
    'format.heading1': edit((c) => c.setHeading({ level: 1 }), format?.block === '1'),
    'format.heading2': edit((c) => c.setHeading({ level: 2 }), format?.block === '2'),
    'format.heading3': edit((c) => c.setHeading({ level: 3 }), format?.block === '3'),
    'format.bold': edit((c) => c.toggleBold(), format?.bold),
    'format.italic': edit((c) => c.toggleItalic(), format?.italic),
    'format.quote': edit((c) => c.toggleBlockquote(), format?.quote),
    'format.bullets': edit((c) => c.toggleBulletList(), format?.bullets),
    'format.numbers': edit((c) => c.toggleOrderedList(), format?.numbers),
    'format.ltr': {
      run: () => editor && chapter && setDirection(editor, chapter.lang, 'ltr'),
      enabled: writable,
      checked: writable && format?.dir === 'ltr'
    },
    'format.rtl': {
      run: () => editor && chapter && setDirection(editor, chapter.lang, 'rtl'),
      enabled: writable,
      checked: writable && format?.dir === 'rtl'
    },
    'format.font': {
      run: (font) => typeof font === 'string' && englishFonts.includes(font) && setFont(font),
      enabled: studio
    },
    'format.textSettings': { run: () => setSettingsOpen(true) },
    'book.newChapter': { run: () => book && void addChapter(book), enabled: studio },
    'book.rename': { run: startRename, enabled: chapter !== null },
    'book.moveUp': { run: (id) => moveChapter(id, -1), enabled: chapter !== null && at > 0 },
    'book.moveDown': {
      run: (id) => moveChapter(id, 1),
      enabled: chapter !== null && at < last
    },
    'book.rebuildIndex': {
      run: () => void rebuildIndex().catch((e) => setError(message(e))),
      enabled: studio
    },
    'navigate.previous': { run: () => goTo(book?.chapters[at - 1]), enabled: at > 0 },
    'navigate.next': { run: () => goTo(book?.chapters[at + 1]), enabled: at >= 0 && at < last },
    'navigate.first': { run: () => goTo(book?.chapters[0]), enabled: at > 0 },
    'navigate.last': { run: () => goTo(book?.chapters[last]), enabled: at >= 0 && at < last },
    'navigate.goto': { run: goTo, enabled: studio },
    'navigate.manuscript': {
      run: () => {
        setFocus(false)
        editor?.commands.focus()
      },
      enabled: editor !== null
    },
    'tools.palette': { run: () => setPalette('commands') },
    'tools.shortcuts': { run: () => setPalette('shortcuts') },
    'tools.settings': { run: () => setSettingsOpen(true) }
  }

  const choices: MenuState['choices'] = {
    'file.openRecent': {
      items: settings.recent.map((folder) => ({ value: folder, label: folder }))
    },
    'view.theme': {
      items: themes.map((theme) => ({ value: theme, label: t.themes[theme] })),
      current: settings.theme
    },
    'format.font': {
      items: englishFonts.map((font) => ({ value: font, label: font.replace(' Variable', '') })),
      current: book?.font
    },
    'navigate.goto': {
      items: (book?.chapters ?? []).map((id, index) => ({
        value: id,
        label: `${index + 1}. ${library?.titles[id] || t.chapter(index + 1)}`
      })),
      current: chapter?.id
    }
  }
  useCommands(actions, busy, {
    uiLang: settings.uiLang,
    canUndo: !writable || (format?.canUndo ?? true),
    canRedo: !writable || (format?.canRedo ?? true),
    choices
  })

  // Stable, so the editor reports itself once.
  const onEditor = useCallback((value: TipTap | null) => setEditor(() => value), [])

  const style = {
    '--font-ur': `'${fontOf('ur')}'`,
    '--font-en': `'${book?.font ?? fontOf('en')}'`,
    '--editor-size': `${settings.fontSize}px`,
    '--editor-line': settings.lineHeight,
    '--zoom': zoom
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
          <div className={`flex h-full flex-col ${focus ? 'focus-mode' : ''}`}>
            {focus && (
              <button
                type="button"
                className="focus-exit btn fixed end-6 top-3 z-20"
                onClick={() => setFocus(false)}
              >
                <Icon name="close" className="size-3.5" />
                {t.exitFocus} (Esc)
              </button>
            )}
            {!focus && (
              <Header
                title={book.title}
                chapterTitle={chapterName}
                binderOpen={binderOpen}
                searchOpen={searchOpen}
                onLibrary={goLibrary}
                onBinder={() => setBinderOpen((open) => !open)}
                onSearch={() => setSearchOpen((open) => !open)}
                onExport={() => setExportOpen(true)}
                onFocus={() => setFocus(true)}
                onSettings={() => setSettingsOpen(true)}
              />
            )}
            <div className="relative flex min-h-0 flex-1">
              {binderOpen && !focus && (
                <Sidebar
                  chapters={book.chapters}
                  titles={library.titles}
                  activeId={chapter?.id}
                  onSelect={(id) => {
                    if (narrow.matches) setBinderOpen(false)
                    void swap(() => show(book, id))
                  }}
                  renaming={renaming}
                  onRenaming={setRenaming}
                  onRename={(title) => chapter && rename(chapter.id, title)}
                  onMove={(offset) => chapter && move(book, chapter.id, offset)}
                  onAdd={() => addChapter(book)}
                  onContextMenu={(id) => void window.api.menu.popup('chapter', id).catch(() => {})}
                  width={binderWidth}
                  onWidth={setBinderWidth}
                />
              )}
              <main className="flex min-w-0 flex-1 flex-col">
                {error && (
                  <p role="alert" className={`${notice} border-danger/40 bg-danger/5 text-danger`}>
                    {error}
                  </p>
                )}
                {chapter?.locked && (
                  <p role="status" className={notice}>
                    <span>{t.lossy}</span>
                    <button
                      type="button"
                      className="btn h-7 shrink-0"
                      onClick={() => setChapter({ ...chapter, locked: false })}
                    >
                      {t.editAnyway}
                    </button>
                  </p>
                )}
                {chapter && conflict && (
                  <p role="status" className={notice}>
                    <span>{t.conflict}</span>
                    <button
                      type="button"
                      className="btn h-7 shrink-0"
                      onClick={() => reload(book, chapter.id)}
                    >
                      {t.reload}
                    </button>
                    <button type="button" className="btn h-7 shrink-0" onClick={keepMine}>
                      {t.keepMine}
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
                    autofocus={chapter.autofocus}
                    onChange={onChange}
                    onWords={(count) => onWords(chapter.id, count)}
                    focus={focus}
                    onEditor={onEditor}
                    onFormat={setFormat}
                    onContextMenu={() => void window.api.menu.popup('editor').catch(() => {})}
                  />
                )}
                {!focus && statusBar && (
                  <StatusBar
                    save={conflict ? 'failed' : saveState}
                    index={chapterIndex}
                    count={book.chapters.length}
                    words={words}
                    session={sessionWords}
                    zoom={zoom}
                    onZoom={setZoom}
                  />
                )}
              </main>
              {searchOpen && !focus && (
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
          </div>
        )}
        <Palette
          mode={palette}
          actions={actions}
          choices={choices}
          uiLang={settings.uiLang}
          onClose={() => setPalette(null)}
        />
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
