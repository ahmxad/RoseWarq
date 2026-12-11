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
  // Raw Markdown of the first chapter.
  text: string
}

export interface Api {
  book: {
    // null = the user cancelled the dialog.
    create: (lang: string) => Promise<OpenedBook | null>
    open: () => Promise<OpenedBook | null>
    writeChapter: (id: number, text: string, font: string, keepOriginal: boolean) => Promise<void>
  }
}
