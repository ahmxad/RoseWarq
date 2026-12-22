import { useEffect, useRef, useState } from 'react'
import { type ChapterPlan, type ChapterStatus, noPlan } from '../../../shared/plan'
import type { SceneInfo } from '../../../shared/types'
import type { DocStats } from '../book/stats'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'
import { contextMenu } from '../ui/menus'
import Card, { type CardField } from './Card'
import { type Box, dropIndex, moved } from './drop'

// Where a card dropped at x, y in the window goes; `boxes` are the cards in the board's content.
const dropAt = (boxes: Box[], board: HTMLElement, x: number, y: number): number =>
  dropIndex(boxes, x, y + board.scrollTop, getComputedStyle(board).direction === 'rtl')

const onMenu = (id: number, anchor: DOMRect, keyboard: boolean): void =>
  void contextMenu('chapter', id, anchor, keyboard)

interface Props {
  chapters: number[]
  titles: Record<number, string>
  scenes: Record<number, SceneInfo[]>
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
  // A new order, after a drag; or one chapter one place earlier (-1) or later (1).
  onMove: (order: number[], id: number) => void
  onMoveBy: (id: number, offset: -1 | 1) => void
  // A new number: the selected card takes the focus (after New Chapter).
  focus: number
}

// The book's chapters as index cards, in the order of book.json: the same order as the binder,
// read left to right, or right to left in Urdu. A card is the chapter itself, never a copy.
function Corkboard(props: Props): React.JSX.Element {
  const { chapters, titles, plans, openId, openWords, selected } = props
  const t = useStrings()
  const list = useRef<HTMLOListElement>(null)
  const board = useRef<HTMLDivElement>(null)
  // The card pressed, where, and once it moved far enough to be a drag, the cards' boxes.
  const press = useRef<{ id: number; x: number; y: number; pointer: number; boxes?: Box[] } | null>(
    null
  )
  // The card being dragged, where it would go in book order, and the pointer.
  const [drag, setDrag] = useState<{ id: number; to: number; x: number; y: number } | null>(null)
  const dragging = drag !== null
  // The click a drag ends with is not a click on a card.
  const dragged = useRef(false)
  // The pointer during a drag, for scrolling near the board's edges.
  const pointer = useRef({ x: 0, y: 0 })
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

  useEffect(() => {
    if (props.focus) focusCard(latest.current.selected)
  }, [props.focus])

  // Arrow keys move through the cards as they are drawn: ← and → swap in a right-to-left layout,
  // ↑ and ↓ go a row up or down. With Alt they move the chapter, as in the binder.
  const onKey = (event: React.KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !list.current) return
    if (!(event.target as Element).classList.contains('card-title')) return
    const rtl = getComputedStyle(list.current).direction === 'rtl'
    if (event.altKey) {
      const later = { ArrowRight: !rtl, ArrowLeft: rtl, ArrowDown: true, ArrowUp: false }[event.key]
      if (later === undefined) return
      event.preventDefault()
      props.onMoveBy(selected, later ? 1 : -1)
      // Moving the card in the page can take the focus from it.
      requestAnimationFrame(() => focusCard(selected))
      return
    }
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

  // A press on a card becomes a drag once the pointer moves a few pixels, so a click or a double
  // click never moves anything. Never from a field, the status or the menu button.
  const onPointerDown = (event: React.PointerEvent): void => {
    dragged.current = false
    const card = (event.target as Element).closest<HTMLElement>('[data-card]')
    if (event.button !== 0 || !card) return
    if ((event.target as Element).closest('textarea, input, select, .card-more')) return
    const { clientX: x, clientY: y, pointerId: pointer } = event
    press.current = { id: Number(card.dataset.card), x, y, pointer }
  }

  const onPointerMove = (event: React.PointerEvent): void => {
    const pressed = press.current
    if (!pressed || event.pointerId !== pressed.pointer || !board.current || !list.current) return
    const { clientX: x, clientY: y } = event
    if (!pressed.boxes) {
      if (Math.hypot(x - pressed.x, y - pressed.y) < 6) return
      const top = board.current.scrollTop
      pressed.boxes = [...list.current.children].map((card) => {
        const { left, top: y, width, height } = card.getBoundingClientRect()
        return { left, top: y + top, width, height }
      })
      list.current.setPointerCapture(pressed.pointer)
    }
    event.preventDefault()
    pointer.current = { x, y }
    setDrag({ id: pressed.id, to: dropAt(pressed.boxes, board.current, x, y), x, y })
  }

  const onPointerUp = (event: React.PointerEvent): void => {
    const pressed = press.current
    press.current = null
    if (!pressed?.boxes || !board.current) return
    dragged.current = true
    setDrag(null)
    const to = dropAt(pressed.boxes, board.current, event.clientX, event.clientY)
    const order = moved(chapters, chapters.indexOf(pressed.id), to)
    if (String(order) === String(chapters)) return
    props.onMove(order, pressed.id)
    requestAnimationFrame(() => focusCard(pressed.id))
  }

  const cancelDrag = (): void => {
    press.current = null
    setDrag(null)
  }

  // While dragging: Escape puts the card back, and the board scrolls near its top and bottom edge.
  useEffect(() => {
    if (!dragging) return
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      press.current = null
      setDrag(null)
    }
    let frame = 0
    const scroll = (): void => {
      const el = board.current
      const boxes = press.current?.boxes
      const { x, y } = pointer.current
      if (el && boxes) {
        const { top, bottom } = el.getBoundingClientRect()
        const speed = y < top + 48 ? -12 : y > bottom - 48 ? 12 : 0
        if (speed) {
          el.scrollTop += speed
          setDrag((old) => old && { ...old, to: dropAt(boxes, el, x, y) })
        }
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    window.addEventListener('keydown', onEscape, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onEscape, true)
    }
  }, [dragging])

  // The insertion mark: before the card at the drop place, or after the last one. None where the
  // card would not move.
  const from = drag ? chapters.indexOf(drag.id) : -1
  const dropOf = (index: number): 'before' | 'after' | null => {
    if (!drag || drag.to === from || drag.to === from + 1) return null
    if (index === drag.to) return 'before'
    return drag.to === chapters.length && index === chapters.length - 1 ? 'after' : null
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
        <p role="alert" className="notice corkboard-notice">
          {t.planUnreadable(props.planError)}
        </p>
      )}
      {props.conflict && (
        <p role="status" className="notice corkboard-notice flex items-center gap-3">
          <span>{t.planConflict}</span>
          <button type="button" className="btn h-7 shrink-0" onClick={props.onReload}>
            {t.reload}
          </button>
          <button type="button" className="btn h-7 shrink-0" onClick={props.onKeepMine}>
            {t.keepMine}
          </button>
        </p>
      )}
      <div ref={board} className={`corkboard ${drag ? 'corkboard-dragging' : ''}`}>
        <ol
          ref={list}
          aria-label={t.chapters}
          className="cards"
          onKeyDown={onKey}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={cancelDrag}
          onLostPointerCapture={() => press.current?.boxes && cancelDrag()}
          onClickCapture={(event) => {
            if (!dragged.current) return
            dragged.current = false
            event.stopPropagation()
          }}
        >
          {chapters.map((id, index) => (
            <Card
              key={id}
              id={id}
              index={index + 1}
              title={titles[id] ?? ''}
              plan={plans[id] ?? noPlan}
              words={wordsOf(id)}
              scenes={props.scenes[id]?.length ?? 0}
              selected={id === selected}
              editing={props.editing?.id === id ? props.editing.field : null}
              readOnly={props.planError !== ''}
              drop={dropOf(index)}
              dragging={drag?.id === id}
              onSelect={props.onSelect}
              onMenu={onMenu}
              {...calls}
            />
          ))}
        </ol>
      </div>
      {drag && (
        // Follows the pointer: the card's number and title.
        <div aria-hidden="true" className="card-ghost" style={{ left: drag.x, top: drag.y }}>
          <span className="card-number">{String(from + 1).padStart(2, '0')}</span>
          <span dir="auto" className="truncate">
            {titles[drag.id] || t.chapter(from + 1)}
          </span>
        </div>
      )}
    </section>
  )
}

export default Corkboard
