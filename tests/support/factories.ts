// Test books written straight to disk, the way a user's existing books look, without the code
// under test. Small and readable; big books come from generateBook().
import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'
import { frontMatter } from '../../src/shared/frontMatter'
import type { Book, Dir } from '../../src/shared/types'

export interface TestChapter {
  title?: string
  body?: string
  lang?: string
  dir?: Dir
}

export const urdu = 'یہ ایک چھوٹا سا گاؤں تھا، جہاں لوگ صبح سویرے اٹھتے تھے۔'
export const english = 'The village was small, and everyone knew the way to the river.'
// An Urdu chapter body with an English paragraph that carries its own marker.
export const mixed = `${urdu}\n\n<!-- rw lang=en dir=ltr -->\n${english}\n`

export const chapterFile = (id: number): string =>
  join('chapters', `${String(id).padStart(4, '0')}.md`)

export async function createTestBook(
  root: string,
  {
    lang = 'ur',
    title = 'کتاب',
    chapters = [{}]
  }: { lang?: string; title?: string; chapters?: TestChapter[] } = {}
): Promise<Book> {
  const dir: Dir = lang === 'ur' ? 'rtl' : 'ltr'
  const book: Book = {
    formatVersion: 1,
    title,
    lang,
    dir,
    font: 'Lora Variable',
    chapters: chapters.map((_, i) => i + 1)
  }
  await mkdir(join(root, 'chapters'), { recursive: true })
  for (const [i, chapter] of chapters.entries()) {
    const head = frontMatter(
      chapter.title ?? `باب ${i + 1}`,
      chapter.lang ?? lang,
      chapter.dir ?? dir
    )
    await writeFile(join(root, chapterFile(i + 1)), head + (chapter.body ?? urdu) + '\n')
  }
  await writeFile(join(root, 'book.json'), JSON.stringify(book, null, 2) + '\n')
  return book
}
