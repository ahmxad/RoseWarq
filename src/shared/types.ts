import type { CommandId, CommandMessage, Group } from './commands'
import type { CompileFile, Preset } from './compile'
import type { ChapterPlan, PlanFile } from './plan'
import type { ReferenceFile } from './references'
import type { Settings, UiLang } from './settings'

export type Dir = 'ltr' | 'rtl'

// book.json
export interface Book {
  // 2 once a chapter has scenes.
  formatVersion: 1 | 2
  title: string
  lang: string
  dir: Dir
  // The English font; Urdu has only one bundled font.
  font: string
  chapters: number[]
}

export interface OpenedBook {
  book: Book
  // Chapter titles by id; '' when a chapter has none.
  titles: Record<number, string>
  // Each chapter's scenes in order; [] for a plain chapter.
  scenes: Record<number, SceneInfo[]>
}

// What a note is about: the book, a chapter by id, or a reference ('ref:<id>').
export type NoteTarget = 'book' | number | `ref:${string}`

// A scene as the navigator lists it; '' title = "Scene N".
export interface SceneInfo {
  id: string
  title: string
}

// A book from the recent list; `broken` when its book.json cannot be read.
export type RecentBook =
  | { folder: string; title: string; lang: string; broken?: undefined }
  | { folder: string; broken: true }

export interface ChapterFile {
  text: string
  // The file's modification time, to notice changes made by other programs.
  mtime: number
}

// A saved copy of a chapter file (.rosewarq/snapshots/<chapter>/<id>.md and .json).
export interface Snapshot {
  id: string
  // When it was taken, as an ISO time in UTC.
  created: string
  // The writer's label; '' for none.
  title: string
  // Taken by the writer, before a Replace All, or before a restore.
  reason: 'manual' | 'replace' | 'restore'
  // Replace All: the operation's id, shared by its snapshots, and how many chapters it changed.
  operation?: string
  chapters?: number
  // Restore: the id of the snapshot that was restored.
  restored?: string
  // Size of the chapter file.
  bytes: number
  // Its metadata is missing or unreadable, or the text no longer matches it; the text is kept.
  damaged?: true
}

// A file picked for import: its name and text, or why it cannot be imported. Never its path.
export type ImportSource =
  | { name: string; format: 'md' | 'txt'; text: string; error?: undefined }
  | { name: string; error: string }

export interface SearchResult {
  // Chapter id.
  id: number
  // The scene of the first match, in a chapter with scenes.
  scene?: string
  // A few original words around the first match.
  snippet: string
}

export interface SearchResults {
  results: SearchResult[]
  // Chapters that could not be read, so were not searched.
  skipped: number
}

// A submenu of values (recent books, themes, fonts, chapters); `current` is checked.
export interface MenuChoice {
  items: { value: string | number; label: string }[]
  current?: string | number
}

// What the renderer tells main, so the menu shows what can be done now.
export interface MenuState {
  uiLang: UiLang
  enabled: CommandId[]
  checked: CommandId[]
  canUndo: boolean
  canRedo: boolean
  choices: Partial<
    Record<'file.openRecent' | 'view.theme' | 'format.font' | 'navigate.goto', MenuChoice>
  >
}

// One item of a menu the page draws (Windows and Linux): main's menu as plain data. `label` keeps
// its `&` before an access key; `keys` is written as in the command list ("Mod+S").
export interface MenuNode {
  label: string
  type?: 'separator' | 'checkbox' | 'radio'
  enabled: boolean
  checked?: boolean
  keys?: string
  // Destroys something (Delete Book).
  danger?: true
  submenu?: MenuNode[]
}

export type ExportKind = 'pdf' | 'docx' | 'epub'

// Where a scene is among its chapter's scenes.
export type ScenePosition = 'first' | 'last' | 'only' | 'middle'

export interface Api {
  book: {
    // The book named on the command line, if any.
    startup: () => Promise<OpenedBook | null>
    // null = the user cancelled the dialog.
    // An empty title gives the folder's name.
    create: (lang: string, title: string, font: string) => Promise<OpenedBook | null>
    open: () => Promise<OpenedBook | null>
    // Only a folder from the recent books list.
    openRecent: (folder: string) => Promise<OpenedBook>
    recentInfo: () => Promise<RecentBook[]>
    // Only a folder from the recent books list. Drops the entry; the book's files stay.
    removeRecent: (folder: string) => Promise<void>
    // Moves that recent book's whole folder to the system Trash, then drops its entry.
    trash: (folder: string) => Promise<void>
    readChapter: (id: number) => Promise<ChapterFile>
    // `keepOriginal` first copies the file to `<name>.orig`, once. `mtime` (from the last read or
    // write) makes them fail if another program changed the file; they return the new mtime.
    writeChapter: (
      id: number,
      text: string,
      keepOriginal: boolean,
      mtime?: number
    ) => Promise<number>
    renameChapter: (id: number, title: string, mtime?: number) => Promise<number>
    // Returns the new chapter's id.
    addChapter: () => Promise<number>
    // `expected`: the order the page showed; fails if book.json has another one now.
    setChapters: (ids: number[], expected?: number[]) => Promise<void>
    setFont: (font: string) => Promise<void>
    // Returns the chapters that had no text and now follow the new language.
    setLang: (lang: string) => Promise<number[]>
    // Book notes ('book'), a chapter's notes, or a reference's ('ref:<id>'); null when none were
    // written yet.
    readNote: (target: NoteTarget) => Promise<ChapterFile | null>
    // `mtime` null: the note must not exist yet. Returns the new mtime.
    writeNote: (target: NoteTarget, text: string, mtime?: number | null) => Promise<number>
    // Rewrites several chapters at once, or none if any changed since `mtime` or a write fails.
    // Snapshots each chapter first, so Replace All can be undone chapter by chapter.
    replaceChapters: (changes: { id: number; text: string; mtime: number }[]) => Promise<void>
    // A chapter's snapshots, newest first.
    listSnapshots: (chapter: number) => Promise<Snapshot[]>
    // `intact` is false when its metadata is missing or no longer matches the text.
    readSnapshot: (chapter: number, id: string) => Promise<{ text: string; intact: boolean }>
    // Snapshots the chapter file as saved now.
    createSnapshot: (chapter: number, title: string) => Promise<Snapshot>
    // Snapshots the current file, then writes the snapshot's text; `mtime` is the time of the file
    // the writer compared with. Returns the new mtime.
    restoreSnapshot: (chapter: number, id: string, mtime: number) => Promise<number>
    removeSnapshot: (chapter: number, id: string) => Promise<void>
    // Adds chapter files after the book's chapters; returns their new ids. All or none.
    importChapters: (texts: string[]) => Promise<number[]>
    // Synopsis and status of the chapters that have them (.rosewarq/planning.json).
    readPlan: () => Promise<PlanFile>
    // Sets one chapter's plan. `mtime` from the last read or write (null: no file yet) makes it fail
    // if another program changed the file. Returns the new mtime.
    writePlan: (id: number, plan: ChapterPlan, mtime?: number | null) => Promise<number>
    // .rosewarq/compile.json; null for both when there is none yet. Throws for a damaged or newer
    // file, which is then never written.
    readCompile: () => Promise<{ file: CompileFile | null; mtime: number | null }>
    // `mtime` from the last read or write (null: no file yet) makes it fail if another program
    // changed the file. Returns the new mtime.
    writeCompile: (file: CompileFile, mtime: number | null) => Promise<number>
    // Writes the default settings over any file, a damaged one too. Returns the new mtime.
    resetCompile: () => Promise<number>
    // notes/references.json; null for both when there is none yet. Throws for a damaged or newer
    // file, which is then never written.
    readReferences: () => Promise<{ file: ReferenceFile | null; mtime: number | null }>
    // Same check as writeCompile; also removes the notes of references no longer listed.
    writeReferences: (file: ReferenceFile, mtime: number | null) => Promise<number>
  }
  // The writer's presets, for every book. Each change returns the whole list.
  compile: {
    presets: () => Promise<Preset[]>
    // Replaces the preset with the same name.
    savePreset: (preset: Preset) => Promise<Preset[]>
    removePreset: (name: string) => Promise<Preset[]>
    // Asks for a preset file and adds it; null when cancelled.
    importPreset: () => Promise<Preset[] | null>
    // Asks where to save it; false when cancelled.
    exportPreset: (preset: Preset) => Promise<boolean>
  }
  import: {
    // Asks for Markdown and text files and reads them; [] when cancelled.
    choose: () => Promise<ImportSource[]>
  }
  export: {
    // Asks where to save; false = cancelled.
    choose: (title: string, kind: ExportKind) => Promise<boolean>
    // Prints the current page to the chosen PDF file.
    pdf: () => Promise<void>
    // Writes a built .docx file to the chosen file.
    docx: (data: Uint8Array) => Promise<void>
    // Writes a built .epub file to the chosen file.
    epub: (data: Uint8Array) => Promise<void>
  }
  search: {
    // The best matching chapters, at most 50; every word must match a word or word start.
    query: (text: string) => Promise<SearchResults>
    // Builds the index again from the chapter files.
    rebuild: () => Promise<void>
  }
  menu: {
    // Rebuilds the menu bar when anything in it changed.
    setState: (state: MenuState) => Promise<void>
    // A context menu for the text, or for the chapter `id` in the navigator; or, for a title bar
    // button, a group of the menu bar ('all' for every group); at x, y in the page. macOS shows
    // it natively (undefined); elsewhere the page draws the nodes and sends a pick to `click`.
    popup: {
      (
        kind: 'editor' | 'chapter',
        id: number | undefined,
        x: number,
        y: number
      ): Promise<MenuNode[] | undefined>
      (kind: 'bar', group: Group | 'all', x: number, y: number): Promise<MenuNode[] | undefined>
      // The actions for a book of the recent list, under its button at x, y.
      (kind: 'recent', folder: string, x: number, y: number): Promise<MenuNode[] | undefined>
      // A scene ("chapter:scene", `at` where it is in its chapter) or a reference (its id) in the
      // navigator.
      (
        kind: 'scene' | 'reference',
        id: string,
        x: number,
        y: number,
        at?: ScenePosition
      ): Promise<MenuNode[] | undefined>
    }
    // Runs the item at `path` (indices into the nodes and their submenus) of the last popup.
    click: (path: number[]) => Promise<void>
    // Calls `run` for each menu command; returns the function that stops it.
    onCommand: (run: (message: CommandMessage) => void) => () => void
  }
  settings: {
    get: () => Promise<Settings>
    // Saves theme and sizes; main keeps its own recent books.
    set: (settings: Settings) => Promise<Settings>
  }
}
