import { useRef, useState } from 'react'
import type { SearchResults } from '../../shared/types'
import { firstStrongDir } from './editor/direction'
import { useStrings } from './strings'
import Icon from './ui/Icon'

interface Props {
  chapters: number[]
  titles: Record<number, string>
  search: (query: string) => Promise<SearchResults>
  rebuild: () => Promise<void>
  onOpen: (id: number) => void
  onClose: () => void
}

type State = 'idle' | 'searching' | 'done' | 'failed'

// The search panel: a box, and below it the matching chapters. Searches while typing.
function Search({ chapters, titles, search, rebuild, onOpen, onClose }: Props): React.JSX.Element {
  const t = useStrings()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<SearchResults | null>(null)
  const [state, setState] = useState<State>('idle')
  const [rebuilding, setRebuilding] = useState(false)
  const timer = useRef<number>(undefined)
  // Only the latest query's answer is shown.
  const latest = useRef(0)

  const run = (text: string, delay: number): void => {
    clearTimeout(timer.current)
    const ticket = ++latest.current
    if (!text.trim()) {
      setFound(null)
      return setState('idle')
    }
    setState('searching')
    timer.current = window.setTimeout(async () => {
      try {
        const answer = await search(text)
        if (ticket !== latest.current) return
        setFound(answer)
        setState('done')
      } catch {
        if (ticket === latest.current) setState('failed')
      }
    }, delay)
  }

  const onRebuild = async (): Promise<void> => {
    setRebuilding(true)
    try {
      await rebuild()
      run(query, 0)
    } catch {
      setState('failed')
    } finally {
      setRebuilding(false)
    }
  }

  const note = (text: string, danger = false): React.JSX.Element => (
    <p className={`px-2 py-3 text-[13px] ${danger ? 'text-danger' : 'text-ink-muted'}`}>{text}</p>
  )

  return (
    <aside
      aria-label={t.search}
      className="search-panel flex w-80 shrink-0 flex-col border-s border-border bg-sidebar"
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border-subtle ps-4 pe-2">
        <h2 className="text-[13px] font-semibold">{t.search}</h2>
        <button
          type="button"
          className="icon-btn ms-auto"
          title={rebuilding ? t.rebuilding : t.rebuildIndex}
          aria-label={t.rebuildIndex}
          disabled={rebuilding}
          onClick={onRebuild}
        >
          <Icon name="refresh" className={rebuilding ? 'animate-spin' : ''} />
        </button>
        <button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="p-3">
        <input
          type="search"
          dir="auto"
          // The panel opens to type in it.
          autoFocus
          className="field w-full"
          aria-label={t.searchBook}
          placeholder={t.searchBook}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            run(e.target.value, 150)
          }}
          onKeyDown={(e) => e.key === 'Escape' && onClose()}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-live="polite">
        {state === 'idle' && note(t.searchHint)}
        {state === 'searching' && !found && note(t.searching)}
        {state === 'failed' && note(t.searchFailed, true)}
        {found && state !== 'failed' && (
          <>
            {/* A chapter whose file could not be read was not searched. */}
            {found.skipped > 0 && note(t.skipped(found.skipped), true)}
            {found.results.length === 0 && note(t.noMatches)}
            <ol aria-label={t.search}>
              {found.results.map(({ id, snippet }) => {
                const index = chapters.indexOf(id) + 1
                const lang = firstStrongDir(snippet) === 'rtl' ? 'ur' : 'en'
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className="grid w-full gap-1 rounded-[6px] px-2 py-2 text-start hover:bg-hover"
                      onClick={() => onOpen(id)}
                    >
                      <span className="flex items-baseline gap-2 text-[13px]">
                        <span className="text-[11px] text-ink-muted tabular-nums">
                          {String(index).padStart(2, '0')}
                        </span>
                        <span dir="auto" className="truncate font-medium">
                          {titles[id] || t.chapter(index)}
                        </span>
                      </span>
                      <span lang={lang} dir="auto" className="snippet text-ink-muted">
                        {snippet}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </>
        )}
      </div>
    </aside>
  )
}

export default Search
