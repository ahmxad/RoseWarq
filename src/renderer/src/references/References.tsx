import { useEffect, useRef, useState } from 'react'
import { type Reference, type ReferenceKind } from '../../../shared/references'
import { type Place, placeKey } from '../../../shared/scenes'
import type { Book } from '../../../shared/types'
import type { Saver } from '../book/saver'
import { NoteFile } from '../inspector/Notes'
import { useStrings } from '../strings'
import Icon from '../ui/Icon'
import { type Outline, placeName } from './places'
import type { References as Refs } from './useReferences'

// A kind's list, or one reference of it.
export interface RefPage {
  kind: ReferenceKind
  id?: string
}

interface Props {
  page: RefPage
  refs: Refs
  book: Book
  outline: Outline
  notesSaver: Saver
  onPage: (page: RefPage) => void
  onAdd: (kind: ReferenceKind) => void
  onDelete: (id: string) => void
  onOpen: (place: Place) => void
  // Back to the manuscript.
  onBack: () => void
}

const aliasesOf = (text: string): string[] =>
  text
    .split(/[,،]/)
    .map((alias) => alias.trim())
    .filter(Boolean)

// The reference pages: a kind's list with a filter, and a reference's name, other names, notes and
// the chapters and scenes it is linked to. Escape goes back a page.
function References(props: Props): React.JSX.Element {
  const { page, refs } = props
  const t = useStrings()
  const reference = page.id && refs.file.references.find((each) => each.id === page.id)
  // A page change that removed the focused control (Delete) leaves the focus on this page, so
  // Escape and Tab still work here.
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!section.current?.contains(document.activeElement)) section.current?.focus()
  }, [page.kind, page.id])
  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label={t.references}
      className="flex min-h-0 flex-1 flex-col outline-none"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        event.preventDefault()
        if (reference) props.onPage({ kind: page.kind })
        else props.onBack()
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 px-8 py-8">
          {reference ? (
            <Profile key={reference.id} {...props} reference={reference} />
          ) : (
            <List {...props} />
          )}
        </div>
      </div>
      <p
        role="status"
        // Shown only while saving or after a failure; the status bar already says Saved.
        className={`shrink-0 border-t border-border-subtle px-4 py-1.5 text-[12px] empty:hidden ${
          refs.error || refs.save === 'failed' ? 'text-danger' : 'text-ink-muted'
        }`}
      >
        {refs.error
          ? t.refsUnreadable(refs.error)
          : { saved: '', saving: t.saving, failed: t.notSaved }[refs.save]}
      </p>
      {refs.conflict && (
        <p role="alert" className="notice flex shrink-0 items-center gap-2 px-4 py-2 text-[12px]">
          <span className="flex-1">{t.refsConflict}</span>
          {/* The banner goes with its buttons, so the focus stays on this page. */}
          <button
            type="button"
            className="btn h-7"
            onClick={() => {
              section.current?.focus()
              void refs.load()
            }}
          >
            {t.reload}
          </button>
          <button
            type="button"
            className="btn h-7"
            onClick={() => {
              section.current?.focus()
              refs.keepMine()
            }}
          >
            {t.keepMine}
          </button>
        </p>
      )}
    </section>
  )
}

function List({ page, refs, onPage, onAdd }: Props): React.JSX.Element {
  const t = useStrings()
  const kind = t.refKinds[page.kind]
  const [filter, setFilter] = useState('')
  const all = refs.file.references.filter((each) => each.kind === page.kind)
  const query = filter.trim().toLocaleLowerCase()
  const shown = all.filter((each) =>
    [each.name, ...each.aliases].some((name) => name.toLocaleLowerCase().includes(query))
  )

  return (
    <>
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-[20px] font-semibold">{kind.many}</h1>
        <button
          type="button"
          className="btn btn-primary h-8"
          disabled={refs.error !== ''}
          onClick={() => onAdd(page.kind)}
        >
          <Icon name="plus" />
          {kind.add}
        </button>
      </div>
      <input
        type="search"
        className="field h-8 px-2.5 text-[13px]"
        aria-label={t.refFilter}
        placeholder={t.refFilter}
        dir="auto"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {shown.length ? (
        <ul aria-label={kind.many} className="flex flex-col">
          {shown.map((each) => (
            <li key={each.id}>
              <button
                type="button"
                className="flex w-full items-baseline gap-3 rounded-[6px] px-2 py-2 text-start hover:bg-hover"
                onClick={() => onPage({ kind: page.kind, id: each.id })}
              >
                <bdi className="truncate text-[14px] font-medium">{each.name}</bdi>
                <bdi className="min-w-0 flex-1 truncate text-[12px] text-ink-muted">
                  {each.aliases.join('، ')}
                </bdi>
                <span className="shrink-0 text-[12px] text-ink-muted">
                  {t.refLinkCount(each.links.length)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink-muted">{all.length ? t.refNoMatch : t.refEmpty}</p>
      )}
    </>
  )
}

function Profile(props: Props & { reference: Reference }): React.JSX.Element {
  const { reference, refs } = props
  const t = useStrings()
  const kind = t.refKinds[reference.kind]
  const [name, setName] = useState(reference.name)
  // Renamed elsewhere (the navigator): the field follows.
  const [seen, setSeen] = useState(reference.name)
  if (reference.name !== seen) {
    setSeen(reference.name)
    if (name.trim() !== reference.name) setName(reference.name)
  }
  const [aliases, setAliases] = useState(reference.aliases.join('، '))
  // Changed elsewhere (reloaded from disk): the field follows, unless it already says the same.
  const [seenAliases, setSeenAliases] = useState(reference.aliases)
  if (reference.aliases !== seenAliases) {
    setSeenAliases(reference.aliases)
    if (aliasesOf(aliases).join('\n') !== reference.aliases.join('\n')) {
      setAliases(reference.aliases.join('، '))
    }
  }
  const readOnly = refs.error !== ''
  const update = (change: Partial<Reference>, now: boolean): void =>
    refs.change(
      (file) => ({
        ...file,
        references: file.references.map((each) =>
          each.id === reference.id ? { ...each, ...change } : each
        )
      }),
      now
    )
  const links = reference.links.flatMap((link) => {
    const label = placeName(t, props.outline, link)
    return label === null ? [] : [{ link, label }]
  })

  return (
    <>
      <button
        type="button"
        className="flex items-center gap-1 self-start text-[13px] text-ink-muted hover:text-ink"
        onClick={() => props.onPage({ kind: reference.kind })}
      >
        <Icon name="chevron" className="size-3.5 -scale-x-100 rtl:scale-x-100" />
        {kind.many}
      </button>
      <input
        className="field h-10 px-2.5 text-[20px] font-semibold"
        aria-label={t.refName}
        dir="auto"
        // The page is about this reference; a new one gets its name typed first.
        autoFocus
        readOnly={readOnly}
        value={name}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setName(e.target.value)
          // A reference always has a name: an empty field keeps the last one.
          if (e.target.value.trim()) update({ name: e.target.value.trim() }, false)
        }}
        onBlur={() => setName(reference.name)}
      />
      <label className="flex flex-col gap-1 text-[12px] text-ink-muted">
        {t.refAliases}
        <input
          className="field h-8 px-2.5 text-[13px] text-ink"
          dir="auto"
          placeholder={t.refAliasesHint}
          readOnly={readOnly}
          value={aliases}
          onChange={(e) => {
            setAliases(e.target.value)
            update({ aliases: aliasesOf(e.target.value) }, false)
          }}
        />
      </label>
      <h2 className="label mt-2">{t.refLinks}</h2>
      {links.length ? (
        <ul className="flex flex-col">
          {links.map(({ link, label }) => (
            <li key={placeKey({ id: link.chapter, scene: link.scene })}>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-start text-[13px] hover:bg-hover"
                onClick={() => props.onOpen({ id: link.chapter, scene: link.scene })}
              >
                <Icon name={link.scene ? 'scene' : 'book'} className="text-ink-muted" />
                <bdi className="truncate">{label}</bdi>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink-muted">{t.refNoLinks}</p>
      )}
      <h2 className="label mt-2">{t.notes}</h2>
      <div className="flex min-h-48 flex-col rounded-[8px] border border-border">
        <NoteFile
          key={reference.id}
          target={`ref:${reference.id}`}
          book={props.book}
          saver={props.notesSaver}
          label={t.refNotes(reference.name)}
        />
      </div>
      <button
        type="button"
        className="btn btn-danger h-8 self-start"
        disabled={readOnly}
        onClick={() => props.onDelete(reference.id)}
      >
        {t.refDelete}
      </button>
    </>
  )
}

export default References
