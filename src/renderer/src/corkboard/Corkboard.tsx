import { useEffect, useRef, useState } from 'react'
import { type ChapterPlan, type ChapterStatus, noPlan } from '../../../shared/plan'
import type { DocStats } from '../book/stats'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'
import { contextMenu } from '../ui/menus'
import Card, { type CardField } from './Card'

const onMenu = (id: number, anchor: DOMRect, keyboard: boolean): void =>
  void contextMenu('chapter', id, anchor, keyboard)

interface Props {
  chapters: number[]
  titles: Record<number, string>
  // Synopsis and status by chapter id; a chapter with none is missing.
  plans: Record<number, ChapterPlan>
  // Why planning could not be read, if it could not.
  planError: string
  // The open chapter and its live count; the other counts come from `load`.
  openId: number | undefined
  openWords: number
  load: () => Promise<{ stats: Map<number, DocStats> }>
  selected: number
  onSelect: (id: number) => void
  onOpen: (id: number) => void
  onAdd: () => void
  // The card field being edited.
  editing: { id: number; field: CardField } | null
  onEdit: (id: number, field: CardField | null) => void
  onRename: (id: number, title: string) => void
  onSynopsis: (id: number, synopsis: string) => void
  onStatus: (id: number, status: ChapterStatus | null) => void
  // Saving synopses and statuses.
  save: 'saved' | 'saving' | 'failed'
  // Another program changed the planning file: reload it, or write the writer's changes anyway.
  conflict: boolean
  onReload: () => void
  onKeepMine: () => void
}

// The book's chapters as index cards, in the order of book.json: the same order as the binder,
// read left to right, or right to left in Urdu. A card is the chapter itself, never a copy.
function Corkboard(props: Props): React.JSX.Element {
  const { chapters, titles, plans, openId, openWords, selected } = props
  const t = useStrings()
  const list = useRef<HTMLOListElement>(null)
  // Saved counts of the chapters other than the open one.
  const [counts, setCounts] = useState<Map<number, number> | null>(null)

  // The latest props for callbacks that stay the same, so a card renders again only if it changed.
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })
  const [calls] = useState(() => ({
    onOpen: (id: number) => latest.current.onOpen(id),
    onEdit: (id: number, field: CardField | null) => latest.current.onEdit(id, field),
    onRename: (id: number, title: string) => latest.current.onRename(id, title),
    onSynopsis: (id: number, synopsis: string) => latest.current.onSynopsis(id, synopsis),
    onStatus: (id: number, status: ChapterStatus | null) => latest.current.onStatus(id, status)
  }))

  // Read again when another chapter is opened: the one left has a saved count now.
  useEffect(() => {
    let current = true
    latest.current.load().then(
      ({ stats }) =>
        current && setCounts(new Map([...stats].map(([id, { words }]) => [id, words]))),
      () => current && setCounts(new Map())
    )
    return () => {
      current = false
    }
  }, [openId])

  const wordsOf = (id: number): number | null =>
    id === openId ? openWords : counts ? (counts.get(id) ?? null) : null
  const total = chapters.reduce((sum, id) => sum + (wordsOf(id) ?? 0), 0)

  const focusCard = (id: number): void =>
    list.current?.querySelector<HTMLElement>(`[data-card="${id}"] .card-title`)?.focus()

  // The board opens on the selected card, so the arrow keys work at once; a card field opened
  // with it (Edit Synopsis from the binder) keeps the focus.
  useEffect(() => {
    if (!list.current?.contains(document.activeElement)) focusCard(selected)
    // Only when the board appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Arrow keys move through the cards as they are drawn: ← and → swap in a right-to-left layout,
  // ↑ and ↓ go a row up or down.
  const onKey = (event: React.KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || !list.current) return
    if (!(event.target as Element).classList.contains('card-title')) return
    const rtl = getComputedStyle(list.current).direction === 'rtl'
    const cards = [...list.current.children] as HTMLElement[]
    const columns = cards.filter((card) => card.offsetTop === cards[0].offsetTop).length
    const step: Record<string, number> = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: columns,
      ArrowUp: -columns,
      Home: -chapters.length,
      End: chapters.length
    }
    if (!(event.key in step)) return
    event.preventDefault()
    const at = chapters.indexOf(selected) + step[event.key]
    focusCard(chapters[Math.max(0, Math.min(chapters.length - 1, at))])
  }

  return (
    <section aria-label={t.corkboard} className="flex min-h-0 flex-1 flex-col">
      <div className="corkboard-bar">
        <h2 className="text-[13px] font-semibold text-ink">{t.corkboard}</h2>
        <span className="text-[12px] text-ink-muted tabular-nums">
          {t.chapterCount(chapters.length)} · {t.words(total.toLocaleString(t.locale), total)}
        </span>
        <span className="text-[12px] text-ink-muted max-lg:hidden">{t.corkboardHint}</span>
        <span
          role="status"
          className={`ms-auto text-[12px] ${props.save === 'failed' ? 'text-danger' : 'text-ink-muted'}`}
        >
          {props.save !== 'saved' && { saving: t.saving, failed: t.notSaved }[props.save]}
        </span>
        <button type="button" className="btn h-7" onClick={props.onAdd}>
          <Icon name="plus" className="size-3.5" />
          {t.newChapter}
        </button>
      </div>
      {props.planError && (
        <p role="alert" className="corkboard-notice">
          {t.planUnreadable(props.planError)}
        </p>
      )}
      {props.conflict && (
        <p role="status" className="corkboard-notice flex items-center gap-3">
          <span>{t.planConflict}</span>
          <button type="button" className="btn h-7 shrink-0" onClick={props.onReload}>
            {t.reload}
          </button>
          <button type="button" className="btn h-7 shrink-0" onClick={props.onKeepMine}>
            {t.keepMine}
          </button>
        </p>
      )}
      <div className="corkboard">
        <ol ref={list} aria-label={t.chapters} className="cards" onKeyDown={onKey}>
          {chapters.map((id, index) => (
            <Card
              key={id}
              id={id}
              index={index + 1}
              title={titles[id] ?? ''}
              plan={plans[id] ?? noPlan}
              words={wordsOf(id)}
              selected={id === selected}
              editing={props.editing?.id === id ? props.editing.field : null}
              readOnly={props.planError !== ''}
              onSelect={props.onSelect}
              onMenu={onMenu}
              {...calls}
            />
          ))}
        </ol>
      </div>
    </section>
  )
}

export default Corkboard
