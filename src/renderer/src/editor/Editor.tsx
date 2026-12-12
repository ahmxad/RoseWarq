import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useRef } from 'react'
import type { Dir } from '../../../shared/types'
import { countWords } from '../book/wordCount'
import { useStrings } from '../strings'
import { toggleDirection } from './direction'
import { bookExtensions } from './extensions'

interface Props {
  lang: string
  dir: Dir
  content: JSONContent
  readOnly: boolean
  onChange: (doc: Node) => void
  onWords: (words: number) => void
  // The book's English font and the fonts it can use.
  font: string
  fonts: string[]
  onFont: (font: string) => void
}

function Editor(props: Props): React.JSX.Element {
  const { lang, dir, content, readOnly, onChange, onWords } = props
  const t = useStrings()
  const timer = useRef<number>(undefined)
  const count = (doc: Node): void =>
    onWords(countWords(doc.textBetween(0, doc.content.size, '\n', ' ')))

  const editor = useEditor({
    extensions: bookExtensions(lang),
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

  useEffect(() => () => clearTimeout(timer.current), [])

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
      <div className="flex h-10 shrink-0 items-center border-b border-border-subtle bg-surface px-3">
        <button
          type="button"
          disabled={readOnly}
          className="btn h-7"
          onClick={() => toggleDirection(editor, lang)}
        >
          Switch paragraph direction (LTR/RTL)
        </button>
        <select
          className="field ms-auto h-7"
          aria-label={t.englishFont}
          title={t.englishFont}
          value={props.font}
          onChange={(e) => props.onFont(e.target.value)}
        >
          {props.fonts.map((name) => (
            <option key={name} value={name}>
              {name.replace(' Variable', '')}
            </option>
          ))}
        </select>
      </div>
      <div className="canvas" onMouseDown={onPaperDown}>
        <div className="paper" onMouseDown={onPaperDown}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </>
  )
}

export default Editor
