import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import { type Editor as TipTap, useEditorState } from '@tiptap/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import languages from '../../shared/languages.json'
import {
  newSceneId,
  type Place,
  placeKey,
  placeOf,
  scenePosition,
  scenesIn
} from '../../shared/scenes'
import { newReferenceId, type Reference, type ReferenceKind } from '../../shared/references'
import {
  defaults,
  type InspectorTab,
  type Settings as Values,
  themes,
  type UiLang,
  validSettings
} from '../../shared/settings'
import { type CompileFile, compileDefaults, type Format as BookFormat } from '../../shared/compile'
import { type ChapterPlan, type ChapterStatus, noPlan } from '../../shared/plan'
import type {
  Book,
  Dir,
  ExportKind,
  MenuState,
  OpenedBook,
  SceneInfo,
  ScenePosition,
  SearchResults
} from '../../shared/types'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from './book/markdown'
import { replaceInChapter } from './book/replaceBook'
import { createSaver, type Saver } from './book/saver'
import { net, record, type Session } from './book/session'
import Navigator from './book/Navigator'
import Links from './inspector/Links'
import References, { type RefPage } from './references/References'
import ReferenceTree from './references/ReferenceTree'
import { useReferences } from './references/useReferences'
import type { CardField } from './corkboard/Card'
import Corkboard from './corkboard/Corkboard'
import CompileStudio from './compile/CompileStudio'
import { chapterStats, type DocStats } from './book/stats'
import { chapterWords, countWords } from './book/wordCount'
import { setDirection } from './editor/direction'
import {
  addScene,
  deleteScene,
  goToScene,
  moveScene,
  renameScene,
  sceneAt,
  scenesOf
} from './editor/scenes'
import Editor from './editor/Editor'
import { errorText } from './errors'
import type { FindOptions } from './editor/find'
import type { Format } from './editor/format'
import ExportDialog from './export/ExportDialog'
import ImportDialog from './book/ImportDialog'
import { prepareImport } from './book/importFile'
import { compose } from './compile/compose'
import Inspector from './inspector/Inspector'
import Notes from './inspector/Notes'
import Outline from './inspector/Outline'
import Search, { type ReplacePreview } from './inspector/Search'
import Snapshots from './inspector/Snapshots'
import Statistics from './inspector/Statistics'
import Palette from './Palette'
import Confirm from './ui/Confirm'
import Titlebar from './Titlebar'
import Menus from './ui/Menu'
import { contextMenu } from './ui/menus'
import Settings from './Settings'
import StatusBar from './StatusBar'
import Welcome from './Welcome'
import { strings, StringsContext } from './strings'
import { type Action, type Actions, runCommand, useCommands } from './useCommands'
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
  'notice flex shrink-0 items-center gap-3 border-b border-warning/40 bg-warning/10 px-4 py-2 text-[13px]'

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
  // The recent book whose deletion waits for the writer's answer.
  const [deleting, setDeleting] = useState<string | null>(null)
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
  const [palette, setPalette] = useState<'commands' | 'shortcuts' | 'chapters' | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  // The picked files, prepared for the import preview.
  const [importing, setImporting] = useState<ReturnType<typeof prepareImport>[] | null>(null)
  // The chapter the inspector's notes stay on, or null to follow the open chapter.
  const [pinned, setPinned] = useState<number | null>(null)
  // The find bar is open while this is a number; each Find asks again with a new one.
  const [find, setFind] = useState<number | null>(null)
  // On a narrow window the binder lies over the page (main.css), so it starts closed there.
  const [binderOpen, setBinderOpen] = useState(() => !narrow.matches)
  const [binderWidth, setBinderWidth] = useState(232)
  // Only the manuscript is shown.
  const [focus, setFocus] = useState(false)
  const [statusBar, setStatusBar] = useState(true)
  // The navigator row whose title is being edited ("3" or "3:scene").
  const [renaming, setRenaming] = useState<string | null>(null)
  // A scene or reference waiting for the writer to confirm its deletion.
  const [confirming, setConfirming] = useState<
    | { kind: 'scene'; place: Required<Place>; words: number; links: number }
    | { kind: 'reference'; id: string; name: string; type: ReferenceKind; links: number }
    | null
  >(null)
  // A scene command waiting for its chapter's editor (the chapter is being opened).
  const pending = useRef<((editor: TipTap) => void) | null>(null)
  // A scene just added: once its title is typed, the caret goes into it.
  const fresh = useRef('')
  // The open chapter's editor and what its selection is in, for the menu.
  const [editor, setEditor] = useState<TipTap | null>(null)
  const [format, setFormat] = useState<Format | null>(null)
  // Asks the Compile Studio for its Preview tab when it goes up; 0 for its first tab.
  const [preview, setPreview] = useState(0)
  // The open chapter's word count, from the editor.
  const [words, setWords] = useState(0)
  // The scene the caret is in, for the navigator and the status bar.
  const caret =
    useEditorState({
      editor,
      selector: ({ editor: e }) => e && sceneAt(e.state.doc, e.state.selection.from)?.id
    }) ?? undefined
  // The open chapter as last counted, after a pause in typing; the caret scene's words come from it,
  // so typing never counts (and never renders the whole app) on each word.
  const [counted, setCounted] = useState<Node | null>(null)
  const sceneWords = useMemo(() => {
    const span = caret ? counted && scenesOf(counted).find((s) => s.id === caret) : undefined
    return span ? countWords(counted!.textBetween(span.pos, span.end, '\n', ' ')) : 0
  }, [counted, caret])
  // Where a compile lays out its pages, and where pages go while they print.
  const composeHost = useRef<HTMLDivElement>(null)
  const printView = useRef<HTMLDivElement>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saver] = useState(() => {
    const created: Saver = createSaver((e) => {
      const text = e === null ? '' : errorText(e)
      if (text.includes('changed on disk')) setConflict(true)
      else setError(text && strings[uiLang()].notSavedError(text))
      // "Saved" only once nothing is waiting; the saver counts this task until it returns.
      if (e !== null) setSaveState('failed')
      else setTimeout(() => !created.pending() && setSaveState('saved'))
    })
    return created
  })
  // Notes save in their own queue: a note and a chapter never wait for, or replace, each other.
  const [notesSave, setNotesSave] = useState<SaveState>('saved')
  const [notesSaver] = useState(() => {
    const created: Saver = createSaver((e) => {
      if (e !== null) setNotesSave('failed')
      else setTimeout(() => !created.pending() && setNotesSave('saved'))
    })
    const edit = created.edit
    created.edit = (save) => {
      setNotesSave('saving')
      edit(save)
    }
    return created
  })
  // Words of each chapter changed since the book was opened: at first sight and now.
  const session = useRef<Session>(new Map())
  const [sessionWords, setSessionWords] = useState(0)
  // Chapter ids, most recently opened first, for Quick Open.
  const [recentChapters, setRecentChapters] = useState<number[]>([])
  // Counts of chapter files by id, while their file time is the same.
  const statsCache = useRef(new Map<number, { mtime: number; stats: DocStats }>())
  // The chapter files the last replacement preview would write.
  const replacePlan = useRef<
    { id: number; text: string; mtime: number; words: [number, number] }[]
  >([])
  // The inspector was resized and its width is not saved yet.
  const widthChanged = useRef(false)
  // View size of the manuscript; never saved, and never changes the text size setting.
  const [zoom, setZoom] = useState(1)
  // The open chapter's front matter, last saved Markdown and file time. A rename changes the title,
  // and later saves must use that.
  const meta = useRef<(ChapterMeta & { saved: string; mtime?: number }) | null>(null)
  // The open chapter's latest content, read only when it is saved.
  const latest = useRef<() => JSONContent>(() => ({}))
  const keys = useRef(0)
  // The chapter order book.json has: a move that cannot be saved goes back to it.
  const savedOrder = useRef<number[]>([])
  // Read aloud once a move is saved.
  const [announcement, setAnnouncement] = useState('')
  // The manuscript, the chapters as cards, or the Compile Studio. The editor stays mounted under
  // the others, so its unsaved text, history and place are kept.
  const [view, setView] = useState<'editor' | 'corkboard' | 'compile' | 'reference'>('editor')
  // The reference page shown in the 'reference' view, and the reference renamed in the navigator.
  const [refPage, setRefPage] = useState<RefPage>({ kind: 'character' })
  const [refRenaming, setRefRenaming] = useState<string | null>(null)
  // The corkboard's selected card.
  const [selected, setSelected] = useState(0)
  // Synopsis and status of the chapters, or why they cannot be read (then they cannot be changed).
  const [plans, setPlans] = useState<Record<number, ChapterPlan>>({})
  const [planError, setPlanError] = useState('')
  // The plans as last changed, the planning file's time (undefined: write without checking) and
  // the chapters whose plan is not saved yet. A write reads them when it runs, so it saves the
  // latest plans and a slower, older write can never land after it.
  const planFile = useRef<{
    plans: Record<number, ChapterPlan>
    mtime?: number | null
    unsaved: Set<number>
  }>({ plans: {}, mtime: null, unsaved: new Set() })
  // Planning saves in its own queue, like notes.
  const [planSave, setPlanSave] = useState<SaveState>('saved')
  const [planConflict, setPlanConflict] = useState(false)
  const [planSaver] = useState(() => {
    const created: Saver = createSaver((e) => {
      if (e === null) return void setTimeout(() => !created.pending() && setPlanSave('saved'))
      setPlanSave('failed')
      const text = errorText(e)
      if (text.includes('changed on disk')) setPlanConflict(true)
      else setError(strings[uiLang()].notSavedError(text))
    })
    return created
  })
  // Counts requests for the selected card to take the focus.
  const [cardFocus, setCardFocus] = useState(0)
  // The card field being edited on the corkboard.
  const [cardEdit, setCardEdit] = useState<{ id: number; field: CardField } | null>(null)
  const book = library?.book
  const refs = useReferences(library?.scenes)

  const setScenes = (id: number, scenes: SceneInfo[]): void => {
    const list = scenes.map(({ id, title }) => ({ id, title }))
    setLibrary((old) =>
      old && JSON.stringify(old.scenes[id]) !== JSON.stringify(list)
        ? { ...old, scenes: { ...old.scenes, [id]: list } }
        : old
    )
  }

  // The navigator's scenes follow the file too: a restored snapshot or a reload can change them.
  const show = async (of: Book, id: number, autofocus = true): Promise<void> => {
    const { text, mtime } = await window.api.book.readChapter(id)
    setScenes(id, scenesIn(text))
    const { meta: front, doc } = fromMarkdown(text, of)
    const lossy = !isLossless(text, of)
    meta.current = { ...front, saved: toMarkdown(doc, front), mtime }
    latest.current = () => doc
    const { lang, dir } = front
    setRecentChapters((old) => [id, ...old.filter((other) => other !== id)])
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
      setError(errorText(e))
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
      await make(await chapterTexts(of))
    })
  }

  const chapterTexts = async (of: Book): Promise<string[]> => {
    const texts: string[] = []
    for (const id of of.chapters) texts.push((await window.api.book.readChapter(id)).text)
    return texts
  }

  // Saves first, so the count is the book as it is on disk.
  const bookWords = async (of: Book): Promise<number> => {
    await saver.flush()
    let count = 0
    for (const id of of.chapters)
      count += chapterWords((await window.api.book.readChapter(id)).text)
    return count
  }

  // Prints compiled pages to the chosen PDF file: they move into the print view for the print,
  // at their own page size, and leave it afterwards.
  const printPages = async (pages: HTMLElement[], page: BookFormat['page']): Promise<void> => {
    const size = document.createElement('style')
    size.textContent = `@page { size: ${page.width}mm ${page.height}mm; margin: 0 }`
    document.head.append(size)
    printView.current!.append(...pages)
    try {
      await window.api.export.pdf()
    } finally {
      size.remove()
      printView.current!.replaceChildren()
    }
  }

  // The Studio's settings, else the book's saved ones. Damaged settings stop the export.
  const settingsFor = async (settings?: CompileFile): Promise<CompileFile> =>
    settings ?? (await window.api.book.readCompile()).file ?? compileDefaults

  // Compiles with the Compile Studio's settings, else the book's saved ones, then prints.
  const exportPdf = (of: Book, settings?: CompileFile): Promise<void> =>
    exportBook(of, 'pdf', async (texts) => {
      const file = await settingsFor(settings)
      try {
        const result = await compose(file, of, texts, composeHost.current!, () => true)
        await printPages(result!.pages, file.format.page)
      } finally {
        // Frees the whole book's pages again.
        composeHost.current!.replaceChildren()
      }
    })

  const exportDocx = (of: Book, settings?: CompileFile): Promise<void> =>
    exportBook(of, 'docx', async (texts) => {
      // Loaded on first use: the DOCX library is not needed at startup.
      const { bookDocx } = await import('./export/docx')
      await window.api.export.docx(await bookDocx(texts, of, await settingsFor(settings)))
    })

  const exportEpub = (of: Book, settings?: CompileFile): Promise<void> =>
    exportBook(of, 'epub', async (texts) => {
      // Loaded on first use, like the DOCX code.
      const { bookEpub, bookFonts } = await import('./export/epub')
      const file = await settingsFor(settings)
      await window.api.export.epub(bookEpub(texts, of, await bookFonts(of), file))
    })

  // Writes every plan not saved yet, one chapter at a time.
  const writePlans = async (): Promise<void> => {
    const file = planFile.current
    for (const id of [...file.unsaved]) {
      // A change made during the write marks it unsaved again, and queues another write.
      file.unsaved.delete(id)
      try {
        file.mtime = await window.api.book.writePlan(id, file.plans[id] ?? noPlan, file.mtime)
      } catch (e) {
        file.unsaved.add(id)
        throw e
      }
    }
  }

  // Reads the open book's planning again; what was not saved is dropped.
  const loadPlan = async (): Promise<void> => {
    planSaver.discard()
    try {
      const { plans, mtime } = await window.api.book.readPlan()
      planFile.current = { plans, mtime, unsaved: new Set() }
      setPlanError('')
    } catch (e) {
      // The book opens; only its planning cannot be changed, so its file is never written.
      planFile.current = { plans: {}, mtime: null, unsaved: new Set() }
      setPlanError(errorText(e))
    }
    setPlans(planFile.current.plans)
    setPlanConflict(false)
    setPlanSave('saved')
  }

  // Writes the writer's plans over another program's change, chapter by chapter.
  const keepMyPlans = (): void => {
    planFile.current.mtime = undefined
    setPlanConflict(false)
    // In place of the change that failed, which would stay pending after this write.
    planSaver.edit(writePlans)
    void planSaver.flush()
  }

  // Planning writes go to the open book: they land, or the writer lets them go, before another
  // book opens.
  const settlePlans = async (): Promise<boolean> => {
    const saved = await Promise.all([planSaver.flush(), refs.flush()])
    if (!saved.includes(false)) return true
    if (!window.confirm(strings[uiLang()].closeUnsaved)) return false
    planSaver.discard()
    planFile.current.unsaved.clear()
    refs.discard()
    return true
  }

  // A synopsis is saved after a pause in typing, a status at once.
  const changePlan = (id: number, change: Partial<ChapterPlan>, now: boolean): void => {
    const file = planFile.current
    if (planError) return
    file.plans = { ...file.plans, [id]: { ...(file.plans[id] ?? noPlan), ...change } }
    file.unsaved.add(id)
    setPlans(file.plans)
    setPlanSave('saving')
    planSaver.edit(writePlans)
    if (now) void planSaver.flush()
  }

  const openWith = async (request: () => Promise<OpenedBook | null>): Promise<void> => {
    if (!(await settlePlans())) return
    await swap(async () => {
      const opened = await request()
      if (!opened) return
      // The main process is on the new book now, so the old chapter must not stay editable.
      setChapter(null)
      setLibrary(opened)
      savedOrder.current = opened.book.chapters
      setView('editor')
      setCardEdit(null)
      await loadPlan()
      await refs.load(opened.scenes)
      setRefPage({ kind: 'character' })
      setOpenCount((count) => count + 1)
      session.current.clear()
      setSessionWords(0)
      setRecentChapters([])
      statsCache.current.clear()
      setPinned(null)
      await show(opened.book, opened.book.chapters[0])
    })
    // Main puts an opened book first and drops a recent book that failed to open.
    await refreshRecent()
  }

  // Main keeps the recent books; the page reads them again after each change.
  const refreshRecent = async (): Promise<void> => {
    const { recent } = await window.api.settings.get()
    setSettings((old) => ({ ...old, recent }))
  }

  useEffect(() => {
    window.api.settings.get().then(setSettings, (e) => setError(errorText(e)))
    const request = window.api.book.startup()
    request.then(
      (opened) => opened && openWith(() => request),
      (e) => setError(errorText(e))
    )
    // Only on start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // Closing the window waits for the last save.
    const onUnload = (event: BeforeUnloadEvent): void => {
      // Commits a chapter title that is still being typed.
      ;(document.activeElement as HTMLElement | null)?.blur()
      const plansUnsaved = planSaver.pending() || planFile.current.unsaved.size > 0
      if (!saver.pending() && !notesSaver.pending() && !plansUnsaved && !refs.pending()) return
      event.preventDefault()
      void Promise.all([saver.flush(), notesSaver.flush(), planSaver.flush(), refs.flush()]).then(
        (results) => {
          if (results.includes(false)) {
            if (!window.confirm(strings[uiLang()].closeUnsaved)) return
            saver.discard()
            notesSaver.discard()
            planSaver.discard()
            planFile.current.unsaved.clear()
            refs.discard()
          }
          // A task later: a save with nothing to write ends in this task, and a close sent before
          // the reply that cancelled the first one is dropped, leaving the app open.
          setTimeout(() => window.close())
        }
      )
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [saver, notesSaver, planSaver, refs])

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
    window.api.settings.set(next).catch((e) => setError(errorText(e)))
  }

  // Shows the inspector on `tab`; the same tab again hides it, as its menu item is a checkbox.
  const showTab = (tab: InspectorTab, toggle = true): void => {
    setFocus(false)
    const open = !(toggle && settings.inspector && settings.inspectorTab === tab)
    changeSettings({ ...settings, inspector: open, inspectorTab: tab })
  }

  // Dragging resizes at once; the width is saved when it stops.
  const setInspectorWidth = (inspectorWidth: number): void => {
    widthChanged.current = true
    setSettings((old) => ({ ...old, inspectorWidth }))
  }
  useEffect(() => {
    if (!widthChanged.current) return
    const timer = window.setTimeout(() => {
      widthChanged.current = false
      window.api.settings.set(settings).catch((e) => setError(errorText(e)))
    }, 500)
    return () => clearTimeout(timer)
  }, [settings])

  // Counts of every chapter but the open one, from disk; a file read before is parsed again only
  // if it changed.
  const loadStats = useCallback(async (): Promise<{
    stats: Map<number, DocStats>
    skipped: number
  }> => {
    const stats = new Map<number, DocStats>()
    let skipped = 0
    if (!book) return { stats, skipped }
    await saver.flush()
    for (const id of book.chapters) {
      if (id === chapter?.id) continue
      try {
        const { text, mtime } = await window.api.book.readChapter(id)
        const cached = statsCache.current.get(id)
        const counted = cached?.mtime === mtime ? cached.stats : chapterStats(text, book)
        statsCache.current.set(id, { mtime, stats: counted })
        stats.set(id, counted)
      } catch {
        skipped++
      }
    }
    return { stats, skipped }
  }, [book, chapter?.id, saver])

  // Every chapter where `query` would be replaced, from the files as saved now.
  const previewReplace = async (
    of: Book,
    query: string,
    options: FindOptions,
    by: string
  ): Promise<ReplacePreview> => {
    if (!(await saver.flush())) throw new Error(strings[uiLang()].replaceWaits)
    const preview: ReplacePreview = { changes: [], skipped: [] }
    replacePlan.current = []
    for (const id of of.chapters) {
      const { text, mtime } = await window.api.book.readChapter(id)
      const result = replaceInChapter(text, of, query, options, by)
      if (result.kind === 'skipped') preview.skipped.push(id)
      if (result.kind !== 'change') continue
      preview.changes.push({ id, count: result.count, samples: result.samples })
      replacePlan.current.push({ id, text: result.text, mtime, words: result.words })
    }
    return preview
  }

  // Writes the previewed chapters, or none if any changed since: the open chapter included, as its
  // unsaved text is saved first.
  const applyReplace = async (of: Book): Promise<void> => {
    const plan = replacePlan.current
    setBusy(true)
    try {
      if (!(await saver.flush())) throw new Error(strings[uiLang()].replaceWaits)
      await window.api.book.replaceChapters(
        plan.map(({ id, text, mtime }) => ({ id, text, mtime }))
      )
      replacePlan.current = []
      for (const { id, words } of plan) {
        if (id !== chapter?.id) record(session.current, id, words[1], words[0])
      }
      setSessionWords(net(session.current))
      // The open chapter shows its new text; its own count follows when it loads.
      if (chapter && plan.some(({ id }) => id === chapter.id)) await show(of, chapter.id, false)
    } finally {
      setBusy(false)
    }
  }

  // Snapshots are of the file on disk, so the open chapter is saved first.
  const saveForSnapshot = async (): Promise<void> => {
    if (conflict || !(await saver.flush())) throw new Error(strings[uiLang()].snapshotWaits)
  }

  // The chapter shows the snapshot's text, and the binder its title.
  const restoreSnapshot = async (
    of: Book,
    id: number,
    snapshot: string,
    mtime: number
  ): Promise<void> => {
    setBusy(true)
    try {
      await saveForSnapshot()
      await window.api.book.restoreSnapshot(id, snapshot, mtime).catch((e) => {
        throw String(e).includes('changed on disk') ? new Error(strings[uiLang()].restoreStale) : e
      })
      await show(of, id, false)
      const { title } = meta.current!
      setLibrary((old) => old && { ...old, titles: { ...old.titles, [id]: title } })
    } finally {
      setBusy(false)
    }
  }

  // Asks for files and shows them in the import preview; the book is not changed yet.
  const chooseImport = (of: Book): Promise<void> => {
    if (conflict) {
      setError(strings[uiLang()].importWaits)
      return Promise.resolve()
    }
    return swap(async () => {
      const sources = await window.api.import.choose()
      if (sources.length) setImporting(sources.map((source) => prepareImport(source, of)))
    })
  }

  // Adds the chapters after the others and opens the first one.
  const runImport = async (
    of: Book,
    chapters: { text: string; title: string }[]
  ): Promise<void> => {
    if (!(await saver.flush())) throw new Error(strings[uiLang()].importWaits)
    const ids = await window.api.book.importChapters(chapters.map(({ text }) => text))
    const next = { ...of, chapters: [...of.chapters, ...ids] }
    savedOrder.current = [...savedOrder.current, ...ids]
    const added = (of: (i: number) => unknown): object =>
      Object.fromEntries(ids.map((id, i) => [id, of(i)]))
    setLibrary(
      (old) =>
        old && {
          book: next,
          titles: { ...old.titles, ...added((i) => chapters[i].title) },
          scenes: { ...old.scenes, ...added((i) => scenesIn(chapters[i].text)) }
        }
    )
    setImporting(null)
    await swap(() => show(next, ids[0]))
  }

  // Back to the welcome screen, after the last save.
  const goLibrary = async (): Promise<void> => {
    if (!(await settlePlans())) return
    await swap(async () => {
      setChapter(null)
      setLibrary(null)
      setFocus(false)
    })
  }

  // `write`: the new chapter's text gets the focus; on the corkboard its card is selected.
  const addChapter = (of: Book, write = true): Promise<void> =>
    swap(async () => {
      const id = await window.api.book.addChapter()
      const next = { ...of, chapters: [...of.chapters, id] }
      savedOrder.current = [...savedOrder.current, id]
      setLibrary(
        (old) =>
          old && {
            book: next,
            titles: { ...old.titles, [id]: '' },
            scenes: { ...old.scenes, [id]: [] }
          }
      )
      await show(next, id, write)
      if (!write) setSelected(id)
    })

  // A new chapter from the corkboard: its card gets the focus once the page can take it again.
  const addCard = (of: Book): Promise<void> =>
    addChapter(of, false).then(() => setCardFocus((n) => n + 1))

  // The open chapter keeps its front matter and file time; another one (a card) is renamed on disk.
  const rename = (id: number, title: string): void => {
    if (title === (library?.titles[id] ?? '')) return
    const setTitle = (): void =>
      setLibrary((old) => old && { ...old, titles: { ...old.titles, [id]: title } })
    if (id !== chapter?.id) {
      setTitle()
      void saver.run(async () => {
        await window.api.book.renameChapter(id, title)
      })
      return
    }
    const front = meta.current
    if (!front) return
    front.title = title
    setTitle()
    void saver.run(async () => {
      front.mtime = await window.api.book.renameChapter(id, title, front.mtime)
    })
  }

  // Shows the new order at once; if it cannot be saved, the order on disk comes back.
  const reorder = (chapters: number[], moved: number): void => {
    const setOrder = (order: number[]): void =>
      setLibrary((old) => old && { ...old, book: { ...old.book, chapters: order } })
    setOrder(chapters)
    void saver.run(async () => {
      try {
        await window.api.book.setChapters(chapters, savedOrder.current)
        savedOrder.current = chapters
        setAnnouncement(strings[uiLang()].movedTo(chapters.indexOf(moved) + 1))
      } catch (e) {
        setOrder(savedOrder.current)
        // Rethrown for the saver's "Not saved" message, but never as the open chapter's conflict.
        const reason = errorText(e)
        const t = strings[uiLang()]
        throw new Error(reason.includes('changed on disk') ? t.orderChanged : t.orderBack(reason), {
          cause: e
        })
      }
    })
  }

  const move = (of: Book, id: number, offset: number): void => {
    const chapters = [...of.chapters]
    const from = chapters.indexOf(id)
    chapters.splice(from, 1)
    chapters.splice(from + offset, 0, id)
    reorder(chapters, id)
  }

  const setFont = (font: string): void => {
    setLibrary((old) => old && { ...old, book: { ...old.book, font } })
    void saver.run(() => window.api.book.setFont(font))
  }

  // Saves first, so main sees which chapters still have no text; those follow the new language.
  const setBookLang = async (lang: string): Promise<void> => {
    const dir = languages.find((l) => l.code === lang)?.dir as Dir | undefined
    if (!book || !dir || lang === book.lang) return
    try {
      if (!(await saver.flush())) return
      const rewritten = await window.api.book.setLang(lang)
      setLibrary((old) => old && { ...old, book: { ...old.book, lang, dir } })
      if (chapter && rewritten.includes(chapter.id))
        await show({ ...book, lang, dir }, chapter.id, false)
    } catch (e) {
      setError(errorText(e))
    }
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
    // The navigator lists the open chapter's scenes as the editor has them.
    if (chapter) setScenes(chapter.id, scenesOf(doc))
  }

  const onWords = (id: number, count: number, doc: Node): void => {
    setWords(count)
    setCounted(doc)
    record(session.current, id, count)
    setSessionWords(net(session.current))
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
    flushSync(() => showTab('search', false))
    document.querySelector<HTMLInputElement>('.book-search')?.focus()
  }

  const inspectorOn = (tab: InspectorTab): boolean =>
    settings.inspector && settings.inspectorTab === tab

  // The manuscript again, with the caret where it was. A synopsis being typed is saved now.
  const showReferences = (page: RefPage): void => {
    setFind(null)
    setFocus(false)
    setRefPage(page)
    setView('reference')
  }

  const addReference = (kind: ReferenceKind): void => {
    const id = newReferenceId()
    const fresh: Reference = { id, kind, name: t.refKinds[kind].unnamed, aliases: [], links: [] }
    refs.change((file) => ({ ...file, references: [...file.references, fresh] }))
    showReferences({ kind, id })
  }

  const askRemoveReference = (id: string): void => {
    const gone = refs.file.references.find((each) => each.id === id)
    if (gone) {
      const { name, kind: type, links } = gone
      setConfirming({ kind: 'reference', id, name, type, links: links.length })
    }
  }

  const removeReference = async (id: string): Promise<void> => {
    const gone = refs.file.references.find((each) => each.id === id)
    if (!gone) return
    // Its notes close and save first: a note saved after the index would bring its file back.
    if (refPage.id === id) setRefPage({ kind: gone.kind })
    await notesSaver.flush()
    refs.change((file) => ({ ...file, references: file.references.filter((r) => r.id !== id) }))
  }

  const renamedReference = (id: string, name: string | null): void => {
    setRefRenaming(null)
    const trimmed = name?.trim()
    if (!trimmed) return
    refs.change((file) => ({
      ...file,
      references: file.references.map((each) =>
        each.id === id ? { ...each, name: trimmed } : each
      )
    }))
  }

  const showEditor = (): void => {
    flushSync(() => {
      setView('editor')
      setCardEdit(null)
    })
    void planSaver.flush()
    editor?.commands.focus()
  }

  // The corkboard, with the open chapter's card selected, or `id`'s.
  const showCorkboard = (id = chapter?.id): void => {
    if (!book) return
    setFind(null)
    setSelected(id ?? book.chapters[0])
    setView('corkboard')
  }

  // Final Preview is the Compile Studio's Preview tab.
  const showCompile = (preview = false): void => {
    if (!book) return
    setFind(null)
    setFocus(false)
    setPreview((n) => (preview ? n + 1 : 0))
    setView('compile')
  }

  // Opens a chapter in the manuscript, from anywhere: the corkboard too.
  const goTo = (id: unknown): void => {
    if (typeof id === 'string') return void (scenePlace(id) && openPlace(placeOf(id)))
    if (!book || typeof id !== 'number' || !book.chapters.includes(id)) return
    if (id !== chapter?.id) {
      setView('editor')
      void swap(() => show(book, id))
    } else showEditor()
  }

  // The chapter a command acts on: the one a context menu names, else the selected card on the
  // corkboard, else the open chapter.
  const current = view === 'corkboard' ? selected : chapter?.id
  const target = (id: unknown): number | undefined =>
    typeof id === 'number' ? (book?.chapters.includes(id) ? id : undefined) : current

  // On the corkboard the card's title is edited, as the synopsis is.
  const editCard = (id: unknown, field: CardField): void => {
    const which = target(id)
    if (!book || which === undefined || (field === 'synopsis' && planError)) return
    setFocus(false)
    showCorkboard(which)
    setCardEdit({ id: which, field })
  }

  const startRename = (id: unknown): void => {
    const which = target(id)
    if (!book || which === undefined) return
    if (view === 'corkboard') return editCard(which, 'title')
    setFocus(false)
    setBinderOpen(true)
    if (which === chapter?.id) setRenaming(String(which))
    else void swap(() => show(book, which, false)).then(() => setRenaming(String(which)))
  }

  const moveChapter = (id: unknown, offset: -1 | 1): void => {
    const which = target(id)
    if (!book || which === undefined) return
    const to = book.chapters.indexOf(which) + offset
    if (to >= 0 && to < book.chapters.length) move(book, which, offset)
  }

  // Runs `run` on chapter `id`'s editor, opening the chapter first if it is not open.
  const withChapter = (id: number, run: (editor: TipTap) => void): void => {
    if (!book?.chapters.includes(id)) return
    setFocus(false)
    if (view !== 'editor') setView('editor')
    if (id === chapter?.id && editor) return run(editor)
    pending.current = run
    void swap(async () => {
      try {
        // No autofocus: it would put the caret at the start after `run` has placed it.
        await show(book, id, false)
      } catch (e) {
        pending.current = null
        throw e
      }
    })
  }

  // A scene command changes the text, so it waits like typing does for a locked chapter.
  const editScene = (id: number, make: (state: TipTap['state']) => Transaction | null): void =>
    withChapter(id, (editor) => {
      if (!editor.isEditable) return
      const tr = make(editor.state)
      if (tr) editor.view.dispatch(tr)
    })

  // The scene a command names ("chapter:scene"), else the one the caret is in.
  const scenePlace = (arg: unknown): Required<Place> | undefined => {
    const place =
      typeof arg === 'string' ? placeOf(arg) : chapter && { id: chapter.id, scene: caret }
    if (!place?.scene || !library?.scenes[place.id]?.some((s) => s.id === place.scene)) return
    return place as Required<Place>
  }

  const openPlace = ({ id, scene }: Place): void => {
    if (narrow.matches) setBinderOpen(false)
    withChapter(id, (editor) => {
      const tr = scene ? goToScene(editor.state, scene) : null
      if (tr) editor.view.dispatch(tr)
      editor.commands.focus()
    })
  }

  // In chapter `id`, after scene `after` or the caret's, else at the end; its title is then typed.
  const newScene = (id: number, after?: string): void => {
    const scene = newSceneId()
    editScene(id, (state) => {
      const tr = addScene(
        state,
        scene,
        newSceneId(),
        after ?? sceneAt(state.doc, state.selection.from)?.id
      )
      if (tr) setRenaming((fresh.current = placeKey({ id, scene })))
      return tr
    })
  }

  const positionOf = ({ id, scene }: Required<Place>): ScenePosition | undefined =>
    scenePosition(library?.scenes[id] ?? [], scene)

  const sceneName = (place: Required<Place>): string => {
    const list = library?.scenes[place.id] ?? []
    const at = list.findIndex((s) => s.id === place.scene)
    return list[at]?.title || t.scene(at + 1)
  }

  const removeScene = (place: Required<Place>): void =>
    editScene(place.id, (state) => {
      const span = scenesOf(state.doc).find((s) => s.id === place.scene)
      if (!span) return null
      const words = countWords(state.doc.textBetween(span.pos, span.end, '\n', ' '))
      const links = refs.file.references.filter((each) =>
        each.links.some((link) => link.chapter === place.id && link.scene === place.scene)
      ).length
      // Nothing to lose: no question.
      if (words === 0 && links === 0) return deleteScene(state, place.scene)
      setConfirming({ kind: 'scene', place, words, links })
      return null
    })

  const confirmDelete = (): void => {
    const what = confirming
    // Closed first, so the focus is back where it was before the deletion moves it.
    flushSync(() => setConfirming(null))
    if (what?.kind === 'scene') {
      const { id, scene } = what.place
      editScene(id, (state) => deleteScene(state, scene))
    }
    if (what?.kind === 'reference') void removeReference(what.id)
  }

  // The title typed in the navigator; a new scene then gets the caret.
  const renamed = (place: Place, title: string | null): void => {
    const key = placeKey(place)
    if (renaming !== key) return
    setRenaming(null)
    if (!place.scene) {
      if (title !== null) rename(place.id, title)
      return
    }
    const { scene } = place
    editScene(place.id, (state) => {
      const old = scenesOf(state.doc).find((s) => s.id === scene)
      return old && title !== null && title !== old.title ? renameScene(state, scene, title) : null
    })
    if (fresh.current !== key) return
    fresh.current = ''
    openPlace(place)
  }

  // Every command the app can run now. A command with a value (from a submenu or a context menu)
  // checks that value itself.
  const at = chapterIndex - 1
  const moveAt = current === undefined ? -1 : (book?.chapters.indexOf(current) ?? -1)
  const last = (book?.chapters.length ?? 0) - 1
  const step = zooms.indexOf(zoom)
  const writable =
    editor !== null && chapter !== null && !chapter.locked && !conflict && view === 'editor'
  const caretAt = caret && chapter ? positionOf({ id: chapter.id, scene: caret }) : undefined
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
    // From a recent book's menu, on the welcome screen only.
    'file.removeRecent': {
      run: (folder) =>
        typeof folder === 'string' &&
        void window.api.book
          .removeRecent(folder)
          .then(refreshRecent)
          .catch((e) => setError(errorText(e))),
      enabled: !library
    },
    'file.deleteBook': {
      run: (folder) => typeof folder === 'string' && setDeleting(folder),
      enabled: !library
    },
    'file.close': { run: () => void goLibrary(), enabled: studio },
    'file.save': { run: () => void saver.flush(), enabled: studio },
    'file.import': { run: () => book && void chooseImport(book), enabled: studio },
    'file.exportPdf': { run: () => book && void exportPdf(book), enabled: studio },
    'file.exportDocx': { run: () => book && void exportDocx(book), enabled: studio },
    'file.exportEpub': { run: () => book && void exportEpub(book), enabled: studio },
    'edit.find': {
      run: () => setFind((n) => (n ?? 0) + 1),
      enabled: editor !== null && view === 'editor'
    },
    'edit.findInBook': { run: openSearch, enabled: studio },
    'view.editor': { run: showEditor, enabled: studio, checked: studio && view === 'editor' },
    'view.references': {
      run: () => (view === 'reference' ? showEditor() : showReferences(refPage)),
      enabled: studio,
      checked: studio && view === 'reference'
    },
    'reference.rename': {
      run: (arg) => {
        if (typeof arg !== 'string' || !refs.file.references.some((r) => r.id === arg)) return
        setBinderOpen(true)
        setRefRenaming(arg)
      },
      enabled: false
    },
    'reference.delete': {
      run: (arg) => typeof arg === 'string' && askRemoveReference(arg),
      enabled: false
    },
    'view.corkboard': {
      run: () => showCorkboard(),
      enabled: studio,
      checked: studio && view === 'corkboard'
    },
    'view.compile': {
      run: () => showCompile(),
      enabled: studio,
      checked: studio && view === 'compile'
    },
    'view.preview': { run: () => showCompile(true), enabled: studio },
    'view.binder': { run: () => setBinderOpen((on) => !on), enabled: studio, checked: binderOpen },
    'view.inspector': {
      run: () => {
        setFocus(false)
        changeSettings({ ...settings, inspector: !settings.inspector })
      },
      enabled: studio,
      checked: studio && settings.inspector
    },
    'view.notes': { run: () => showTab('notes'), enabled: studio, checked: inspectorOn('notes') },
    'view.outline': {
      run: () => showTab('outline'),
      enabled: studio,
      checked: inspectorOn('outline')
    },
    'view.statistics': {
      run: () => showTab('statistics'),
      enabled: studio,
      checked: inspectorOn('statistics')
    },
    'view.search': {
      run: () => showTab('search'),
      enabled: studio,
      checked: inspectorOn('search')
    },
    'view.snapshots': {
      run: () => showTab('snapshots'),
      enabled: studio,
      checked: inspectorOn('snapshots')
    },
    'view.typewriter': {
      run: () => changeSettings({ ...settings, typewriter: !settings.typewriter }),
      enabled: studio,
      checked: settings.typewriter
    },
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
    'book.newChapter': {
      run: () => book && void (view === 'corkboard' ? addCard(book) : addChapter(book)),
      enabled: studio
    },
    'book.newScene': {
      run: (arg) => {
        const place = typeof arg === 'string' ? scenePlace(arg) : undefined
        const id = typeof arg === 'number' ? arg : (place?.id ?? chapter?.id)
        if (id !== undefined) newScene(id, place?.scene)
      },
      enabled: writable
    },
    'scene.rename': {
      run: (arg) => {
        const place = scenePlace(arg)
        if (!place) return
        setFocus(false)
        setBinderOpen(true)
        withChapter(place.id, () => setRenaming(placeKey(place)))
      },
      enabled: writable && caret !== undefined
    },
    'scene.moveUp': {
      run: (arg) => {
        const place = scenePlace(arg)
        if (place) editScene(place.id, (state) => moveScene(state, place.scene, -1))
      },
      enabled: writable && (caretAt === 'last' || caretAt === 'middle')
    },
    'scene.moveDown': {
      run: (arg) => {
        const place = scenePlace(arg)
        if (place) editScene(place.id, (state) => moveScene(state, place.scene, 1))
      },
      enabled: writable && (caretAt === 'first' || caretAt === 'middle')
    },
    'scene.delete': {
      run: (arg) => {
        const place = scenePlace(arg)
        if (place) removeScene(place)
      },
      enabled: writable && caret !== undefined
    },
    'book.rename': { run: startRename, enabled: current !== undefined },
    'book.editSynopsis': {
      run: (id) => editCard(id, 'synopsis'),
      enabled: current !== undefined && !planError
    },
    'book.moveUp': { run: (id) => moveChapter(id, -1), enabled: moveAt > 0 },
    'book.moveDown': { run: (id) => moveChapter(id, 1), enabled: moveAt >= 0 && moveAt < last },
    'book.languageTypography': {
      run: () => {
        // The book's section is at the end of the dialog, below its fold. Rendered now, so it is
        // there to scroll to (a frame later it sometimes was not yet).
        flushSync(() => setSettingsOpen(true))
        document.getElementById('this-book')?.scrollIntoView()
      },
      enabled: studio
    },
    'book.rebuildIndex': {
      run: () => void rebuildIndex().catch((e) => setError(errorText(e))),
      enabled: studio
    },
    'navigate.previous': { run: () => goTo(book?.chapters[at - 1]), enabled: at > 0 },
    'navigate.next': { run: () => goTo(book?.chapters[at + 1]), enabled: at >= 0 && at < last },
    'navigate.first': { run: () => goTo(book?.chapters[0]), enabled: at > 0 },
    'navigate.last': { run: () => goTo(book?.chapters[last]), enabled: at >= 0 && at < last },
    'navigate.goto': { run: goTo, enabled: studio },
    'navigate.quickOpen': { run: () => setPalette('chapters'), enabled: studio },
    'navigate.manuscript': {
      run: () => {
        setFocus(false)
        showEditor()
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

  // Stable, so the editor reports itself once. A scene command waiting for it runs now.
  const onEditor = useCallback((value: TipTap | null) => {
    setEditor(() => value)
    const run = pending.current
    if (!value || !run) return
    pending.current = null
    run(value)
  }, [])

  const style = {
    '--font-ur': `'${fontOf('ur')}'`,
    '--font-en': `'${book?.font ?? fontOf('en')}'`,
    '--editor-size': `${settings.fontSize}px`,
    '--editor-line': settings.lineHeight,
    '--zoom': zoom,
    '--scene-label': JSON.stringify(t.sceneWord)
  } as React.CSSProperties

  return (
    <StringsContext.Provider value={t}>
      <div
        className={`app flex h-screen flex-col ${settings.typewriter ? 'typewriter' : ''}`}
        style={style}
        inert={busy}
      >
        <Titlebar
          uiLang={settings.uiLang}
          focus={focus && !!library && !!book}
          onExitFocus={() => setFocus(false)}
          studio={
            library && book
              ? {
                  title: book.title,
                  chapterTitle:
                    view === 'corkboard'
                      ? t.corkboard
                      : caret && chapter
                        ? `${chapterName} › ${sceneName({ id: chapter.id, scene: caret })}`
                        : chapterName,
                  binderOpen,
                  corkboard: view === 'corkboard',
                  onCorkboard: () => (view === 'corkboard' ? showEditor() : showCorkboard()),
                  inspectorOpen: settings.inspector,
                  onLibrary: goLibrary,
                  onBinder: () => setBinderOpen((open) => !open),
                  onInspector: () =>
                    changeSettings({ ...settings, inspector: !settings.inspector }),
                  onExport: () => setExportOpen(true),
                  onFocus: () => setFocus(true),
                  onSettings: () => setSettingsOpen(true)
                }
              : undefined
          }
        />
        {!library && (
          <Welcome
            uiLang={settings.uiLang}
            recent={settings.recent}
            error={error}
            // An Urdu book in the default font; both can change in Settings once it is open.
            onCreate={(title) =>
              openWith(() => window.api.book.create('ur', title, englishFonts[0]))
            }
            onOpen={() => openWith(window.api.book.open)}
            onOpenRecent={(folder) => openWith(() => window.api.book.openRecent(folder))}
            deleting={deleting}
            onDeleteClose={() => setDeleting(null)}
            onTrash={async (folder) => {
              await window.api.book.trash(folder)
              setDeleting(null)
              await refreshRecent()
            }}
            onUiLang={(uiLang) => changeSettings({ ...settings, uiLang })}
            onSettings={() => setSettingsOpen(true)}
          />
        )}
        {library && book && (
          <div className={`flex min-h-0 flex-1 flex-col ${focus ? 'focus-mode' : ''}`}>
            <div className="relative flex min-h-0 flex-1">
              {binderOpen && !focus && (
                <Navigator
                  chapters={book.chapters}
                  titles={library.titles}
                  scenes={library.scenes}
                  active={chapter ? { id: chapter.id, scene: caret } : undefined}
                  renaming={renaming}
                  onRenamed={renamed}
                  onOpen={openPlace}
                  onStartRename={(place) =>
                    place.scene
                      ? runCommand(actions, 'scene.rename', placeKey(place))
                      : startRename(place.id)
                  }
                  onMove={(place, offset) =>
                    place.scene
                      ? runCommand(
                          actions,
                          offset < 0 ? 'scene.moveUp' : 'scene.moveDown',
                          placeKey(place)
                        )
                      : moveChapter(place.id, offset)
                  }
                  onAddChapter={() => addChapter(book)}
                  onAddScene={(id) => newScene(id)}
                  onMenu={(place, at, keyboard) =>
                    void (place.scene
                      ? contextMenu(
                          'scene',
                          placeKey(place),
                          at,
                          keyboard,
                          undefined,
                          positionOf(place as Required<Place>)
                        )
                      : contextMenu('chapter', place.id, at, keyboard))
                  }
                  references={
                    <ReferenceTree
                      references={refs.file.references}
                      page={view === 'reference' ? refPage : null}
                      renaming={refRenaming}
                      onPage={showReferences}
                      onAdd={addReference}
                      onStartRename={setRefRenaming}
                      onRenamed={renamedReference}
                      onMenu={(id, at, keyboard) => void contextMenu('reference', id, at, keyboard)}
                    />
                  }
                  onPreview={() => showCompile(true)}
                  width={binderWidth}
                  onWidth={setBinderWidth}
                />
              )}
              <main
                className="flex min-w-0 flex-1 flex-col"
                style={
                  {
                    '--binder': `${binderWidth}px`,
                    '--inspector': `${settings.inspectorWidth}px`
                  } as React.CSSProperties
                }
              >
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
                {view === 'compile' && (
                  <CompileStudio
                    book={book}
                    preview={preview}
                    titles={library.titles}
                    readTexts={async () => {
                      await saver.flush()
                      return chapterTexts(book)
                    }}
                    onExport={(kind, file) =>
                      ({ pdf: exportPdf, docx: exportDocx, epub: exportEpub })[kind](book, file)
                    }
                    onBack={showEditor}
                  />
                )}
                {view === 'reference' && (
                  <References
                    page={refPage}
                    refs={refs}
                    book={book}
                    outline={{
                      chapters: book.chapters,
                      titles: library.titles,
                      scenes: library.scenes
                    }}
                    notesSaver={notesSaver}
                    onPage={setRefPage}
                    onAdd={addReference}
                    onDelete={askRemoveReference}
                    onOpen={openPlace}
                    onBack={showEditor}
                  />
                )}
                {view === 'corkboard' && (
                  <Corkboard
                    chapters={book.chapters}
                    titles={library.titles}
                    scenes={library.scenes}
                    plans={plans}
                    planError={planError}
                    openId={chapter?.id}
                    openWords={words}
                    load={loadStats}
                    selected={selected}
                    onSelect={setSelected}
                    onOpen={goTo}
                    onAdd={() => void addCard(book)}
                    editing={cardEdit}
                    onEdit={(id, field) => {
                      setCardEdit(field && { id, field })
                      if (!field) void planSaver.flush()
                    }}
                    onRename={rename}
                    onSynopsis={(id, synopsis) => changePlan(id, { synopsis }, false)}
                    onStatus={(id, status: ChapterStatus | null) =>
                      changePlan(id, { status }, true)
                    }
                    save={planSave}
                    conflict={planConflict}
                    onReload={() => void loadPlan()}
                    onKeepMine={keepMyPlans}
                    onMove={reorder}
                    onMoveBy={moveChapter}
                    focus={cardFocus}
                  />
                )}
                {chapter && (
                  <div hidden={view !== 'editor'} className="flex min-h-0 flex-1 flex-col">
                    <Editor
                      key={chapter.key}
                      lang={chapter.lang}
                      dir={chapter.dir}
                      content={chapter.content}
                      readOnly={chapter.locked || conflict}
                      autofocus={chapter.autofocus}
                      onChange={onChange}
                      onWords={(count, doc) => onWords(chapter.id, count, doc)}
                      focus={focus}
                      onEditor={onEditor}
                      onFormat={setFormat}
                      onContextMenu={(x, y) =>
                        void contextMenu('editor', undefined, new DOMRect(x, y, 0, 0))
                      }
                      find={find}
                      onCloseFind={() => setFind(null)}
                    />
                  </div>
                )}
                {!focus && statusBar && (
                  <StatusBar
                    save={conflict ? 'failed' : saveState}
                    index={chapterIndex}
                    count={book.chapters.length}
                    words={words}
                    scene={
                      caret && chapter
                        ? {
                            name: sceneName({ id: chapter.id, scene: caret }),
                            words: sceneWords
                          }
                        : undefined
                    }
                    session={sessionWords}
                    goal={settings.sessionGoal}
                    onSession={() => showTab('statistics', false)}
                    zoom={zoom}
                    onZoom={setZoom}
                  />
                )}
              </main>
              {settings.inspector && !focus && (
                <Inspector
                  tab={settings.inspectorTab}
                  onTab={(inspectorTab) => changeSettings({ ...settings, inspectorTab })}
                  width={settings.inspectorWidth}
                  onWidth={setInspectorWidth}
                  pinned={
                    pinned === null
                      ? null
                      : library.titles[pinned] || t.chapter(book.chapters.indexOf(pinned) + 1)
                  }
                  onPin={() => setPinned((old) => (old === null ? (chapter?.id ?? null) : null))}
                  onClose={() => changeSettings({ ...settings, inspector: false })}
                >
                  {settings.inspectorTab === 'notes' && chapter && (
                    <Notes
                      book={book}
                      chapterId={pinned ?? chapter.id}
                      chapterName={
                        library.titles[pinned ?? chapter.id] ||
                        t.chapter(book.chapters.indexOf(pinned ?? chapter.id) + 1)
                      }
                      saver={notesSaver}
                      save={notesSave}
                    />
                  )}
                  {settings.inspectorTab === 'outline' && editor && (
                    <Outline key={chapter?.key} editor={editor} />
                  )}
                  {settings.inspectorTab === 'statistics' && (
                    <Statistics
                      editor={editor}
                      chapters={book.chapters}
                      titles={library.titles}
                      scenes={library.scenes}
                      openId={chapter?.id}
                      load={loadStats}
                      session={sessionWords}
                      goal={settings.sessionGoal}
                      onGoal={(sessionGoal) => changeSettings({ ...settings, sessionGoal })}
                      onOpen={(id, scene) => (scene ? openPlace({ id, scene }) : goTo(id))}
                    />
                  )}
                  {/* Stays mounted, so a search and its results survive a look at another tab. */}
                  <div
                    hidden={settings.inspectorTab !== 'search'}
                    className="flex min-h-0 flex-1 flex-col"
                  >
                    <Search
                      key={openCount}
                      chapters={book.chapters}
                      titles={library.titles}
                      scenes={library.scenes}
                      search={search}
                      rebuild={rebuildIndex}
                      onOpen={(id, scene) =>
                        scene ? openPlace({ id, scene }) : swap(() => show(book, id))
                      }
                      preview={(query, options, by) => previewReplace(book, query, options, by)}
                      apply={() => applyReplace(book)}
                      readOnly={conflict}
                    />
                  </div>
                  {settings.inspectorTab === 'snapshots' && chapter && (
                    <Snapshots
                      key={chapter.id}
                      chapterId={chapter.id}
                      chapterName={chapterName}
                      revision={chapter.key}
                      prepare={saveForSnapshot}
                      restore={(snapshot, mtime) =>
                        restoreSnapshot(book, chapter.id, snapshot, mtime)
                      }
                      readOnly={conflict}
                    />
                  )}
                  {settings.inspectorTab === 'references' && chapter && (
                    <Links
                      refs={refs}
                      chapter={chapter.id}
                      scene={caret}
                      chapterName={chapterName}
                      sceneName={caret ? sceneName({ id: chapter.id, scene: caret }) : undefined}
                      onShow={showReferences}
                    />
                  )}
                </Inspector>
              )}
            </div>
          </div>
        )}
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
        <Menus />
        <Palette
          mode={palette}
          actions={actions}
          choices={choices}
          uiLang={settings.uiLang}
          chapters={(book?.chapters ?? []).map((id, index) => ({
            id,
            title: library?.titles[id] || t.chapter(index + 1),
            words: id === chapter?.id ? words : undefined
          }))}
          wordsOf={(id) => statsCache.current.get(id)?.stats.words}
          recent={recentChapters}
          onOpenChapter={goTo}
          onClose={() => setPalette(null)}
        />
        <Confirm
          open={confirming !== null}
          title={confirming?.kind === 'reference' ? t.deleteRefTitle : t.deleteSceneTitle}
          name={
            confirming?.kind === 'scene'
              ? sceneName(confirming.place)
              : confirming?.kind === 'reference'
                ? confirming.name
                : ''
          }
          detail={
            confirming?.kind === 'scene'
              ? library?.titles[confirming.place.id] ||
                t.chapter((book?.chapters.indexOf(confirming.place.id) ?? 0) + 1)
              : confirming?.kind === 'reference'
                ? t.refKinds[confirming.type].one
                : undefined
          }
          confirm={t.confirmDelete}
          onConfirm={confirmDelete}
          onCancel={() => setConfirming(null)}
        >
          {confirming?.kind === 'scene' && (
            <>
              <p>{t.deleteSceneExplain(confirming.words, confirming.links)}</p>
              <p className="text-ink-muted">{t.deleteSceneRestore}</p>
            </>
          )}
          {confirming?.kind === 'reference' && <p>{t.deleteRefExplain(confirming.links)}</p>}
        </Confirm>
        <Settings
          open={settingsOpen}
          settings={settings}
          book={library ? book : undefined}
          fonts={englishFonts}
          onBookLang={(lang) => void setBookLang(lang)}
          onBookFont={setFont}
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
            onCompile={() => showCompile()}
            onClose={() => setExportOpen(false)}
          />
        )}
        {book && library && (
          <ImportDialog
            items={importing}
            titles={book.chapters.map((id) => library.titles[id] ?? '')}
            onImport={(chapters) => runImport(book, chapters)}
            onClose={() => setImporting(null)}
          />
        )}
        {/* Shown only when printing (see main.css). */}
        <div ref={printView} className="print-view" />
        <div ref={composeHost} className="compose-host" aria-hidden="true" />
      </div>
    </StringsContext.Provider>
  )
}

export default App
