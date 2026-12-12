import { useEffect, useState } from 'react'
import type { Book, ExportKind } from '../../../shared/types'
import { useStrings } from '../strings'
import Dialog from '../ui/Dialog'

interface Props {
  open: boolean
  book: Book
  // Saves, then counts the book's words on disk.
  countWords: () => Promise<number>
  onExport: (kind: ExportKind) => void
  onClose: () => void
}

function ExportDialog({ open, book, countWords, onExport, onClose }: Props): React.JSX.Element {
  const t = useStrings()
  const [words, setWords] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    let current = true
    countWords().then(
      (count) => current && setWords(count),
      () => {}
    )
    return () => {
      current = false
      setWords(null)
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
            <span className="text-[13px] text-ink-muted">{hint}</span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}

export default ExportDialog
