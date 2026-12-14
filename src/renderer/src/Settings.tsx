import languages from '../../shared/languages.json'
import { limits, type Settings as Values, themes, uiLangs } from '../../shared/settings'
import type { Book } from '../../shared/types'
import { useStrings } from './strings'
import Dialog from './ui/Dialog'
import Select from './ui/Select'

interface Props {
  open: boolean
  settings: Values
  // The open book, for its own language and font; missing on the welcome screen.
  book?: Book
  // English fonts a book can use.
  fonts: string[]
  onBookLang: (lang: string) => void
  onBookFont: (font: string) => void
  onChange: (settings: Values) => void
  onClose: () => void
}

const segment =
  'cursor-pointer rounded-[5px] px-3 py-1 text-[13px] has-checked:bg-accent-soft has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent'

// Each language's name in its own script, so it can be found whatever the interface language.
const ownName = { en: 'English', ur: 'اردو' }

const heading = 'mb-2 text-[13px] font-semibold'

// Every change is saved and shown at once. Sliders, so a half-typed number is never a setting.
function Settings(props: Props): React.JSX.Element {
  const { open, settings, book, onChange, onClose } = props
  const t = useStrings()
  const set = (change: Partial<Values>): void => onChange({ ...settings, ...change })

  const slider = (key: keyof typeof limits, label: string): React.JSX.Element => (
    <label className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-[13px]">
      {label}
      <input
        type="range"
        {...limits[key]}
        value={settings[key]}
        onChange={(e) => set({ [key]: Number(e.target.value) })}
      />
      <span className="text-end text-ink-muted tabular-nums">{settings[key]}</span>
    </label>
  )

  return (
    <Dialog open={open} title={t.settings} onClose={onClose}>
      <div className="grid gap-6">
        <fieldset>
          <legend className={heading}>{t.interfaceLanguage}</legend>
          <div className="inline-flex rounded-[6px] border border-border p-0.5">
            {uiLangs.map((lang) => (
              <label key={lang} lang={lang} className={segment}>
                <input
                  type="radio"
                  name="ui-lang"
                  className="sr-only"
                  checked={settings.uiLang === lang}
                  onChange={() => set({ uiLang: lang })}
                />
                {ownName[lang]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className={heading}>{t.appearance}</legend>
          <div className="grid grid-cols-4 gap-3">
            {themes.map((theme) => (
              <label
                key={theme}
                className="cursor-pointer rounded-[8px] border border-border p-1.5 text-[13px] has-checked:border-accent has-checked:ring-1 has-checked:ring-accent has-focus-visible:outline-2 has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="theme"
                  className="sr-only"
                  checked={settings.theme === theme}
                  onChange={() => set({ theme })}
                />
                {/* A small picture of the theme: the desk, a page with lines, the accent. */}
                <span
                  data-preview={theme}
                  aria-hidden="true"
                  className="flex h-16 items-end justify-center rounded-[5px] bg-canvas px-3 pt-3"
                >
                  <span className="grid h-full w-full content-start gap-1.5 rounded-t-[4px] bg-surface px-2.5 pt-2.5">
                    <span className="h-1 w-3/4 rounded-full bg-ink" />
                    <span className="h-1 w-full rounded-full bg-ink-muted opacity-60" />
                    <span className="h-1 w-5/6 rounded-full bg-ink-muted opacity-60" />
                    <span className="h-1 w-1/3 rounded-full bg-accent" />
                  </span>
                </span>
                <span className="mt-1.5 block text-center">{t.themes[theme]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className={heading}>{t.typography}</legend>
          {slider('fontSize', t.textSize)}
          {slider('lineHeight', t.lineHeight)}
          <div
            aria-label={t.preview}
            className="editor min-h-0 rounded-[6px] border border-border-subtle bg-surface px-4 py-2"
          >
            <p lang="ur" dir="rtl">
              شام کو سب برگد کے نیچے بیٹھ کر پرانی کہانیاں سناتے۔
            </p>
            <p lang="en" dir="ltr">
              In the evening they sat under the old tree and told stories.
            </p>
          </div>
          <p className="text-[12px] text-ink-muted">{t.nastaliqNote}</p>
        </fieldset>

        {book && (
          <section aria-labelledby="this-book" className="grid gap-3 border-t border-border pt-5">
            <h3 id="this-book" className="text-[13px] font-semibold">
              {t.thisBook}: <bdi className="font-normal text-ink-muted">{book.title}</bdi>
            </h3>
            <fieldset className="grid gap-1.5">
              <legend className="label mb-1.5">{t.writingLanguage}</legend>
              <div className="inline-flex w-fit rounded-[6px] border border-border p-0.5">
                {languages.map((l) => (
                  <label key={l.code} className={segment}>
                    <input
                      type="radio"
                      name="book-lang"
                      className="sr-only"
                      checked={book.lang === l.code}
                      onChange={() => props.onBookLang(l.code)}
                    />
                    {t.language[l.code]}
                  </label>
                ))}
              </div>
              <p className="text-[12px] text-ink-muted">{t.writingLanguageNote}</p>
            </fieldset>
            <div className="grid grid-cols-[7rem_minmax(0,14rem)] items-center gap-3 text-[13px]">
              <span>{t.englishFont}</span>
              <Select
                label={t.englishFont}
                value={book.font}
                onChange={props.onBookFont}
                options={props.fonts.map((font) => ({
                  value: font,
                  label: font.replace(' Variable', '')
                }))}
              />
            </div>
            <p className="text-[12px] text-ink-muted">{t.urduFontNote}</p>
          </section>
        )}
      </div>
    </Dialog>
  )
}

export default Settings
