import { useState } from 'react'
import { errorText } from '../errors'
import { type Strings, useStrings } from '../strings'
import Dialog from '../ui/Dialog'
import Icon from '../ui/Icon'
import { chapterText, cleanTitle, type ImportItem, type ImportWarning } from './importFile'

type Prepared = ImportItem | { name: string; error: string }

interface Row {
  // Its place in the list the writer picked, as a stable key.
  key: number
  item: Prepared
  title: string
  include: boolean
}

interface Props {
  // The picked files, prepared; null while the dialog is closed.
  items: Prepared[] | null
  // Titles of the book's chapters, to warn about a repeated one.
  titles: string[]
  // Adds the chapter files after the book's chapters; throws if nothing was added.
  onImport: (chapters: { text: string; title: string }[]) => Promise<void>
  onClose: () => void
}

const isItem = (item: Prepared): item is ImportItem => !('error' in item)

function warningText(warning: ImportWarning, t: Strings): string {
  switch (warning.kind) {
    case 'frontMatter':
      return t.importFrontMatter(warning.keys.join(', '))
    case 'language':
      return t.importLanguage(warning.lang)
    case 'lossy':
      return t.importLossy
    case 'changed':
      return t.importChanged
    case 'empty':
      return t.importEmpty
  }
}

// The preview of an import: each file's title, order and whether to import it. Nothing is added
// to the book until the writer confirms.
function ImportDialog({ items, titles, onImport, onClose }: Props): React.JSX.Element {
  const t = useStrings()
  const [rows, setRows] = useState<Row[]>([])
  const [shown, setShown] = useState<Prepared[] | null>(null)
  const [working, setWorking] = useState(false)
  const [failure, setFailure] = useState('')

  // A new set of files starts a new preview.
  if (items !== shown) {
    setShown(items)
    setFailure('')
    setRows(
      (items ?? []).map((item, key) => ({
        key,
        item,
        title: isItem(item) ? item.title : '',
        include: isItem(item)
      }))
    )
  }

  const update = (key: number, change: Partial<Row>): void =>
    setRows((old) => old.map((row) => (row.key === key ? { ...row, ...change } : row)))
  const move = (from: number, to: number): void =>
    setRows((old) => {
      const next = [...old]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })

  const chosen = rows.filter((row) => row.include && isItem(row.item))
  const count = (title: string, list: string[]): number =>
    list.filter((other) => other === cleanTitle(title)).length
  const allTitles = [...titles, ...chosen.map((row) => cleanTitle(row.title))]

  const confirm = async (): Promise<void> => {
    setWorking(true)
    setFailure('')
    try {
      await onImport(
        chosen.map(({ item, title }) => ({
          text: chapterText(item as ImportItem, title),
          title: cleanTitle(title)
        }))
      )
    } catch (e) {
      setFailure(errorText(e))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Dialog open={items !== null} wide title={t.importTitle} onClose={onClose}>
      <p className="mb-3 text-[13px] text-ink-muted">{t.importNote}</p>
      <ol className="grid max-h-[60vh] gap-2 overflow-y-auto" aria-label={t.importTitle}>
        {rows.map((row, index) => {
          const { item } = row
          const warnings = isItem(item) ? item.warnings.map((w) => warningText(w, t)) : []
          if (row.include && row.title && count(row.title, allTitles) > 1) {
            warnings.push(t.importDuplicate)
          }
          return (
            <li
              key={row.key}
              className={`grid gap-1.5 rounded-[8px] border border-border p-3 ${
                row.include ? '' : 'opacity-70'
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  aria-label={t.importInclude(item.name)}
                  checked={row.include}
                  disabled={!isItem(item)}
                  onChange={(e) => update(row.key, { include: e.target.checked })}
                />
                <input
                  dir="auto"
                  className="field min-w-0 flex-1"
                  aria-label={t.importChapterTitle(item.name)}
                  value={row.title}
                  disabled={!isItem(item) || !row.include}
                  onChange={(e) => update(row.key, { title: e.target.value })}
                />
                <button
                  type="button"
                  className="icon-btn size-7"
                  aria-label={t.importMoveUp(item.name)}
                  title={t.importMoveUp(item.name)}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <Icon name="up" />
                </button>
                <button
                  type="button"
                  className="icon-btn size-7"
                  aria-label={t.importMoveDown(item.name)}
                  title={t.importMoveDown(item.name)}
                  disabled={index === rows.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <Icon name="down" />
                </button>
              </div>
              <p className="flex flex-wrap gap-x-3 text-[12px] text-ink-muted">
                <bdi className="font-medium">{item.name}</bdi>
                {isItem(item) && (
                  <>
                    <span>{item.format === 'md' ? t.importMarkdown : t.importText}</span>
                    <span>{t.words(item.words.toLocaleString(t.locale), item.words)}</span>
                    <span>{item.dir === 'rtl' ? t.rtl : t.ltr}</span>
                  </>
                )}
              </p>
              {isItem(item) && item.excerpt && (
                <p
                  lang={item.dir === 'rtl' ? 'ur' : 'en'}
                  dir="auto"
                  className="snippet line-clamp-2 text-ink-muted"
                >
                  {item.excerpt}
                </p>
              )}
              {!isItem(item) && <p className="text-[12px] text-danger">{item.error}</p>}
              {warnings.map((warning) => (
                <p key={warning} className="text-[12px] text-warning">
                  {warning}
                </p>
              ))}
            </li>
          )
        })}
      </ol>
      {failure && (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {failure}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!chosen.length || working}
          onClick={confirm}
        >
          {chosen.length ? t.importAction(chosen.length) : t.importNothing}
        </button>
      </div>
    </Dialog>
  )
}

export default ImportDialog
