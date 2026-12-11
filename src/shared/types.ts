export type Dir = 'ltr' | 'rtl'

// book.json
export interface Book {
  formatVersion: 1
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
}

export interface Api {
  book: {
    // The book named on the command line, if any.
    startup: () => Promise<OpenedBook | null>
    // null = the user cancelled the dialog.
    create: (lang: string) => Promise<OpenedBook | null>
    open: () => Promise<OpenedBook | null>
    readChapter: (id: number) => Promise<string>
    // `keepOriginal` first copies the file to `<name>.orig`, once.
    writeChapter: (id: number, text: string, keepOriginal: boolean) => Promise<void>
    renameChapter: (id: number, title: string) => Promise<void>
    // Returns the new chapter's id.
    addChapter: () => Promise<number>
    setChapters: (ids: number[]) => Promise<void>
    setFont: (font: string) => Promise<void>
  }
}
