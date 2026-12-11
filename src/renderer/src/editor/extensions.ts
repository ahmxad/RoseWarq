import type { Extensions } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { ParagraphDirection } from './direction'

// The book's schema, shared by the editor and the PDF so that they cannot differ.
export const bookExtensions = (lang: string): Extensions => [
  // Not needed for books.
  StarterKit.configure({ code: false, codeBlock: false, link: false }),
  ParagraphDirection.configure({ bookLang: lang })
]
