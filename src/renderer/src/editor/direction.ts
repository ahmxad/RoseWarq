import { Extension, type Editor } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import languages from '../../../shared/languages.json'
import type { Dir } from '../../../shared/types'

// Digits, punctuation and tatweel are not strong, so they never decide a direction.
export function firstStrongDir(text: string): Dir | null {
  const letter = /(?!ـ)\p{L}/u.exec(text)
  if (!letter) return null
  return /\p{Script=Arabic}/u.test(letter[0]) ? 'rtl' : 'ltr'
}

// The book language if it is written that way, otherwise the first language that is.
export function langFor(dir: Dir, bookLang: string): string {
  const book = languages.find((l) => l.code === bookLang && l.dir === dir)
  return (book ?? languages.find((l) => l.dir === dir))?.code ?? bookLang
}

// TipTap's `textDirection` gives the `dir` attribute, the book default, inheritance on Enter and
// `setTextDirection`. Missing, and added here: `lang`, and detection from the first strong letter.
// `dirSet`: null = not decided yet, 'auto' = detected, 'manual' = chosen by the user.
// A loader of saved text must set `dirSet` on non-empty paragraphs, or they are detected again.
export const ParagraphDirection = Extension.create<{ bookLang: string }>({
  name: 'paragraphDirection',

  addOptions() {
    return { bookLang: 'ur' }
  },

  addGlobalAttributes() {
    const { bookLang } = this.options
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lang: {
            default: bookLang,
            parseHTML: (element: HTMLElement) => {
              const lang = element.getAttribute('lang')
              return languages.some((l) => l.code === lang) ? lang : bookLang
            }
          },
          // Not copied to the new paragraph on Enter, so it can be detected again.
          dirSet: { default: null, keepOnSplit: false }
        }
      }
    ]
  },

  addProseMirrorPlugins() {
    const { bookLang } = this.options
    return [
      new Plugin({
        appendTransaction: (transactions, _oldState, state) => {
          if (!transactions.some((t) => t.docChanged)) return null
          // shortcut: walks the whole chapter on each edit, limit to changed ranges if typing lags
          const tr = state.tr
          state.doc.descendants((node, pos) => {
            if (!node.isTextblock) return true
            const { dirSet } = node.attrs
            if (dirSet === 'auto' && node.content.size === 0) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, dirSet: null })
            } else if (dirSet === null) {
              const dir = firstStrongDir(node.textContent)
              if (dir) {
                const lang = langFor(dir, bookLang)
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, dir, lang, dirSet: 'auto' })
              }
            }
            return false
          })
          return tr.docChanged ? tr : null
        }
      })
    ]
  }
})

// The user's choice; detection never changes it afterwards.
export function setDirection(editor: Editor, bookLang: string, dir: Dir): void {
  const attrs = { lang: langFor(dir, bookLang), dirSet: 'manual' }
  editor
    .chain()
    .focus()
    .setTextDirection(dir)
    .updateAttributes('paragraph', attrs)
    .updateAttributes('heading', attrs)
    .run()
}

export const toggleDirection = (editor: Editor, bookLang: string): void =>
  setDirection(
    editor,
    bookLang,
    editor.state.selection.$from.parent.attrs.dir === 'rtl' ? 'ltr' : 'rtl'
  )
