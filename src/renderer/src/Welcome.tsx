import { useEffect, useState } from 'react'
import languages from '../../shared/languages.json'
import { type UiLang, uiLangs } from '../../shared/settings'
import type { RecentBook } from '../../shared/types'
import logo from './assets/logo.png'
import { useStrings } from './strings'
import Dialog from './ui/Dialog'
import Icon from './ui/Icon'

interface Props {
  uiLang: UiLang
  recent: string[]
  // English fonts a book can use; the first is the default.
  fonts: string[]
  error: string
  onCreate: (lang: string, title: string, font: string) => void
  onOpen: () => void
  onOpenRecent: (folder: string) => void
  onUiLang: (lang: UiLang) => void
  onSettings: () => void
}

const ownName = { en: 'English', ur: 'اردو' }

// The last two parts of a path, enough to tell books apart.
const shortPath = (folder: string): string => {
  const parts = folder.split(/[\\/]/).filter(Boolean)
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : folder
}

const segment =
  'cursor-pointer rounded-[5px] px-3 py-1 text-[13px] has-checked:bg-accent-soft has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent'

function Welcome(props: Props): React.JSX.Element {
  const t = useStrings()
  const [title, setTitle] = useState('')
  const [lang, setLang] = useState('ur')
  const [font, setFont] = useState(props.fonts[0])
  const [books, setBooks] = useState<RecentBook[] | null>(null)
  const [help, setHelp] = useState(false)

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

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[60rem] px-8 pt-14 pb-10">
        <div className="mb-10 flex items-start justify-between gap-6">
          <div className="flex items-center gap-3.5">
            {/* Decorative: the title next to it already names the app. */}
            <img src={logo} alt="" width={52} height={52} className="logo shrink-0" />
            <div>
              <h1
                lang="en"
                className="font-['Lora_Variable'] text-[30px] font-semibold tracking-tight"
              >
                RoseWarq
              </h1>
              <p className="mt-1 text-[14px] text-ink-muted">{t.tagline}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div
              role="radiogroup"
              aria-label={t.interfaceLanguage}
              className="inline-flex rounded-[6px] border border-border p-0.5"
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

        <div className="grid items-start gap-6 md:grid-cols-[1.2fr_1fr]">
          <form
            className="grid gap-4 rounded-[10px] border border-border bg-surface p-6"
            onSubmit={(e) => {
              e.preventDefault()
              props.onCreate(lang, title, font)
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">{t.newBook}</h2>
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
            <label className="grid gap-1.5">
              <span className="label">{t.bookTitle}</span>
              <input
                className="field h-9 text-[14px]"
                dir="auto"
                required
                value={title}
                placeholder={t.titleHint}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-end gap-4">
              <fieldset className="grid gap-1.5">
                <legend className="label mb-1.5">{t.bookLanguage}</legend>
                <div className="inline-flex rounded-[6px] border border-border bg-elevated p-0.5">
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
              <label className="grid min-w-0 flex-1 gap-1.5">
                <span className="label">{t.englishFont}</span>
                <select className="field" value={font} onChange={(e) => setFont(e.target.value)}>
                  {props.fonts.map((name) => (
                    <option key={name} value={name}>
                      {name.replace(' Variable', '')}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {/* The book's two scripts as they will look, in the chosen English font. */}
            <div
              aria-hidden="true"
              className="rounded-[8px] border border-border-subtle bg-canvas/60 px-5 py-3"
            >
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
                className="text-[17px] leading-[1.8]"
                style={{ fontFamily: `'${font}', 'Noto Nastaliq Urdu'` }}
              >
                In the evening they sat under the old tree and told stories.
              </p>
            </div>
            <p className="text-[12px] text-ink-muted">{t.urduFontNote}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button type="submit" className="btn btn-primary h-9 px-4">
                {t.createBook}
              </button>
              <span className="text-[12px] text-ink-muted">{t.createHint}</span>
            </div>
          </form>

          <section className="grid gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn h-9 px-4" onClick={props.onOpen}>
                {t.openBook}
              </button>
              <span className="text-[12px] text-ink-muted">{t.openHint}</span>
            </div>
            <div>
              <h2 className="label mb-2">{t.recentBooks}</h2>
              {books && books.length === 0 && (
                <p className="border-t border-border py-4 text-[13px] text-ink-muted">
                  {t.noRecent}
                </p>
              )}
              {!!books?.length && (
                <ul className="divide-y divide-border-subtle border-y border-border">
                  {books.map((book) => (
                    <li key={book.folder}>
                      <button
                        type="button"
                        title={book.folder}
                        className="grid w-full gap-0.5 px-2 py-2.5 text-start hover:bg-hover"
                        onClick={() => props.onOpenRecent(book.folder)}
                      >
                        <span className="flex items-center gap-2">
                          <span dir="auto" className="truncate text-[14px] font-medium">
                            {book.broken ? book.folder.split(/[\\/]/).at(-1) : book.title}
                          </span>
                          <span
                            className={`ms-auto shrink-0 text-[11px] ${book.broken ? 'text-danger' : 'text-ink-muted'}`}
                          >
                            {book.broken ? t.unreadable : t.language[book.lang]}
                          </span>
                        </span>
                        <span className="truncate text-[12px] text-ink-muted">
                          <bdi>{shortPath(book.folder)}</bdi>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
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
    </div>
  )
}

export default Welcome
