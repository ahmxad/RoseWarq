import { memo } from 'react'
import type { ChapterPlan } from '../../../shared/plan'
import { firstStrongDir } from '../editor/direction'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'

interface Props {
  id: number
  // Place in the book, from 1.
  index: number
  title: string
  plan: ChapterPlan
  // null while the count is being read.
  words: number | null
  selected: boolean
  onSelect: (id: number) => void
  onOpen: (id: number) => void
  // The card's menu, under `anchor`; `keyboard`: opened with a key.
  onMenu: (id: number, anchor: DOMRect, keyboard: boolean) => void
}

// The language a planning text is set in: Urdu in Nastaliq with room for its stacks.
const textLang = (text: string): 'ur' | 'en' => (firstStrongDir(text) === 'rtl' ? 'ur' : 'en')

// One chapter on the corkboard. The title button is the card's one stop for Tab and arrow keys.
function Card(props: Props): React.JSX.Element {
  const { id, index, title, plan, words, selected } = props
  const t = useStrings()
  const name = title || t.chapter(index)
  const status = plan.status ?? 'none'
  return (
    <li
      data-card={id}
      className={`card ${selected ? 'card-selected' : ''}`}
      // A click anywhere on the card selects it; its controls handle their own clicks.
      onClick={(event) => {
        if (!(event.target as Element).closest('button, select, textarea'))
          event.currentTarget.querySelector<HTMLElement>('.card-title')?.focus()
      }}
      onDoubleClick={() => props.onOpen(id)}
      onContextMenu={(event) => {
        event.preventDefault()
        props.onMenu(id, new DOMRect(event.clientX, event.clientY, 0, 0), false)
      }}
    >
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="card-number">
          {String(index).padStart(2, '0')}
        </span>
        <button
          type="button"
          className="card-title card-text"
          lang={textLang(name)}
          dir="auto"
          tabIndex={selected ? 0 : -1}
          aria-label={title ? `${t.chapter(index)}: ${title}` : name}
          aria-describedby={`card-meta-${id}`}
          onFocus={() => props.onSelect(id)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            props.onOpen(id)
          }}
        >
          {name}
        </button>
        <button
          type="button"
          className="icon-btn card-more size-6 shrink-0"
          tabIndex={selected ? 0 : -1}
          aria-label={t.cardActions(name)}
          title={t.cardActions(name)}
          onClick={(event) =>
            props.onMenu(id, event.currentTarget.getBoundingClientRect(), event.detail === 0)
          }
        >
          <Icon name="more" className="size-4" />
        </button>
      </div>
      {plan.synopsis ? (
        <p className="card-synopsis card-text" lang={textLang(plan.synopsis)}>
          {plan.synopsis}
        </p>
      ) : (
        <p className="card-synopsis card-empty">{t.addSynopsis}</p>
      )}
      <div id={`card-meta-${id}`} className="card-footer">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="status-dot" data-status={status} />
          {t.statuses[status]}
        </span>
        <span className="ms-auto tabular-nums">
          {words === null ? '…' : t.words(words.toLocaleString(t.locale), words)}
        </span>
      </div>
    </li>
  )
}

export default memo(Card)
