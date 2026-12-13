import { type Extensions, extensions, getSchema } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import type { Dir } from '../../../shared/types'
import { ParagraphDirection } from './direction'
import { Scene } from './scenes'

// The book's schema, shared by the editor and the PDF so that they cannot differ.
export const bookExtensions = (lang: string): Extensions => [
  // Not needed for books.
  StarterKit.configure({ code: false, codeBlock: false, link: false }),
  ParagraphDirection.configure({ bookLang: lang }),
  Scene
]

const schemas = new Map<string, Schema>()

// The editor's schema, with the `dir` attribute the editor adds, for documents read outside it.
export function bookSchema(lang: string, dir: Dir): Schema {
  const key = `${lang},${dir}`
  if (!schemas.has(key)) {
    schemas.set(
      key,
      getSchema([...bookExtensions(lang), extensions.TextDirection.configure({ direction: dir })])
    )
  }
  return schemas.get(key)!
}
