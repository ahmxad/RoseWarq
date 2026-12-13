import { type Editor, useEditorState } from '@tiptap/react'
import { useEffect, useState } from 'react'
import { limits } from '../../../shared/settings'
import type { SceneInfo } from '../../../shared/types'
import { progress } from '../book/session'
import { addStats, type DocStats, docStats, textStats } from '../book/stats'
import { useStrings } from '../strings'

interface Props {
  // The open chapter's editor, for its live counts; null while none is open.
  editor: Editor | null
  chapters: number[]
  titles: Record<number, string>
  scenes: Record<number, SceneInfo[]>
  openId: number | undefined
  // Every other chapter's counts, from disk.
  load: () => Promise<{ stats: Map<number, DocStats>; skipped: number }>
  session: number
  goal: number
  onGoal: (goal: number) => void
  onOpen: (id: number, scene?: string) => void
}

const zero: DocStats = {
  words: 0,
  chars: 0,
  charsNoSpaces: 0,
  paragraphs: 0,
  headings: 0,
  scenes: []
}

// Counts of the open chapter (unsaved text included), the selection and the whole book, and the
// session's progress. Only real counts: no history is kept, so none is shown.
function Statistics(props: Props): React.JSX.Element {
  const { editor, chapters, titles, openId, session, goal } = props
  const t = useStrings()
  const n = (value: number): string => value.toLocaleString(t.locale)
  const [live, setLive] = useState<DocStats>(() => (editor ? docStats(editor.state.doc) : zero))
  const [others, setOthers] = useState<{ stats: Map<number, DocStats>; skipped: number } | null>(
    null
  )

  // Counting reads the whole chapter, so not on every keystroke.
  useEffect(() => {
    if (!editor) return
    setLive(docStats(editor.state.doc))
    let timer: number | undefined
    const update = (): void => {
      clearTimeout(timer)
      timer = window.setTimeout(() => setLive(docStats(editor.state.doc)), 300)
    }
    editor.on('update', update)
    return () => {
      clearTimeout(timer)
      editor.off('update', update)
    }
  }, [editor])

  const { load } = props
  useEffect(() => {
    let current = true
    load().then(
      (result) => current && setOthers(result),
      () => current && setOthers({ stats: new Map(), skipped: chapters.length })
    )
    return () => {
      current = false
    }
    // Again when another chapter is opened: the one left may have changed.
  }, [load, openId, chapters.length])

  const selection = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e || e.state.selection.empty) return null
      const { from, to } = e.state.selection
      return textStats(e.state.doc.textBetween(from, to, '\n', ' '))
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b)
  })

  // The open chapter as on screen, every other one as on disk: none is counted twice.
  const per = new Map(others?.stats ?? [])
  if (openId !== undefined) per.set(openId, live)
  let book = zero
  for (const id of chapters) book = addStats(book, per.get(id) ?? zero)
  const longest = chapters.reduce<number | undefined>(
    (best, id) =>
      best === undefined || (per.get(id)?.words ?? 0) > (per.get(best)?.words ?? 0) ? id : best,
    undefined
  )
  const name = (id: number): string => titles[id] || t.chapter(chapters.indexOf(id) + 1)
  const share = (words: number): string =>
    book.words ? `${n(Math.round((words / book.words) * 100))}%` : '—'
  const { percent, left } = progress(session, goal)

  const row = (label: string, value: string): React.JSX.Element => (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <dt className="text-ink-muted">{label}</dt>
      {/* Numbers read left to right, so "+12" keeps its sign in front in the Urdu interface. */}
      <dd dir="ltr" className="tabular-nums">
        {value}
      </dd>
    </div>
  )
  const section = (title: string, children: React.ReactNode): React.JSX.Element => (
    <section className="border-b border-border-subtle px-4 py-3">
      <h3 className="label mb-1.5">{title}</h3>
      {children}
    </section>
  )

  return (
    <div className="min-h-0 flex-1 overflow-y-auto text-[13px]">
      {section(
        t.thisSession,
        <>
          <dl>
            {row(
              t.sessionWords,
              `${session > 0 ? '+' : session < 0 ? '−' : ''}${n(Math.abs(session))}`
            )}
          </dl>
          <label className="mt-2 flex items-center justify-between gap-3">
            <span className="text-ink-muted">{t.goal}</span>
            <input
              type="number"
              className="field w-24 tabular-nums"
              min={limits.sessionGoal.min}
              max={limits.sessionGoal.max}
              step={limits.sessionGoal.step}
              placeholder={t.noGoal}
              value={goal || ''}
              onChange={(e) => {
                const value = Math.round(Number(e.target.value))
                if (value >= limits.sessionGoal.min && value <= limits.sessionGoal.max) {
                  props.onGoal(value)
                }
              }}
            />
          </label>
          {goal > 0 && (
            <>
              <div
                role="progressbar"
                aria-label={t.goal}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
              >
                <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-1 text-[12px] text-ink-muted tabular-nums">
                {left > 0 ? t.goalLeft(`${n(percent)}%`, n(left)) : t.goalDone}
              </p>
            </>
          )}
          <p className="mt-2 text-[12px] text-ink-muted">{t.sessionHint}</p>
        </>
      )}
      {openId !== undefined &&
        section(
          name(openId),
          <dl>
            {row(t.wordsShort, n(live.words))}
            {row(t.characters, n(live.chars))}
            {row(t.charactersNoSpaces, n(live.charsNoSpaces))}
            {row(t.paragraphs, n(live.paragraphs))}
            {row(t.headings, n(live.headings))}
            {others && row(t.shareOfBook, share(live.words))}
          </dl>
        )}
      {selection &&
        section(
          t.selection,
          <dl>
            {row(t.wordsShort, n(selection.words))}
            {row(t.characters, n(selection.chars))}
            {row(t.charactersNoSpaces, n(selection.charsNoSpaces))}
          </dl>
        )}
      {section(
        t.wholeBook,
        others ? (
          <>
            <dl>
              {row(t.chaptersShort, n(chapters.length))}
              {row(t.wordsShort, n(book.words))}
              {row(t.characters, n(book.chars))}
              {row(t.charactersNoSpaces, n(book.charsNoSpaces))}
              {row(t.paragraphs, n(book.paragraphs))}
              {row(t.averageWords, n(Math.round(book.words / chapters.length)))}
            </dl>
            {others.skipped > 0 && (
              <p className="mt-1 text-[12px] text-danger">{t.skipped(others.skipped)}</p>
            )}
            <table className="mt-3 w-full text-[12px] tabular-nums">
              <caption className="label mb-1 text-start">{t.chaptersByLength}</caption>
              <tbody>
                {chapters.map((id, index) => [
                  <tr
                    key={id}
                    className={`cursor-default hover:bg-hover ${id === openId ? 'font-medium' : ''}`}
                    onClick={() => props.onOpen(id)}
                  >
                    <td className="w-6 py-1 ps-1 text-ink-muted">{index + 1}</td>
                    <td className="max-w-0 truncate py-1">
                      <button
                        type="button"
                        className="max-w-full truncate text-start"
                        onClick={(e) => {
                          e.stopPropagation()
                          props.onOpen(id)
                        }}
                      >
                        <bdi>{name(id)}</bdi>
                        {id === longest && <span className="text-ink-muted"> · {t.longest}</span>}
                      </button>
                    </td>
                    <td className="py-1 text-end">{n(per.get(id)?.words ?? 0)}</td>
                    <td className="w-12 py-1 pe-1 text-end text-ink-muted">
                      {share(per.get(id)?.words ?? 0)}
                    </td>
                  </tr>,
                  // Each scene under its chapter; a scene's name is its title or its place.
                  ...(per.get(id)?.scenes ?? []).map((words, i) => {
                    const scene = props.scenes[id]?.[i]
                    return (
                      <tr key={`${id}:${i}`} className="text-ink-muted hover:bg-hover">
                        <td />
                        <td className="max-w-0 truncate py-0.5 ps-3">
                          <button
                            type="button"
                            className="max-w-full truncate text-start"
                            onClick={() => props.onOpen(id, scene?.id)}
                          >
                            <bdi>{scene?.title || t.scene(i + 1)}</bdi>
                          </button>
                        </td>
                        <td className="py-0.5 text-end">{n(words)}</td>
                        <td />
                      </tr>
                    )
                  })
                ])}
              </tbody>
            </table>
          </>
        ) : (
          <p className="text-ink-muted">{t.counting}</p>
        )
      )}
    </div>
  )
}

export default Statistics
