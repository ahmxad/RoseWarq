import { TextSelection } from '@tiptap/pm/state'
import { type Editor, useEditorState } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import {
  activeHeading,
  depthOf,
  hasChildren,
  type Heading,
  headingsOf,
  visibleHeadings
} from '../editor/outline'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'

// The open chapter's headings, live from the editor. Only mounted while its tab is shown.
function Outline({ editor }: { editor: Editor }): React.JSX.Element {
  const t = useStrings()
  const [filter, setFilter] = useState('')
  // Collapsed headings, by their place in the list.
  const [collapsed, setCollapsed] = useState(new Set<number>())
  const [focused, setFocused] = useState(0)
  const list = useRef<HTMLOListElement>(null)

  // A new list only when the headings change; the active one follows the caret.
  const headings = useEditorState({
    editor,
    selector: ({ editor: e }) => headingsOf(e.state.doc),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b)
  })
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => activeHeading(headingsOf(e.state.doc), e.state.selection.head)
  })
  const shown = visibleHeadings(headings, filter, collapsed)
  const at = Math.min(focused, shown.length - 1)

  // Keeps the caret's heading in sight in a long outline, without taking the focus.
  useEffect(() => {
    list.current?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const go = (heading: Heading): void => {
    const { state, view } = editor
    // Inside the heading, at its start.
    const tr = state.tr.setSelection(TextSelection.create(state.doc, heading.pos + 1))
    view.dispatch(tr.scrollIntoView())
    view.focus()
  }

  const toggle = (index: number): void =>
    setCollapsed((old) => {
      const next = new Set(old)
      if (!next.delete(index)) next.add(index)
      return next
    })

  const onKey = (event: React.KeyboardEvent): void => {
    const index = shown[at]
    const rtl = document.documentElement.dir === 'rtl'
    const open = rtl ? 'ArrowLeft' : 'ArrowRight'
    const close = rtl ? 'ArrowRight' : 'ArrowLeft'
    let to = at
    if (event.key === 'ArrowDown') to = Math.min(at + 1, shown.length - 1)
    else if (event.key === 'ArrowUp') to = Math.max(at - 1, 0)
    else if (event.key === 'Home') to = 0
    else if (event.key === 'End') to = shown.length - 1
    else if (event.key === open && collapsed.has(index)) toggle(index)
    else if (event.key === close && hasChildren(headings, index) && !collapsed.has(index))
      toggle(index)
    else if (event.key === 'Enter') go(headings[index])
    else return
    event.preventDefault()
    setFocused(to)
    list.current?.querySelectorAll<HTMLElement>('[data-row]')[to]?.focus()
  }

  if (headings.length === 0) {
    return <p className="px-4 py-3 text-[13px] text-ink-muted">{t.noHeadings}</p>
  }

  return (
    <>
      <div className="p-3">
        <input
          type="search"
          dir="auto"
          className="field w-full"
          aria-label={t.filterHeadings}
          placeholder={t.filterHeadings}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setFocused(0)
          }}
        />
      </div>
      {shown.length === 0 && <p className="px-4 text-[13px] text-ink-muted">{t.noMatches}</p>}
      <ol
        ref={list}
        role="tree"
        aria-label={t.outline}
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-3"
        onKeyDown={onKey}
      >
        {shown.map((index, row) => {
          const heading = headings[index]
          const parent = hasChildren(headings, index)
          const closed = collapsed.has(index)
          return (
            <li
              key={index}
              role="treeitem"
              aria-level={depthOf(headings, index) + 1}
              aria-expanded={parent && !filter ? !closed : undefined}
              aria-selected={row === at}
              aria-current={index === active ? 'location' : undefined}
              data-row
              tabIndex={row === at ? 0 : -1}
              className={`flex h-8 cursor-default items-center gap-1 rounded-[6px] pe-2 text-[13px] ${
                index === active ? 'bg-accent-soft text-accent' : 'hover:bg-hover'
              }`}
              style={{ paddingInlineStart: `${depthOf(headings, index) * 14 + 4}px` }}
              onFocus={() => setFocused(row)}
              onClick={() => go(heading)}
            >
              {parent && !filter ? (
                <button
                  type="button"
                  tabIndex={-1}
                  className="icon-btn size-5"
                  aria-label={closed ? t.expand : t.collapse}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle(index)
                  }}
                >
                  <Icon
                    name="down"
                    className={`size-3 ${closed ? '-rotate-90 rtl:rotate-90' : ''}`}
                  />
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}
              {/* Starts on the interface's side; the heading keeps its own direction inside. */}
              <span
                className={`min-w-0 flex-1 truncate ${heading.level === 1 ? 'font-semibold' : ''}`}
              >
                <bdi lang={heading.lang} dir={heading.dir} className="outline-text">
                  {heading.text || t.untitledHeading}
                </bdi>
              </span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

export default Outline
