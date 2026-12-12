import { useEffect, useState } from 'react'
import type { Snapshot } from '../../../shared/types'
import { type DiffLine, diffLines } from '../book/diff'
import { firstStrongDir } from '../editor/direction'
import { errorText } from '../errors'
import { type Strings, useStrings } from '../strings'
import Dialog from '../ui/Dialog'

interface Props {
  chapterId: number
  chapterName: string
  // Changes when the open chapter is loaded again (restore, Replace All), so the list reloads.
  revision: number
  // Saves the open chapter; throws if it cannot be saved now.
  prepare: () => Promise<void>
  // Puts the snapshot back; `mtime` is the time of the chapter file it was compared with.
  restore: (snapshot: string, mtime: number) => Promise<void>
  readOnly: boolean
}

interface Comparison {
  snapshot: Snapshot
  diff: DiffLine[] | null
  intact: boolean
  mtime: number
}

const lang = (text: string): 'ur' | 'en' => (firstStrongDir(text) === 'rtl' ? 'ur' : 'en')

const when = (iso: string, t: Strings): string =>
  new Date(iso).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' })

function label(snapshot: Snapshot, all: Snapshot[], t: Strings): string {
  if (snapshot.reason === 'replace') return t.beforeReplace(snapshot.chapters ?? 1)
  if (snapshot.reason === 'restore') {
    const restored = all.find((s) => s.id === snapshot.restored)
    return t.beforeRestore(restored ? restored.title || when(restored.created, t) : '…')
  }
  return snapshot.title || t.snapshot
}

// Isolated left to right, so an Urdu interface does not show "KB 0.3".
const size = (bytes: number, t: Strings): string =>
  `\u2066${(bytes / 1024).toLocaleString(t.locale, { maximumFractionDigits: 1 })} KB\u2069`

// A paragraph's direction marker: RoseWarq's own, not the writer's text.
const MARKER = /^[ >]*(?:(?:[-+*]|\d+[.)]) +)*<!-- rw lang=[a-z]+ dir=(?:ltr|rtl) -->$/

// The chapter's snapshots: take one, compare one with the current text, restore or delete it.
function Snapshots(props: Props): React.JSX.Element {
  const { chapterId, revision, prepare, readOnly } = props
  const t = useStrings()
  const [list, setList] = useState<Snapshot[] | null>(null)
  const [title, setTitle] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [comparing, setComparing] = useState<Comparison | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [onlyChanges, setOnlyChanges] = useState(true)
  const [message, setMessage] = useState<{ text: string; danger?: boolean } | null>(null)
  const [working, setWorking] = useState(false)

  const reload = (): Promise<void> =>
    window.api.book.listSnapshots(chapterId).then(setList, (e) => {
      setList([])
      setMessage({ text: errorText(e), danger: true })
    })

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, revision])

  // Runs one action at a time and shows its outcome.
  const act = async (run: () => Promise<string | void>): Promise<void> => {
    setWorking(true)
    setMessage(null)
    try {
      const done = await run()
      if (done) setMessage({ text: done })
    } catch (e) {
      setMessage({ text: errorText(e), danger: true })
    } finally {
      setWorking(false)
    }
  }

  const take = (): Promise<void> =>
    act(async () => {
      await prepare()
      const snapshot = await window.api.book.createSnapshot(chapterId, title)
      setTitle('')
      setList((old) => [snapshot, ...(old ?? [])])
      return t.snapshotTaken
    })

  const compare = (snapshot: Snapshot, restore: boolean): Promise<void> =>
    act(async () => {
      await prepare()
      const [{ text, intact }, current] = await Promise.all([
        window.api.book.readSnapshot(chapterId, snapshot.id),
        window.api.book.readChapter(chapterId)
      ])
      setConfirming(restore)
      setComparing({ snapshot, intact, diff: diffLines(text, current.text), mtime: current.mtime })
    })

  const restore = (): Promise<void> =>
    act(async () => {
      const { snapshot, mtime } = comparing!
      try {
        await props.restore(snapshot.id, mtime)
      } finally {
        setComparing(null)
        await reload()
      }
      return t.restored
    })

  const remove = (snapshot: Snapshot): Promise<void> =>
    act(async () => {
      await window.api.book.removeSnapshot(chapterId, snapshot.id)
      setDeleting(false)
      setSelected(null)
      await reload()
    })

  const total = (list ?? []).reduce((sum, s) => sum + s.bytes, 0)
  // Blank lines and direction markers only shape the Markdown, so they are not shown.
  const shown = comparing?.diff?.filter(
    (line) => line.text.trim() && !MARKER.test(line.text) && !(line.kind === 'same' && onlyChanges)
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        className="grid gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          void take()
        }}
      >
        <input
          dir="auto"
          className="field w-full"
          aria-label={t.snapshotTitle}
          placeholder={t.snapshotTitle}
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={readOnly || working}>
          {t.takeSnapshot}
        </button>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-live="polite">
        {message && (
          <p
            role={message.danger ? 'alert' : 'status'}
            className={`px-2 pb-2 text-[13px] ${message.danger ? 'text-danger' : 'text-ink-muted'}`}
          >
            {message.text}
          </p>
        )}
        {list?.length === 0 && <p className="px-2 text-[13px] text-ink-muted">{t.snapshotsHint}</p>}
        <ol aria-label={t.snapshots}>
          {list?.map((snapshot) => {
            const open = selected === snapshot.id
            return (
              <li key={snapshot.id} className="rounded-[6px] hover:bg-hover">
                <button
                  type="button"
                  aria-expanded={open}
                  className="grid w-full gap-0.5 px-2 py-2 text-start"
                  onClick={() => {
                    setSelected(open ? null : snapshot.id)
                    setDeleting(false)
                  }}
                >
                  <span dir="auto" className="truncate text-[13px] font-medium">
                    {label(snapshot, list, t)}
                  </span>
                  <span className="flex gap-2 text-[12px] text-ink-muted">
                    <span>{when(snapshot.created, t)}</span>
                    <span className="ms-auto tabular-nums">{size(snapshot.bytes, t)}</span>
                  </span>
                  {snapshot.reason !== 'manual' && (
                    <span className="text-[12px] text-ink-muted">{t.automatic}</span>
                  )}
                  {snapshot.damaged && (
                    <span className="text-[12px] text-warning">{t.snapshotDamaged}</span>
                  )}
                </button>
                {open && !deleting && (
                  <div className="flex flex-wrap gap-1 px-2 pb-2">
                    <button
                      type="button"
                      className="btn h-7"
                      disabled={working}
                      onClick={() => compare(snapshot, false)}
                    >
                      {t.compare}
                    </button>
                    <button
                      type="button"
                      className="btn h-7"
                      disabled={working || readOnly}
                      onClick={() => compare(snapshot, true)}
                    >
                      {t.restoreEllipsis}
                    </button>
                    <button
                      type="button"
                      className="btn ms-auto h-7 text-danger"
                      disabled={working}
                      onClick={() => setDeleting(true)}
                    >
                      {t.deleteEllipsis}
                    </button>
                  </div>
                )}
                {open && deleting && (
                  <div className="grid gap-2 px-2 pb-2">
                    <p className="text-[12px] text-warning">{t.deleteSnapshotWarning}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-primary h-7"
                        disabled={working}
                        onClick={() => remove(snapshot)}
                      >
                        {t.deleteSnapshot}
                      </button>
                      <button type="button" className="btn h-7" onClick={() => setDeleting(false)}>
                        {t.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </div>
      {!!list?.length && (
        <p className="shrink-0 border-t border-border-subtle px-4 py-1.5 text-[12px] text-ink-muted">
          {t.snapshotCount(list.length, size(total, t))}
        </p>
      )}
      <Dialog
        open={comparing !== null}
        wide
        title={t.compareTitle(props.chapterName)}
        onClose={() => setComparing(null)}
      >
        {comparing && (
          <div className="grid gap-3">
            <p className="flex flex-wrap gap-x-4 text-[13px]">
              <span>
                <span className="font-mono text-danger">−</span>{' '}
                <bdi>{label(comparing.snapshot, list ?? [], t)}</bdi>,{' '}
                {when(comparing.snapshot.created, t)}
              </span>
              <span>
                <span className="font-mono text-success">+</span> {t.currentText}
              </span>
            </p>
            {!comparing.intact && <p className="text-[13px] text-warning">{t.snapshotNotIntact}</p>}
            {comparing.diff === null ? (
              <p className="text-[13px] text-ink-muted">{t.tooLargeToCompare}</p>
            ) : (
              <>
                <label className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={onlyChanges}
                    onChange={(e) => setOnlyChanges(e.target.checked)}
                  />
                  {t.onlyChanges}
                </label>
                {shown!.some((line) => line.kind !== 'same') ? (
                  <ol
                    aria-label={t.differences}
                    className="max-h-[55vh] overflow-y-auto rounded-[6px] border border-border bg-surface py-1"
                  >
                    {shown!.map((line, i) => (
                      <li
                        key={i}
                        className={`flex gap-2 px-2 ${
                          line.kind === 'add'
                            ? 'bg-success/10'
                            : line.kind === 'remove'
                              ? 'bg-danger/10'
                              : ''
                        }`}
                      >
                        <span
                          aria-label={
                            line.kind === 'add' ? t.added : line.kind === 'remove' ? t.removed : ''
                          }
                          className={`w-3 shrink-0 font-mono text-[13px] leading-[1.9] ${
                            line.kind === 'add' ? 'text-success' : 'text-danger'
                          }`}
                        >
                          {{ add: '+', remove: '−', same: '' }[line.kind]}
                        </span>
                        <span
                          lang={lang(line.text)}
                          dir="auto"
                          className="snippet min-w-0 flex-1 break-words whitespace-pre-wrap"
                        >
                          {line.text || ' '}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-[13px] text-ink-muted">{t.noDifferences}</p>
                )}
              </>
            )}
            {confirming ? (
              <div className="grid gap-2 border-t border-border-subtle pt-3">
                <p className="text-[13px] text-warning">{t.restoreWarning}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={working || readOnly}
                    onClick={restore}
                  >
                    {t.restore}
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirming(false)}>
                    {t.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end border-t border-border-subtle pt-3">
                <button
                  type="button"
                  className="btn"
                  disabled={readOnly}
                  onClick={() => setConfirming(true)}
                >
                  {t.restoreEllipsis}
                </button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  )
}

export default Snapshots
