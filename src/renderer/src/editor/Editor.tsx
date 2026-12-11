import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import languages from '../../../shared/languages.json'
import { type Dir, ParagraphDirection, toggleDirection } from './direction'

function Editor({ bookLang }: { bookLang: string }): React.JSX.Element {
  const dir = languages.find((l) => l.code === bookLang)?.dir as Dir
  const editor = useEditor({
    extensions: [
      // Not needed for books.
      StarterKit.configure({ code: false, codeBlock: false, link: false }),
      ParagraphDirection.configure({ bookLang })
    ],
    textDirection: dir,
    autofocus: true,
    editorProps: { attributes: { class: 'editor', 'aria-label': 'Chapter text' } }
  })

  return (
    <>
      <button
        type="button"
        className="rounded border px-3 py-1 text-sm"
        onClick={() => toggleDirection(editor, bookLang)}
      >
        Switch paragraph direction (LTR/RTL)
      </button>
      <EditorContent editor={editor} className="mt-4" />
    </>
  )
}

export default Editor
