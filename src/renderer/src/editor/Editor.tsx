import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect } from 'react'
import StarterKit from '@tiptap/starter-kit'
import type { Dir } from '../../../shared/types'
import { ParagraphDirection, toggleDirection } from './direction'

interface Props {
  lang: string
  dir: Dir
  content: JSONContent
  readOnly: boolean
  onChange: (doc: Node) => void
}

function Editor({ lang, dir, content, readOnly, onChange }: Props): React.JSX.Element {
  const editor = useEditor({
    extensions: [
      // Not needed for books.
      StarterKit.configure({ code: false, codeBlock: false, link: false }),
      ParagraphDirection.configure({ bookLang: lang })
    ],
    content,
    textDirection: dir,
    onUpdate: ({ editor }) => onChange(editor.state.doc),
    autofocus: !readOnly,
    editable: !readOnly,
    editorProps: { attributes: { class: 'editor', 'aria-label': 'Chapter text' } }
  })

  // `false`: unlocking is not an edit.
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
      <EditorContent editor={editor} className="mt-4" />
    </>
  )
}

export default Editor
