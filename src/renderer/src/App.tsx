import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { useEffect, useRef, useState } from 'react'
import languages from '../../shared/languages.json'
import type { OpenedBook } from '../../shared/types'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from './book/markdown'
import Editor from './editor/Editor'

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
  title: string
  meta: ChapterMeta
  content: JSONContent
  // Saving would drop part of the file; read-only until the user accepts that.
  lossy: boolean
  locked: boolean
}

function App(): React.JSX.Element {
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [font, setFont] = useState<string>(fontOf('en'))
  const [newLang, setNewLang] = useState('ur')
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  // The latest edited document; null until the first edit.
  const edited = useRef<Node | null>(null)

  const load = async (request: () => Promise<OpenedBook | null>): Promise<void> => {
    if (dirty && !window.confirm('Discard the unsaved changes?')) return
    setError('')
    let opened: OpenedBook | null
    try {
      opened = await request()
    } catch (e) {
      setError(message(e))
      return
    }
    if (!opened) return
    const { book, text } = opened
    edited.current = null
    setDirty(false)
    try {
      const { meta, doc } = fromMarkdown(text, book)
      const lossy = !isLossless(text, book)
      setFont(book.font)
      setChapter((old) => ({
        key: (old?.key ?? 0) + 1,
        id: book.chapters[0],
        title: book.title,
        meta,
        content: doc,
        lossy,
        locked: lossy
      }))
    } catch (e) {
      // The main process has already moved to this book, so the old text must not stay on screen.
      setChapter(null)
      setError(message(e))
    }
  }

  const save = async (): Promise<void> => {
    if (!chapter || chapter.locked) return
    const doc = edited.current
    try {
      const text = toMarkdown(doc?.toJSON() ?? chapter.content, chapter.meta)
      await window.api.book.writeChapter(chapter.id, text, font, chapter.lossy)
      setError('')
      // Typing during the write leaves the chapter unsaved.
      if (edited.current === doc) setDirty(false)
    } catch (e) {
      setError(`Not saved: ${message(e)}`)
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // `code` is the physical key, so this also works with an Urdu keyboard layout.
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (!dirty) return
    const block = (event: BeforeUnloadEvent): void => event.preventDefault()
    window.addEventListener('beforeunload', block)
    return () => window.removeEventListener('beforeunload', block)
  }, [dirty])

  const style = {
    '--font-ur': `'${fontOf('ur')}'`,
    '--font-en': `'${font}'`
  } as React.CSSProperties

  return (
    <main className="mx-auto max-w-3xl p-6" style={style}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <select
          className={button}
          aria-label="New book language"
          value={newLang}
          onChange={(e) => setNewLang(e.target.value)}
        >
          {languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={button}
          onClick={() => load(() => window.api.book.create(newLang))}
        >
          New Book
        </button>
        <button type="button" className={button} onClick={() => load(window.api.book.open)}>
          Open Book
        </button>
        <button type="button" className={button} disabled={!chapter} onClick={save}>
          Save
        </button>
        {chapter && (
          <>
            <label>
              English font{' '}
              <select
                className="rounded border px-2 py-1"
                value={font}
                onChange={(e) => {
                  setFont(e.target.value)
                  setDirty(true)
                }}
              >
                {englishFonts.map((name) => (
                  <option key={name} value={name}>
                    {name.replace(' Variable', '')}
                  </option>
                ))}
              </select>
            </label>
            <span dir="auto">
              {chapter.title}
              {dirty && ' •'}
            </span>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {chapter?.locked && (
        <p role="status" className="mb-3 rounded border border-amber-500 p-2 text-sm">
          This chapter has content RoseWarq cannot keep (such as tables, images, code or HTML).{' '}
          <button
            type="button"
            className={button}
            onClick={() => setChapter({ ...chapter, locked: false })}
          >
            Edit anyway
          </button>
        </p>
      )}
      {chapter && (
        <Editor
          key={chapter.key}
          lang={chapter.meta.lang}
          dir={chapter.meta.dir}
          content={chapter.content}
          readOnly={chapter.locked}
          onChange={(doc) => {
            if (chapter.locked) return
            edited.current = doc
            setDirty(true)
          }}
        />
      )}
    </main>
  )
}

export default App
