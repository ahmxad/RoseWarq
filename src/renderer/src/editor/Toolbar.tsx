import type { Editor } from '@tiptap/react'
import { mod, useStrings } from '../strings'
import type { Block, Format } from './format'
import Icon from '../ui/Icon'
import { toggleDirection } from './direction'

interface Props {
  editor: Editor
  format: Format
  lang: string
  readOnly: boolean
  font: string
  fonts: string[]
  onFont: (font: string) => void
}

const divider = <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />

// Only what the book's Markdown keeps. Every state is read from the editor's selection.
function Toolbar({
  editor,
  format: state,
  lang,
  readOnly,
  font,
  fonts,
  onFont
}: Props): React.JSX.Element {
  const t = useStrings()

  const toggle = (
    label: string,
    shortcut: string,
    active: boolean,
    run: () => void,
    glyph: React.ReactNode
  ): React.JSX.Element => (
    <button
      type="button"
      className="icon-btn size-7"
      aria-label={label}
      title={`${label} (${mod}${shortcut})`}
      aria-pressed={active}
      disabled={readOnly}
      onClick={run}
    >
      {glyph}
    </button>
  )

  const chain = (): ReturnType<Editor['chain']> => editor.chain().focus()

  const setBlock = (block: Block): void => {
    if (block === 'p') chain().setParagraph().run()
    else
      chain()
        .setHeading({ level: Number(block) as 1 | 2 | 3 })
        .run()
  }

  return (
    <div
      role="toolbar"
      aria-label={t.formatting}
      className="editor-toolbar flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border-subtle bg-canvas px-3"
    >
      <select
        className="field h-7 w-32"
        aria-label={t.textStyle}
        title={t.textStyle}
        disabled={readOnly}
        value={state.block}
        onChange={(e) => setBlock(e.target.value as Block)}
      >
        <option value="p">{t.paragraph}</option>
        {[1, 2, 3].map((level) => (
          <option key={level} value={level}>
            {t.heading(level)}
          </option>
        ))}
      </select>
      {divider}
      {toggle(
        t.bold,
        'B',
        state.bold,
        () => chain().toggleBold().run(),
        <span className="font-serif text-[15px] font-bold">B</span>
      )}
      {toggle(
        t.italic,
        'I',
        state.italic,
        () => chain().toggleItalic().run(),
        <span className="font-serif text-[15px] italic">I</span>
      )}
      {divider}
      {toggle(
        t.quote,
        'Shift+B',
        state.quote,
        () => chain().toggleBlockquote().run(),
        <Icon name="quote" />
      )}
      {toggle(
        t.bulletList,
        'Shift+8',
        state.bullets,
        () => chain().toggleBulletList().run(),
        <Icon name="bullets" className="rtl:-scale-x-100" />
      )}
      {toggle(
        t.numberedList,
        'Shift+7',
        state.numbers,
        () => chain().toggleOrderedList().run(),
        <Icon name="numbers" />
      )}
      {divider}
      {/* The current paragraph's direction; a click is the user's override for it. */}
      <button
        type="button"
        className="btn h-7 gap-2 border-transparent bg-transparent px-2"
        title={t.switchDirection}
        disabled={readOnly}
        onClick={() => toggleDirection(editor, lang)}
      >
        {/* The name must contain the visible "RTL" too, for voice control (WCAG 2.5.3). */}
        <span className="sr-only">{t.switchDirection}: </span>
        <span
          dir="ltr"
          className="rounded-[4px] bg-accent-soft px-1.5 py-px text-[11px] font-semibold tracking-wide text-accent"
        >
          {state.dir === 'rtl' ? 'RTL' : 'LTR'}
        </span>
        <span className="text-[12px] text-ink-muted max-lg:sr-only">
          {state.dir === 'rtl' ? t.rtl : t.ltr}
        </span>
      </button>
      <select
        className="field ms-auto h-7 w-36 shrink-0"
        aria-label={t.englishFont}
        title={t.englishFont}
        value={font}
        onChange={(e) => onFont(e.target.value)}
      >
        {fonts.map((name) => (
          <option key={name} value={name}>
            {name.replace(' Variable', '')}
          </option>
        ))}
      </select>
    </div>
  )
}

export default Toolbar
