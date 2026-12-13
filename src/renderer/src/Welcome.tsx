import { useEffect, useState } from 'react'
import languages from '../../shared/languages.json'
import { type UiLang, uiLangs } from '../../shared/settings'
import type { RecentBook } from '../../shared/types'
import logo from './assets/logo.png'
import { errorText } from './errors'
import { useStrings } from './strings'
import Dialog from './ui/Dialog'
import Icon from './ui/Icon'
import { contextMenu, useOpenMenu } from './ui/menus'

interface Props {
  uiLang: UiLang
  recent: string[]
  // English fonts a book can use; the first is the default.
  fonts: string[]
  error: string
  // The recent book whose deletion waits for an answer.
  deleting: string | null
  onCreate: (lang: string, title: string, font: string) => void
  onOpen: () => void
  onOpenRecent: (folder: string) => void
  onUiLang: (lang: UiLang) => void
  onSettings: () => void
  onDeleteClose: () => void
  // Moves the book to the Trash; rejects with the reason when it could not.
  onTrash: (folder: string) => Promise<void>
}

const ownName = { en: 'English', ur: 'اردو' }

const folderName = (folder: string): string => folder.split(/[\\/]/).filter(Boolean).at(-1) ?? ''

// The last two parts of a path, enough to tell books apart.
const shortPath = (folder: string): string => {
  const parts = folder.split(/[\\/]/).filter(Boolean)
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : folder
}

const nameOf = (book: RecentBook): string => (book.broken ? folderName(book.folder) : book.title)
const fontName = (font: string): string => font.replace(' Variable', '')

const segment =
  'cursor-pointer rounded-[5px] px-3 py-1 text-center text-[13px] text-ink-muted hover:text-ink has-checked:bg-accent-soft has-checked:font-medium has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent'

function Welcome(props: Props): React.JSX.Element {
  const t = useStrings()
  const [title, setTitle] = useState('')
  const [lang, setLang] = useState('ur')
  const [font, setFont] = useState(props.fonts[0])
  const [books, setBooks] = useState<RecentBook[] | null>(null)
  const [help, setHelp] = useState(false)
  // The folder of the book whose menu is open, if any.
  const menuFor = useOpenMenu()?.group
  const [trashing, setTrashing] = useState(false)
  const [failure, setFailure] = useState('')

  // Read again whenever the list changes (a book opened, or one removed after failing to open).
  const recentKey = props.recent.join('\n')
  useEffect(() => {
    let current = true
    window.api.book.recentInfo().then(
      (info) => current && setBooks(info),
      () => current && setBooks([])
    )
    return () => {
      current = false
    }
  }, [recentKey])

  const showActions = (book: RecentBook, anchor: DOMRect, keyboard: boolean): void => {
    void contextMenu('recent', book.folder, anchor, keyboard, nameOf(book))
  }

  const deleting = books?.find((book) => book.folder === props.deleting)
  const closeDelete = (): void => {
    setFailure('')
    props.onDeleteClose()
  }
  const trash = async (folder: string): Promise<void> => {
    setTrashing(true)
    setFailure('')
    try {
      await props.onTrash(folder)
    } catch (e) {
      setFailure(errorText(e))
    } finally {
      setTrashing(false)
    }
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[64rem] px-6 pt-12 pb-12 sm:px-10">
        <div className="mb-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-center gap-3.5">
            {/* Decorative: the title next to it already names the app. */}
            <img src={logo} alt="" width={48} height={48} className="logo shrink-0" />
            <div className="min-w-0">
              <h1
                lang="en"
                className="font-['Lora_Variable'] text-[28px] leading-tight font-semibold tracking-tight"
              >
                RoseWarq
              </h1>
              <p className="mt-0.5 text-[14px] text-ink-muted">{t.tagline}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div
              role="radiogroup"
              aria-label={t.interfaceLanguage}
              className="inline-flex rounded-[7px] border border-border bg-elevated p-0.5"
            >
              {uiLangs.map((code) => (
                <label key={code} lang={code} className={segment}>
                  <input
                    type="radio"
                    name="welcome-ui-lang"
                    className="sr-only"
                    checked={props.uiLang === code}
                    onChange={() => props.onUiLang(code)}
                  />
                  {ownName[code]}
                </label>
              ))}
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={t.settings}
              title={t.settings}
              onClick={props.onSettings}
            >
              <Icon name="settings" />
            </button>
          </div>
        </div>

        {props.error && (
          <p
            role="alert"
            className="mb-6 rounded-[8px] border border-danger/40 bg-danger/5 px-4 py-2.5 text-[13px] text-danger"
          >
            {props.error}
          </p>
        )}

        <div className="grid items-start gap-x-10 gap-y-10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <form
            aria-labelledby="new-book"
            className="grid gap-5 rounded-[12px] border border-border-subtle bg-surface p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
            onSubmit={(e) => {
              e.preventDefault()
              props.onCreate(lang, title, font)
            }}
          >
            <div className="flex items-center justify-between">
              <h2 id="new-book" className="text-[16px] font-semibold">
                {t.newBook}
              </h2>
              <button
                type="button"
                className="icon-btn -me-2"
                aria-label={t.helpTitle}
                title={t.helpTitle}
                onClick={() => setHelp(true)}
              >
                <Icon name="info" />
              </button>
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="book-title" className="label">
                {t.bookTitle}
              </label>
              <input
                id="book-title"
                className="field h-10 px-3 text-[15px]"
                dir="auto"
                required
                autoComplete="off"
                aria-describedby="book-title-hint"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <p id="book-title-hint" className="text-[12px] text-ink-muted">
                {t.titleHint}
              </p>
            </div>

            <fieldset className="grid gap-1.5">
              <legend className="label mb-1.5">{t.bookLanguage}</legend>
              <div className="grid grid-cols-2 rounded-[7px] border border-border bg-elevated p-0.5">
                {languages.map((l) => (
                  <label key={l.code} className={segment}>
                    <input
                      type="radio"
                      name="book-lang"
                      className="sr-only"
                      checked={lang === l.code}
                      onChange={() => setLang(l.code)}
                    />
                    {t.language[l.code]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-1.5">
              <p className="label">{t.preview}</p>
              {/* The book's two scripts as they will look, in the chosen English font. */}
              <div aria-hidden="true" className="rounded-[8px] bg-canvas/60 px-5 py-3">
                <p
                  lang="ur"
                  dir="rtl"
                  className="font-['Noto_Nastaliq_Urdu'] text-[21px] leading-[2.1]"
                >
                  شام کو سب برگد کے نیچے بیٹھ کر کہانیاں سناتے۔
                </p>
                <p
                  lang="en"
                  dir="ltr"
                  data-preview-font={font}
                  className="text-[17px] leading-[1.8]"
                  style={{ fontFamily: `'${font}', 'Noto Nastaliq Urdu'` }}
                >
                  In the evening they sat under the old tree and told stories.
                </p>
              </div>
            </div>

            {/* Closed by default: the default font suits most books, and its name shows here. */}
            <details className="group/typo -mx-2 rounded-[8px] px-2">
              <summary className="-mx-2 flex h-8 cursor-pointer list-none items-center gap-2 rounded-[6px] px-2 text-[13px] font-medium select-none hover:bg-hover [&::-webkit-details-marker]:hidden">
                <Icon
                  name="chevron"
                  className="size-3.5 text-ink-muted group-open/typo:rotate-90 motion-safe:transition-transform rtl:-scale-x-100 rtl:group-open/typo:-rotate-90"
                />
                {t.typography}
                <span className="ms-auto truncate text-[12px] font-normal text-ink-muted">
                  {fontName(font)}
                </span>
              </summary>
              <div className="grid gap-3 ps-[22px] pt-2 pb-1">
                <label className="grid gap-1.5">
                  <span className="label">{t.englishFont}</span>
                  <select className="field" value={font} onChange={(e) => setFont(e.target.value)}>
                    {props.fonts.map((name) => (
                      <option key={name} value={name}>
                        {fontName(name)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-[12px] text-ink-muted">{t.urduFontNote}</p>
              </div>
            </details>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-subtle pt-5">
              <button type="submit" className="btn btn-primary h-9 px-5">
                {t.createBook}
              </button>
              <span className="min-w-[12rem] flex-1 text-[12px] text-ink-muted">
                {t.createHint}
              </span>
            </div>
          </form>

          <section aria-labelledby="recent-books" className="grid gap-4 md:pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="recent-books" className="text-[16px] font-semibold">
                {t.recentBooks}
              </h2>
              <button
                type="button"
                className="btn h-9 px-4"
                title={t.openHint}
                aria-describedby="open-hint"
                onClick={props.onOpen}
              >
                {t.openBook}
              </button>
            </div>
            <p id="open-hint" className="-mt-2 text-[12px] text-ink-muted">
              {t.openHint}
            </p>
            {books && books.length === 0 && (
              <p className="rounded-[8px] border border-dashed border-border px-4 py-6 text-center text-[13px] text-ink-muted">
                {t.noRecent}
              </p>
            )}
            {!!books?.length && (
              <ul className="-mx-2 grid gap-0.5">
                {books.map((book) => (
                  <li
                    key={book.folder}
                    className="flex items-center rounded-[8px] hover:bg-hover has-[button:active]:bg-hover"
                  >
                    <button
                      type="button"
                      title={book.folder}
                      className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5 rounded-[8px] py-2.5 ps-3 pe-2 text-start"
                      onClick={() => props.onOpenRecent(book.folder)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        showActions(book, new DOMRect(e.clientX, e.clientY, 0, 0), false)
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span dir="auto" className="truncate text-[14px] font-medium">
                          {nameOf(book)}
                        </span>
                        <span
                          className={`shrink-0 rounded-[4px] border px-1.5 text-[11px] leading-[17px] ${book.broken ? 'border-danger/40 text-danger' : 'border-border text-ink-muted'}`}
                        >
                          {book.broken ? t.unreadable : t.language[book.lang]}
                        </span>
                      </span>
                      <span className="block truncate text-[12px] text-ink-muted">
                        <bdi dir="ltr">{shortPath(book.folder)}</bdi>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn me-1.5 shrink-0"
                      aria-label={t.bookActions(nameOf(book))}
                      title={t.bookActions(nameOf(book))}
                      aria-haspopup="menu"
                      aria-expanded={menuFor === book.folder}
                      // detail 0: Enter or Space, so the menu's first item gets the focus.
                      onClick={(e) =>
                        showActions(book, e.currentTarget.getBoundingClientRect(), e.detail === 0)
                      }
                    >
                      <Icon name="more" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <Dialog open={help} title={t.helpTitle} onClose={() => setHelp(false)}>
        <div className="flex items-start gap-4">
          <img src={logo} alt="" width={44} height={44} className="shrink-0" />
          <ol className="grid max-w-[34rem] list-decimal gap-2.5 ps-5 text-[14px] leading-relaxed">
            {t.helpSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      </Dialog>

      <Dialog open={!!deleting} title={t.deleteTitle} onClose={closeDelete}>
        {deleting && (
          <div className="grid gap-3 text-[14px] leading-relaxed">
            <p>
              {t.deleteQuestion[0]}
              <bdi className="font-semibold">{nameOf(deleting)}</bdi>
              {t.deleteQuestion[1]}
            </p>
            <p className="text-ink-muted">{t.deleteExplain}</p>
            <p
              dir="ltr"
              className="rounded-[6px] bg-canvas px-3 py-2 text-[12px] break-all text-ink-muted"
            >
              {deleting.folder}
            </p>
            <p className="text-ink-muted">{t.deleteRestore}</p>
            {failure && (
              <p role="alert" className="text-[13px] text-danger">
                {failure}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {/* The focus starts here, so Enter keeps the book. */}
              <button
                type="button"
                className="btn h-9 px-4"
                data-autofocus
                disabled={trashing}
                onClick={closeDelete}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="btn btn-danger h-9 px-4"
                disabled={trashing}
                onClick={() => void trash(deleting.folder)}
              >
                {trashing ? t.movingToTrash : t.moveToTrash}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

export default Welcome
