import { useEffect, useState } from 'react'
import { type CompileFile, compileDefaults, unsupported } from '../../../shared/compile'
import type { Book, ExportKind } from '../../../shared/types'
import { useStrings } from '../strings'
import Dialog from '../ui/Dialog'

interface Props {
  open: boolean
  book: Book
  // Saves, then counts the book's words on disk.
  countWords: () => Promise<number>
  onExport: (kind: ExportKind) => void
  onCompile: () => void
  onClose: () => void
}

function ExportDialog(props: Props): React.JSX.Element {
  const { open, book, countWords, onExport, onClose } = props
  const t = useStrings()
  const [words, setWords] = useState<number | null>(null)
  // The saved compile settings, for what each format leaves out; none while unreadable.
  const [settings, setSettings] = useState<CompileFile | null>(null)

  useEffect(() => {
    if (!open) return
    let current = true
    countWords().then(
      (count) => current && setWords(count),
      () => {}
    )
    window.api.book.readCompile().then(
      (read) => current && setSettings(read.file ?? compileDefaults),
      () => {}
    )
    return () => {
      current = false
      setWords(null)
      setSettings(null)
    }
    // Counted once each time the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const formats: [ExportKind, string, string][] = [
    ['pdf', t.exportPdf, t.exportPdfHint],
    ['docx', t.exportDocx, t.exportDocxHint],
    ['epub', t.exportEpub, t.exportEpubHint]
  ]
  const facts: [string, React.ReactNode][] = [
    [t.languageShort, t.language[book.lang] ?? book.lang],
    [t.chaptersShort, book.chapters.length.toLocaleString(t.locale)],
    [t.wordsShort, words === null ? '…' : words.toLocaleString(t.locale)]
  ]

  return (
    <Dialog open={open} title={t.exportTitle} onClose={onClose}>
      <p dir="auto" className="mb-3 truncate text-[17px] font-semibold">
        {book.title}
      </p>
      <dl className="mb-5 grid grid-cols-3 gap-px overflow-hidden rounded-[8px] border border-border bg-border">
        {facts.map(([name, value]) => (
          <div key={name} className="bg-surface px-3 py-2">
            <dt className="label">{name}</dt>
            <dd className="text-[15px] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-2">
        {formats.map(([kind, name, hint]) => (
          <button
            key={kind}
            type="button"
            className="flex items-center gap-4 rounded-[8px] border border-border px-4 py-3 text-start hover:border-accent hover:bg-accent-soft"
            onClick={() => {
              // Closed first, so the dialog is never part of a printed PDF.
              onClose()
              onExport(kind)
            }}
          >
            <span className="w-24 shrink-0 text-[14px] font-semibold">{name}</span>
            <span className="text-[13px] text-ink-muted">
              {hint}
              {settings && unsupported(settings, book.dir, kind).length > 0 && (
                <span className="block">
                  {t.studio.leftOut}{' '}
                  {unsupported(settings, book.dir, kind)
                    .map((feature) => t.studio.features[feature])
                    .join('; ')}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn mt-4"
        onClick={() => {
          onClose()
          props.onCompile()
        }}
      >
        {t.studio.open}…
      </button>
      <p className="mt-1 text-[12px] text-ink-muted">{t.studio.openHint}</p>
    </Dialog>
  )
}

export default ExportDialog
