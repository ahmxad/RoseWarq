import { useRef, useState } from 'react'
import type { SceneInfo, SearchResults } from '../../../shared/types'
import type { Sample } from '../book/replaceBook'
import { firstStrongDir } from '../editor/direction'
import type { FindOptions } from '../editor/find'
import { useStrings } from '../strings'
import Icon, { type IconName } from '../ui/Icon'

// What a book-wide replacement will change, chapter by chapter.
export interface ReplacePreview {
  changes: { id: number; count: number; samples: Sample[] }[]
  // Chapters with matches that are not changed: the editor cannot keep the whole file.
  skipped: number[]
}

interface Props {
  chapters: number[]
  titles: Record<number, string>
  scenes: Record<number, SceneInfo[]>
  search: (query: string) => Promise<SearchResults>
  rebuild: () => Promise<void>
  onOpen: (id: number, scene?: string) => void
  preview: (query: string, options: FindOptions, by: string) => Promise<ReplacePreview>
  // Applies the last preview; throws if a chapter changed since.
  apply: () => Promise<void>
  readOnly: boolean
}

type State = 'idle' | 'searching' | 'done' | 'failed'

const lang = (text: string): 'ur' | 'en' => (firstStrongDir(text) === 'rtl' ? 'ur' : 'en')

// Search the book as you type (ranked, Arabic and Urdu letter forms alike), and replace exact text
// in every chapter after a preview.
function Search(props: Props): React.JSX.Element {
  const { chapters, titles, scenes, search, rebuild, onOpen } = props
  const t = useStrings()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<SearchResults | null>(null)
  const [state, setState] = useState<State>('idle')
  const [rebuilding, setRebuilding] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [by, setBy] = useState('')
  const [options, setOptions] = useState<FindOptions>({ caseSensitive: false, wholeWord: false })
  const [plan, setPlan] = useState<ReplacePreview | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')
  const timer = useRef<number>(undefined)
  // Only the latest query's answer is shown.
  const latest = useRef(0)
  const name = (id: number): string => titles[id] || t.chapter(chapters.indexOf(id) + 1)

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

  // Any change to what would be replaced drops the preview.
  const reset = (): void => {
    setPlan(null)
    setConfirming(false)
    setMessage('')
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

  const onPreview = async (): Promise<void> => {
    reset()
    try {
      setPlan(await props.preview(query, options, by))
    } catch (e) {
      setMessage(String(e).replace(/^Error: /, ''))
    }
  }

  const onApply = async (): Promise<void> => {
    if (!plan) return
    const total = plan.changes.reduce((sum, c) => sum + c.count, 0)
    try {
      await props.apply()
      reset()
      setMessage(t.replaced(total, plan.changes.length))
      run(query, 0)
    } catch (e) {
      reset()
      setMessage(String(e).includes('changed on disk') ? t.replaceStale : String(e))
    }
  }

  const note = (text: string, danger = false): React.JSX.Element => (
    <p className={`px-2 py-3 text-[13px] ${danger ? 'text-danger' : 'text-ink-muted'}`}>{text}</p>
  )
  const toggle = (key: keyof FindOptions, label: string, glyph: IconName): React.JSX.Element => (
    <button
      type="button"
      className="icon-btn size-7"
      aria-pressed={options[key]}
      aria-label={label}
      title={label}
      onClick={() => {
        setOptions((old) => ({ ...old, [key]: !old[key] }))
        reset()
      }}
    >
      <Icon name={glyph} />
    </button>
  )
  const total = plan?.changes.reduce((sum, c) => sum + c.count, 0) ?? 0

  return (
    <>
      <div className="grid grid-cols-1 gap-2 p-3">
        <div className="flex gap-1">
          <button
            type="button"
            className="icon-btn size-8"
            aria-expanded={replacing}
            aria-label={t.replaceInBook}
            title={t.replaceInBook}
            onClick={() => {
              setReplacing((on) => !on)
              reset()
            }}
          >
            <Icon name="down" className={replacing ? '' : '-rotate-90 rtl:rotate-90'} />
          </button>
          <input
            type="search"
            dir="auto"
            className="field book-search min-w-0 flex-1"
            aria-label={t.searchBook}
            placeholder={t.searchBook}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              reset()
              run(e.target.value, 150)
            }}
          />
          <button
            type="button"
            className="icon-btn size-8"
            title={rebuilding ? t.rebuilding : t.rebuildIndex}
            aria-label={t.rebuildIndex}
            disabled={rebuilding}
            onClick={onRebuild}
          >
            <Icon name="refresh" className={rebuilding ? 'animate-spin' : ''} />
          </button>
        </div>
        {replacing && (
          <>
            <input
              dir="auto"
              className="field w-full"
              aria-label={t.replaceWith}
              placeholder={t.replaceWith}
              value={by}
              onChange={(e) => {
                setBy(e.target.value)
                reset()
              }}
            />
            <div className="flex items-center gap-1">
              {toggle('caseSensitive', t.matchCase, 'matchCase')}
              {toggle('wholeWord', t.wholeWord, 'wholeWord')}
              <button
                type="button"
                className="btn ms-auto"
                disabled={!query || props.readOnly}
                onClick={onPreview}
              >
                {t.previewReplace}
              </button>
            </div>
            <p className="text-[12px] text-ink-muted">{t.exactHint}</p>
          </>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-live="polite">
        {message && note(message, message === t.replaceStale)}
        {plan && (
          <section
            aria-label={t.previewReplace}
            className="mb-3 rounded-[6px] border border-border bg-elevated p-2"
          >
            {plan.changes.length === 0 && note(t.noMatches)}
            {plan.changes.length > 0 && (
              <p className="px-1 pb-2 text-[13px] font-medium">
                {t.willReplace(total, plan.changes.length)}
              </p>
            )}
            <ol>
              {plan.changes.map(({ id, count, samples }) => (
                <li key={id} className="border-t border-border-subtle px-1 py-2">
                  <p className="flex items-baseline gap-2 text-[13px]">
                    <bdi className="truncate font-medium">{name(id)}</bdi>
                    <span className="ms-auto text-[12px] text-ink-muted tabular-nums">{count}</span>
                  </p>
                  {samples.map((s, i) => (
                    <p
                      key={i}
                      lang={lang(s.before + s.match)}
                      dir="auto"
                      className="snippet text-ink-muted"
                    >
                      {s.before}
                      <del className="text-danger">{s.match}</del>
                      <ins className="text-success no-underline">{by}</ins>
                      {s.after}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
            {plan.skipped.length > 0 &&
              note(t.replaceSkipped(plan.skipped.map(name).join('، ')), true)}
            {plan.changes.length > 0 &&
              (confirming ? (
                <div className="grid gap-2 border-t border-border-subtle px-1 pt-2">
                  <p className="text-[12px] text-warning">{t.replaceWarning}</p>
                  <div className="flex gap-2">
                    <button type="button" className="btn btn-primary" onClick={onApply}>
                      {t.replaceAll}
                    </button>
                    <button type="button" className="btn" onClick={() => setConfirming(false)}>
                      {t.cancel}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary mt-1"
                  disabled={props.readOnly}
                  onClick={() => setConfirming(true)}
                >
                  {t.willReplace(total, plan.changes.length)}…
                </button>
              ))}
          </section>
        )}
        {state === 'idle' && !plan && note(t.searchHint)}
        {state === 'searching' && !found && note(t.searching)}
        {state === 'failed' && note(t.searchFailed, true)}
        {found && state !== 'failed' && (
          <>
            {/* A chapter whose file could not be read was not searched. */}
            {found.skipped > 0 && note(t.skipped(found.skipped), true)}
            {found.results.length === 0 && note(t.noMatches)}
            <ol aria-label={t.search}>
              {found.results.map(({ id, scene, snippet }) => {
                const index = chapters.indexOf(id) + 1
                const at = scenes[id]?.findIndex((s) => s.id === scene) ?? -1
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className="grid w-full gap-1 rounded-[6px] px-2 py-2 text-start hover:bg-hover"
                      onClick={() => onOpen(id, at < 0 ? undefined : scene)}
                    >
                      <span className="flex items-baseline gap-2 text-[13px]">
                        <span className="text-[11px] text-ink-muted tabular-nums">
                          {String(index).padStart(2, '0')}
                        </span>
                        <span dir="auto" className="truncate font-medium">
                          {titles[id] || t.chapter(index)}
                        </span>
                        {at >= 0 && (
                          <span dir="auto" className="min-w-0 shrink truncate text-ink-muted">
                            › {scenes[id][at].title || t.scene(at + 1)}
                          </span>
                        )}
                      </span>
                      <span lang={lang(snippet)} dir="auto" className="snippet text-ink-muted">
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
    </>
  )
}

export default Search
