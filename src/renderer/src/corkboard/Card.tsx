import { memo } from 'react'
import { type ChapterPlan, type ChapterStatus, statuses } from '../../../shared/plan'
import { firstStrongDir } from '../editor/direction'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'

export type CardField = 'title' | 'synopsis'

interface Props {
  id: number
  // Place in the book, from 1.
  index: number
  title: string
  plan: ChapterPlan
  // null while the count is being read.
  words: number | null
  // 0 for a plain chapter.
  scenes: number
  selected: boolean
  // The field being edited on this card, if any.
  editing: CardField | null
  // Planning cannot be saved (its file is damaged): synopsis and status are only shown.
  readOnly: boolean
  // A dragged card would be put before or after this one.
  drop: 'before' | 'after' | null
  // This card is being dragged.
  dragging: boolean
  onSelect: (id: number) => void
  onOpen: (id: number) => void
  // The card's menu, under `anchor`; `keyboard`: opened with a key.
  onMenu: (id: number, anchor: DOMRect, keyboard: boolean) => void
  // Starts editing a field, or ends it (null).
  onEdit: (id: number, field: CardField | null) => void
  onRename: (id: number, title: string) => void
  // Each change of the synopsis while it is edited.
  onSynopsis: (id: number, synopsis: string) => void
  onStatus: (id: number, status: ChapterStatus | null) => void
}

// The language a planning text is set in: Urdu in Nastaliq with room for its stacks.
const textLang = (text: string): 'ur' | 'en' => (firstStrongDir(text) === 'rtl' ? 'ur' : 'en')
// Any Arabic-script letter: the lines need Nastaliq's height even when the text starts in English.
const nastaliq = (text: string): boolean | undefined => /\p{Script=Arabic}/u.test(text) || undefined

// One chapter on the corkboard. The title button is the card's one stop for the arrow keys; Tab
// goes on to the selected card's synopsis, status and menu.
function Card(props: Props): React.JSX.Element {
  const { id, index, title, plan, words, selected, editing, readOnly } = props
  const t = useStrings()
  const name = title || t.chapter(index)
  const stop = selected ? 0 : -1
  // Ends the edit (blur), then the card's title takes the focus, so the arrow keys work again.
  const backToTitle = (from: HTMLElement): void => {
    const card = from.closest('li')
    from.blur()
    requestAnimationFrame(() => card?.querySelector<HTMLElement>('.card-title')?.focus())
  }

  return (
    <li
      data-card={id}
      className={`card ${selected ? 'card-selected' : ''} ${props.dragging ? 'card-dragging' : ''}`}
      data-drop={props.drop ?? undefined}
      // Any control of the card that gets the focus selects it.
      onFocus={() => props.onSelect(id)}
      // A click anywhere on the card selects it; its controls handle their own clicks.
      onClick={(event) => {
        if (!(event.target as Element).closest('button, select, textarea, input'))
          event.currentTarget.querySelector<HTMLElement>('.card-title')?.focus()
      }}
      onDoubleClick={(event) => {
        if (
          !(event.target as Element).closest('.card-synopsis, select, textarea, input, .card-more')
        )
          props.onOpen(id)
      }}
      onContextMenu={(event) => {
        if ((event.target as Element).closest('textarea, input')) return
        event.preventDefault()
        props.onMenu(id, new DOMRect(event.clientX, event.clientY, 0, 0), false)
      }}
    >
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="card-number">
          {String(index).padStart(2, '0')}
        </span>
        {editing === 'title' ? (
          <input
            // Opened by the writer to type the new title.
            autoFocus
            className="field card-title-input"
            aria-label={t.chapterTitle(index)}
            dir="auto"
            placeholder={t.chapter(index)}
            defaultValue={title}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              props.onRename(id, e.target.value)
              props.onEdit(id, null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.value = title
              if (e.key !== 'Enter' && e.key !== 'Escape') return
              // Escape ends the edit here, not focus mode or a menu.
              e.stopPropagation()
              backToTitle(e.currentTarget)
            }}
          />
        ) : (
          <button
            type="button"
            className="card-title card-text"
            lang={textLang(name)}
            dir="auto"
            tabIndex={stop}
            aria-label={title ? `${t.chapter(index)}: ${title}` : name}
            aria-describedby={`card-synopsis-${id} card-meta-${id}`}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              props.onOpen(id)
            }}
          >
            {name}
          </button>
        )}
        <button
          type="button"
          className="icon-btn card-more size-6 shrink-0"
          tabIndex={stop}
          aria-label={t.cardActions(name)}
          title={t.cardActions(name)}
          onClick={(event) =>
            props.onMenu(id, event.currentTarget.getBoundingClientRect(), event.detail === 0)
          }
        >
          <Icon name="more" className="size-4" />
        </button>
      </div>
      {editing === 'synopsis' ? (
        <textarea
          autoFocus
          className="card-synopsis card-synopsis-input card-text"
          lang={textLang(plan.synopsis)}
          data-nastaliq={nastaliq(plan.synopsis)}
          aria-label={t.synopsisOf(name)}
          placeholder={t.addSynopsis}
          defaultValue={plan.synopsis}
          // The caret at the end, where a writer goes on.
          onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
          onChange={(e) => props.onSynopsis(id, e.target.value)}
          onBlur={() => props.onEdit(id, null)}
          onKeyDown={(e) => {
            // Escape and Ctrl+Enter finish; the text is kept and saved either way.
            if (e.key !== 'Escape' && !(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) return
            e.preventDefault()
            e.stopPropagation()
            backToTitle(e.currentTarget)
          }}
        />
      ) : (
        <button
          type="button"
          className={`card-synopsis card-text ${plan.synopsis ? '' : 'card-empty'}`}
          lang={plan.synopsis ? textLang(plan.synopsis) : undefined}
          data-nastaliq={nastaliq(plan.synopsis)}
          tabIndex={stop}
          disabled={readOnly}
          aria-label={plan.synopsis ? t.editSynopsis : undefined}
          aria-describedby={plan.synopsis ? `card-synopsis-${id}` : undefined}
          onClick={() => props.onEdit(id, 'synopsis')}
        >
          {/* Also read as the description of the card's title. */}
          <span id={`card-synopsis-${id}`}>{plan.synopsis || t.addSynopsis}</span>
        </button>
      )}
      <div id={`card-meta-${id}`} className="card-footer">
        <span aria-hidden="true" className="status-dot" data-status={plan.status ?? 'none'} />
        <span className="card-status-wrap">
          <select
            className="card-status"
            tabIndex={stop}
            disabled={readOnly}
            aria-label={t.statusOf(name)}
            value={plan.status ?? ''}
            onChange={(e) => {
              const value = statuses.find((status) => status === e.target.value)
              props.onStatus(id, value ?? null)
            }}
          >
            <option value="">{t.statuses.none}</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {t.statuses[status]}
              </option>
            ))}
          </select>
        </span>
        {props.scenes > 0 && (
          <span className="ms-auto shrink-0 tabular-nums">{t.sceneCount(props.scenes)}</span>
        )}
        <span className={`${props.scenes > 0 ? '' : 'ms-auto '}shrink-0 tabular-nums`}>
          {words === null ? '…' : t.words(words.toLocaleString(t.locale), words)}
        </span>
      </div>
    </li>
  )
}

export default memo(Card)
