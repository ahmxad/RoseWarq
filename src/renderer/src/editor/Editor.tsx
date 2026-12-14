import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { type Editor as TipTap, EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { useEffect, useRef } from 'react'
import type { Dir } from '../../../shared/types'
import { docWords } from '../book/wordCount'
import { useStrings } from '../strings'
import { bookExtensions } from './extensions'
import { Find } from './find'
import FindBar from './FindBar'
import { type Format, formatOf } from './format'
import Toolbar from './Toolbar'
import { Typewriter } from './typewriter'

interface Props {
  lang: string
  dir: Dir
  content: JSONContent
  readOnly: boolean
  autofocus: boolean
  onChange: (doc: Node) => void
  // With the document counted.
  onWords: (words: number, doc: Node) => void
  // Focus mode: the manuscript alone, without the toolbar.
  focus: boolean
  // The editor, for the menu commands; null once it is gone.
  onEditor: (editor: TipTap | null) => void
  onFormat: (format: Format) => void
  // A right click or the context menu key in the text.
  // At x, y in the page.
  onContextMenu: (x: number, y: number) => void
  // The find bar is open while this is a number; a new number brings the focus back to it.
  find: number | null
  onCloseFind: () => void
}

function Editor(props: Props): React.JSX.Element {
  const { lang, dir, content, readOnly, onChange, onWords } = props
  const t = useStrings()
  const timer = useRef<number>(undefined)
  const count = (doc: Node): void => onWords(docWords(doc), doc)

  const editor = useEditor({
    extensions: [...bookExtensions(lang), Find, Typewriter],
    content,
    textDirection: dir,
    onCreate: ({ editor }) => count(editor.state.doc),
    onUpdate: ({ editor }) => {
      onChange(editor.state.doc)
      // Counting reads the whole chapter, so not on every keystroke.
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => count(editor.state.doc), 300)
    },
    autofocus: !readOnly && props.autofocus,
    editable: !readOnly,
    editorProps: { attributes: { class: 'editor', 'aria-label': t.chapterText } }
  })

  useEffect(() => () => clearTimeout(timer.current), [])

  // The same object while nothing changed, so the menu is told only about changes.
  const format = useEditorState({
    editor,
    selector: ({ editor: e }) => formatOf(e.state, e.isFocused)
  })
  const { onEditor, onFormat } = props
  useEffect(() => onFormat(format), [format, onFormat])
  useEffect(() => {
    onEditor(editor)
    return () => onEditor(null)
  }, [editor, onEditor])

  // `false`: unlocking is not an edit.
  useEffect(() => editor.setEditable(!readOnly, false), [editor, readOnly])

  // A click on the empty paper below the text puts the caret at the end, as on a page.
  const onPaperDown = (event: React.MouseEvent): void => {
    if (event.target !== event.currentTarget || readOnly) return
    if (event.clientY < editor.view.dom.getBoundingClientRect().bottom) return
    event.preventDefault()
    editor.commands.focus('end')
  }

  return (
    <>
      {!props.focus && <Toolbar editor={editor} format={format} lang={lang} readOnly={readOnly} />}
      {props.find !== null && (
        <FindBar
          editor={editor}
          readOnly={readOnly}
          request={props.find}
          onClose={props.onCloseFind}
        />
      )}
      <div className="canvas" onMouseDown={onPaperDown}>
        <div
          className="paper"
          onMouseDown={onPaperDown}
          onContextMenu={(event) => {
            event.preventDefault()
            props.onContextMenu(event.clientX, event.clientY)
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </>
  )
}

export default Editor
