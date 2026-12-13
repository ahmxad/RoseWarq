import { useState } from 'react'
import type { Link, Reference } from '../../../shared/references'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'
import type { RefPage } from '../references/References'
import type { References } from '../references/useReferences'

interface Props {
  refs: References
  // The open chapter, and its scene the caret is in.
  chapter: number
  scene?: string
  chapterName: string
  sceneName?: string
  onShow: (page: RefPage) => void
}

const same = (a: Link, b: Link): boolean => a.chapter === b.chapter && a.scene === b.scene

// The Inspector's References: what the caret's scene and the open chapter are linked to. Links
// are made here by hand; nothing is detected in the text.
function Links(props: Props): React.JSX.Element {
  const { refs, chapter, scene } = props
  const t = useStrings()
  const all = refs.file.references
  const linked = (to: Link): Reference[] =>
    all.filter((each) => each.links.some((l) => same(l, to)))
  // Linked to the chapter itself, or to any of its scenes; each once.
  const inChapter = all.filter((each) => each.links.some((l) => l.chapter === chapter))

  const setLink = (id: string, to: Link, on: boolean): void =>
    refs.change((file) => ({
      ...file,
      references: file.references.map((each) =>
        each.id !== id
          ? each
          : {
              ...each,
              links: on
                ? [...each.links.filter((l) => !same(l, to)), to]
                : each.links.filter((l) => !same(l, to))
            }
      )
    }))

  const section = (title: string, to: Link, shown: Reference[]): React.JSX.Element => (
    <section aria-label={title} className="flex flex-col gap-1 px-3 py-3">
      <h3 dir="auto" className="label truncate px-1">
        {title}
      </h3>
      {shown.length === 0 && <p className="px-1 text-[12px] text-ink-muted">{t.linksNone}</p>}
      <ul className="flex flex-col">
        {shown.map((each) => {
          const direct = each.links.some((l) => same(l, to))
          return (
            <li key={each.id} className="group flex items-center gap-1">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 rounded-[6px] px-1 py-1 text-start text-[13px] hover:bg-hover"
                onClick={() => props.onShow({ kind: each.kind, id: each.id })}
              >
                <span className="shrink-0 text-[11px] text-ink-faint">
                  {t.refKinds[each.kind].one}
                </span>
                <bdi className="truncate">{each.name}</bdi>
              </button>
              {direct && (
                <button
                  type="button"
                  className="icon-btn size-6 shrink-0"
                  aria-label={t.unlink(each.name)}
                  title={t.unlink(each.name)}
                  disabled={refs.error !== ''}
                  onClick={() => setLink(each.id, to, false)}
                >
                  <Icon name="close" className="size-3.5" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <AddLink
        label={t.addReference}
        choices={all.filter((each) => !each.links.some((l) => same(l, to)))}
        disabled={refs.error !== ''}
        onPick={(id) => setLink(id, to, true)}
      />
    </section>
  )

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {scene !== undefined &&
        section(props.sceneName ?? '', { chapter, scene }, linked({ chapter, scene }))}
      {section(props.chapterName, { chapter }, inChapter)}
      {refs.error && (
        <p className="px-4 py-2 text-[12px] text-danger">{t.refsUnreadable(refs.error)}</p>
      )}
    </div>
  )
}

// "Add reference": a text field that filters every reference not linked here yet, by name or
// other name. ↑↓ choose, Enter links, Escape closes (WAI-ARIA combobox with a list).
function AddLink(props: {
  label: string
  choices: Reference[]
  disabled: boolean
  onPick: (id: string) => void
}): React.JSX.Element {
  const t = useStrings()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [list] = useState(() => `links-${Math.random().toString(36).slice(2)}`)
  const words = query.trim().toLocaleLowerCase()
  const shown = props.choices
    .filter((each) =>
      [each.name, ...each.aliases].some((name) => name.toLocaleLowerCase().includes(words))
    )
    .slice(0, 50)
  const at = Math.min(active, shown.length - 1)

  if (!open) {
    return (
      <button
        type="button"
        className="flex h-7 items-center gap-1.5 self-start rounded-[6px] px-1 text-[12px] text-ink-muted hover:bg-hover hover:text-ink"
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" className="size-3.5" />
        {props.label}
      </button>
    )
  }
  const pick = (id: string): void => {
    props.onPick(id)
    setQuery('')
    setOpen(false)
  }
  return (
    <div className="flex flex-col gap-1">
      <input
        // Opened by the writer to type a name.
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls={list}
        aria-activedescendant={at >= 0 ? `${list}-${at}` : undefined}
        aria-autocomplete="list"
        aria-label={props.label}
        className="field h-7 px-2 text-[12px]"
        dir="auto"
        placeholder={t.refFilter}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive(Math.min(at + 1, shown.length - 1))
          else if (e.key === 'ArrowUp') setActive(Math.max(at - 1, 0))
          else if (e.key === 'Enter' && at >= 0) pick(shown[at].id)
          else if (e.key === 'Escape') setOpen(false)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      />
      <ul id={list} role="listbox" aria-label={props.label} className="flex flex-col">
        {shown.map((each, i) => (
          <li
            key={each.id}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === at}
            className={`flex cursor-default items-center gap-2 rounded-[6px] px-2 py-1 text-[12px] ${
              i === at ? 'bg-accent-soft text-accent' : 'hover:bg-hover'
            }`}
            // Before the field's blur closes the list.
            onMouseDown={(e) => {
              e.preventDefault()
              pick(each.id)
            }}
          >
            <span className="shrink-0 text-[11px] text-ink-faint">{t.refKinds[each.kind].one}</span>
            <bdi className="truncate">{each.name}</bdi>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-2 py-1 text-[12px] text-ink-muted">
            {props.choices.length ? t.refNoMatch : t.linksNothingToAdd}
          </li>
        )}
      </ul>
    </div>
  )
}

export default Links
