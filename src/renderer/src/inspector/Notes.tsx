import type { JSONContent } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import type { Book, Dir, NoteTarget } from '../../../shared/types'
import { type ChapterMeta, fromMarkdown, isLossless, toMarkdown } from '../book/markdown'
import type { Saver } from '../book/saver'
import { bookExtensions } from '../editor/extensions'
import { useStrings } from '../strings'

type Target = NoteTarget

interface Note {
  target: Target
  meta: ChapterMeta
  doc: JSONContent
  // null: no file yet. A note RoseWarq cannot keep whole is only shown.
  mtime: number | null
  lossy: boolean
}

interface Props {
  book: Book
  // The chapter whose notes are shown: the open one, or the pinned one.
  chapterId: number
  chapterName: string
  // Notes have their own save queue, so a note and a chapter never wait for each other.
  saver: Saver
  save: 'saved' | 'saving' | 'failed'
}

// Book notes and chapter notes, in notes/. They are never part of the book: not counted,
// searched, exported or listed with the chapters.
function Notes({ book, chapterId, chapterName, saver, save }: Props): React.JSX.Element {
  const t = useStrings()
  const [scope, setScope] = useState<'chapter' | 'book'>('chapter')
  const target: Target = scope === 'book' ? 'book' : chapterId
  const scopes = [
    ['chapter', chapterName],
    ['book', t.bookNotes]
  ] as const

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="radiogroup" aria-label={t.notes} className="flex gap-1 px-3 pt-3">
        {scopes.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={scope === value}
            className={`h-7 min-w-0 flex-1 truncate rounded-[6px] border px-2 text-[12px] ${
              scope === value
                ? 'border-accent bg-accent-soft font-medium text-accent'
                : 'border-border text-ink-muted hover:bg-hover'
            }`}
            onClick={() => setScope(value)}
          >
            <span dir="auto">{label}</span>
          </button>
        ))}
      </div>
      <p className="px-4 pt-2 text-[12px] text-ink-muted">{t.notesHint}</p>
      <NoteFile
        key={String(target)}
        target={target}
        book={book}
        saver={saver}
        label={scope === 'book' ? t.bookNotes : t.chapterNotes(chapterName)}
      />
      <p
        role="status"
        className={`shrink-0 border-t border-border-subtle px-4 py-1.5 text-[12px] ${
          save === 'failed' ? 'text-danger' : 'text-ink-muted'
        }`}
      >
        {{ saved: t.saved, saving: t.saving, failed: t.notSaved }[save]}
      </p>
    </div>
  )
}

// One note: read once the last note's change has landed, so reading never misses it.
export function NoteFile(props: {
  target: Target
  book: Book
  saver: Saver
  label: string
}): React.JSX.Element {
  const { target, book, saver } = props
  const t = useStrings()
  const [note, setNote] = useState<Note | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    void saver
      .flush()
      .then(() => window.api.book.readNote(target))
      .then((file) => {
        if (!current) return
        const fallback = { lang: book.lang, dir: book.dir }
        const text = file?.text ?? ''
        const { meta, doc } = fromMarkdown(text, fallback)
        const lossy = file !== null && !isLossless(text, fallback)
        setNote({ target, meta, doc, mtime: file?.mtime ?? null, lossy })
      })
      .catch((e) => current && setError(String(e)))
    return () => {
      current = false
    }
  }, [target, saver, book.lang, book.dir])

  return (
    <>
      {error && <p className="px-4 py-2 text-[12px] text-danger">{error}</p>}
      {note?.lossy && <p className="px-4 py-2 text-[12px] text-warning">{t.noteLossy}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {note && <NoteEditor note={note} saver={saver} label={props.label} />}
      </div>
    </>
  )
}

function NoteEditor({
  note,
  saver,
  label
}: {
  note: Note
  saver: Saver
  label: string
}): React.JSX.Element {
  // The file's time after the last read or write, and the Markdown last written.
  const file = useRef({ mtime: note.mtime, saved: toMarkdown(note.doc, note.meta) })
  const editor = useEditor({
    extensions: bookExtensions(note.meta.lang),
    content: note.doc,
    textDirection: note.meta.dir as Dir,
    editable: !note.lossy,
    editorProps: { attributes: { class: 'editor notes-editor', 'aria-label': label } },
    onUpdate: ({ editor }) => {
      const doc = editor.state.doc
      saver.edit(async () => {
        const text = toMarkdown(doc.toJSON(), note.meta)
        if (text === file.current.saved) return
        file.current.mtime = await window.api.book.writeNote(note.target, text, file.current.mtime)
        file.current.saved = text
      })
    }
  })
  // Leaving a note saves it at once.
  useEffect(() => () => void saver.flush(), [saver])
  return <EditorContent editor={editor} />
}

export default Notes
