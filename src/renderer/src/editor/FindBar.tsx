import { TextSelection } from '@tiptap/pm/state'
import { type Editor, useEditorState } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import { useStrings } from '../strings'
import Icon, { type IconName } from '../ui/Icon'
import {
  type FindChange,
  findKey,
  findMatches,
  findState,
  matchAfter,
  replaceMatches
} from './find'

interface Props {
  editor: Editor
  readOnly: boolean
  // Changes each time Find is asked for again, to bring the focus back to the box.
  request: number
  onClose: () => void
}

// What the bar last searched for and the last request it answered. A chapter switch gives a new
// editor and bar: the search carries over, and the focus stays in the text.
const last = { query: '', options: { caseSensitive: false, wholeWord: false }, request: 0 }

// Find and replace in the open chapter, as a bar above the page. Matches are exact text; the page
// highlights them all and the current one.
function FindBar({ editor, readOnly, request, onClose }: Props): React.JSX.Element {
  const t = useStrings()
  const input = useRef<HTMLInputElement>(null)
  const [by, setBy] = useState('')
  const [replacing, setReplacing] = useState(false)
  const find = useEditorState({ editor, selector: ({ editor: e }) => findState(e.state) })
  const { query, options, within, matches, current } = find

  const dispatch = (change: FindChange): void =>
    editor.view.dispatch(editor.state.tr.setMeta(findKey, change))

  // Selects match `index` and scrolls to it; the focus stays in the bar.
  const show = (index: number): void => {
    const { state } = editor
    const match = findState(state).matches[index]
    if (!match) return
    const tr = state.tr
      .setSelection(TextSelection.create(state.doc, match.from, match.to))
      .setMeta(findKey, { current: index })
    editor.view.dispatch(tr.scrollIntoView())
  }

  // Short selected text becomes the query, as in other editors; a longer one can be searched in.
  useEffect(() => {
    if (request === last.request) {
      // A new chapter's bar: the same search, and the focus stays in the text.
      dispatch({ query: last.query, options: last.options })
      return
    }
    last.request = request
    const { from, to, empty } = editor.state.selection
    const text = editor.state.doc.textBetween(from, to, '\n')
    if (!empty && !text.includes('\n') && text.length <= 100) {
      dispatch({
        query: text,
        current: matchAfter(findMatches(editor.state.doc, text, options), from)
      })
    } else if (!query && last.query) {
      dispatch({ query: last.query, options: last.options })
    }
    input.current?.focus()
    input.current?.select()
    // Each request only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  // After the effect above, which reads the last search first.
  useEffect(() => {
    last.query = query
    last.options = options
  }, [query, options])

  // Closing clears the highlights; a chapter switch removes the editor itself.
  useEffect(
    () => () => {
      if (!editor.isDestroyed) dispatch({ query: '', within: null })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const search = (change: FindChange): void => {
    const next = { query, options, within, ...change }
    const found = findMatches(editor.state.doc, next.query, next.options, next.within)
    dispatch({ ...change, current: matchAfter(found, editor.state.selection.from) })
    show(matchAfter(found, editor.state.selection.from))
  }

  const step = (by: 1 | -1): void => {
    if (!matches.length) return
    show((current + by + matches.length) % matches.length)
  }

  const replaceOne = (): void => {
    const match = matches[current]
    if (!match || readOnly) return
    editor.view.dispatch(replaceMatches(editor.state.tr, [match], by))
    // The next match now has the replaced one's place in the list.
    show(findState(editor.state).current)
  }

  const replaceAll = (): void => {
    if (!matches.length || readOnly) return
    // One step: a single undo brings every match back.
    editor.view.dispatch(replaceMatches(editor.state.tr, matches, by))
  }

  const close = (): void => {
    onClose()
    editor.commands.focus()
  }

  const onKey = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') close()
    else if (event.key === 'Enter' && event.currentTarget === input.current)
      step(event.shiftKey ? -1 : 1)
    else if (event.key === 'Enter') {
      if (event.ctrlKey || event.metaKey) replaceAll()
      else replaceOne()
    } else return
    event.preventDefault()
  }

  const flag = (
    on: boolean,
    label: string,
    glyph: IconName,
    run: () => void
  ): React.JSX.Element => (
    <button
      type="button"
      className="icon-btn size-7"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={run}
    >
      <Icon name={glyph} />
    </button>
  )
  const { from, to } = editor.state.selection
  const canWithin = within !== null || editor.state.doc.textBetween(from, to, '\n').includes('\n')

  return (
    <div
      role="search"
      aria-label={t.findInChapter}
      className="find-bar grid shrink-0 gap-1.5 border-b border-border-subtle bg-canvas px-3 py-1.5"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="icon-btn size-7"
          aria-expanded={replacing}
          aria-label={t.replace}
          title={t.replace}
          onClick={() => setReplacing((on) => !on)}
        >
          <Icon name="down" className={replacing ? '' : '-rotate-90 rtl:rotate-90'} />
        </button>
        <input
          ref={input}
          type="search"
          dir="auto"
          className="field h-7 w-60 min-w-0"
          aria-label={t.findInChapter}
          placeholder={t.findInChapter}
          value={query}
          onChange={(e) => search({ query: e.target.value })}
          onKeyDown={onKey}
        />
        {flag(options.caseSensitive, t.matchCase, 'matchCase', () =>
          search({ options: { ...options, caseSensitive: !options.caseSensitive } })
        )}
        {flag(options.wholeWord, t.wholeWord, 'wholeWord', () =>
          search({ options: { ...options, wholeWord: !options.wholeWord } })
        )}
        {canWithin &&
          flag(within !== null, t.inSelection, 'inSelection', () =>
            search({ within: within ? null : { from, to } })
          )}
        <span role="status" className="min-w-16 px-1 text-[12px] text-ink-muted tabular-nums">
          {query ? (matches.length ? t.matchOf(current + 1, matches.length) : t.noMatches) : ''}
        </span>
        <button
          type="button"
          className="icon-btn size-7"
          aria-label={t.previousMatch}
          title={`${t.previousMatch} (Shift+Enter)`}
          disabled={!matches.length}
          onClick={() => step(-1)}
        >
          <Icon name="up" className="size-3.5" />
        </button>
        <button
          type="button"
          className="icon-btn size-7"
          aria-label={t.nextMatch}
          title={`${t.nextMatch} (Enter)`}
          disabled={!matches.length}
          onClick={() => step(1)}
        >
          <Icon name="down" className="size-3.5" />
        </button>
        <button
          type="button"
          className="icon-btn ms-auto size-7"
          aria-label={t.close}
          title={`${t.close} (Esc)`}
          onClick={close}
        >
          <Icon name="close" className="size-3.5" />
        </button>
      </div>
      {replacing && (
        <div className="flex items-center gap-1 ps-8">
          <input
            dir="auto"
            className="field h-7 w-60 min-w-0"
            aria-label={t.replaceWith}
            placeholder={t.replaceWith}
            value={by}
            disabled={readOnly}
            onChange={(e) => setBy(e.target.value)}
            onKeyDown={onKey}
          />
          <button
            type="button"
            className="btn h-7"
            disabled={readOnly || current < 0}
            onClick={replaceOne}
          >
            {t.replace}
          </button>
          <button
            type="button"
            className="btn h-7"
            disabled={readOnly || !matches.length}
            onClick={replaceAll}
          >
            {t.replaceAll}
          </button>
        </div>
      )}
    </div>
  )
}

export default FindBar
