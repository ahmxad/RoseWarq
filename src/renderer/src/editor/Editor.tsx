import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import StarterKit from '@tiptap/starter-kit'
import type { Dir } from '../../../shared/types'
import { countWords } from '../book/wordCount'
import { ParagraphDirection, toggleDirection } from './direction'

interface Props {
  lang: string
  dir: Dir
  content: JSONContent
  readOnly: boolean
  onChange: (doc: Node) => void
}

function Editor({ lang, dir, content, readOnly, onChange }: Props): React.JSX.Element {
  const [words, setWords] = useState(0)
  const timer = useRef<number>(undefined)
  const count = (doc: Node): void =>
    setWords(countWords(doc.textBetween(0, doc.content.size, '\n', ' ')))

  const editor = useEditor({
    extensions: [
      // Not needed for books.
      StarterKit.configure({ code: false, codeBlock: false, link: false }),
      ParagraphDirection.configure({ bookLang: lang })
    ],
    content,
    textDirection: dir,
    onCreate: ({ editor }) => count(editor.state.doc),
    onUpdate: ({ editor }) => {
      onChange(editor.state.doc)
      // Counting reads the whole chapter, so not on every keystroke.
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => count(editor.state.doc), 300)
    },
    autofocus: !readOnly,
    editable: !readOnly,
    editorProps: { attributes: { class: 'editor', 'aria-label': 'Chapter text' } }
  })

  // `false`: unlocking is not an edit.
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => editor.setEditable(!readOnly, false), [editor, readOnly])

  return (
    <>
      <button
        type="button"
        disabled={readOnly}
        className="rounded border px-3 py-1 text-sm disabled:opacity-40"
        onClick={() => toggleDirection(editor, lang)}
      >
        Switch paragraph direction (LTR/RTL)
      </button>
      <span className="ms-3 text-sm text-gray-600">{words.toLocaleString('en')} words</span>
      <EditorContent editor={editor} className="mt-4" />
    </>
  )
}

export default Editor
