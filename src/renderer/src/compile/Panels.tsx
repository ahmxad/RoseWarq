import { useId, useState } from 'react'
import {
  type CompileFile,
  type ExportFeature,
  fonts,
  type MatterItem,
  type NumberStyle,
  numberStyles,
  type PageSize,
  pageSizes,
  type Preset,
  presets,
  unsupported
} from '../../../shared/compile'
import type { Book } from '../../../shared/types'
import { shownName, useStrings } from '../strings'
import { matterTitle } from './words'
import { freshId, fromUnit, toUnit, type Unit } from './layouts'
import {
  headChoices,
  headsChoice,
  numberPosition,
  numberPositions,
  numbersOnOpenings,
  placeNumber,
  setHeads,
  setNumbersOnOpenings
} from './quick'

export type Change = (change: (draft: CompileFile) => void) => void

export const heading = 'mb-2 mt-5 text-[13px] font-semibold first:mt-0'
const row = 'grid grid-cols-[minmax(0,1fr)_minmax(0,11rem)] items-center gap-3 text-[13px]'

// A number field. Lengths are kept in millimetres and shown in the chosen unit.
export function Num(props: {
  label: string
  value: number
  onChange: (value: number) => void
  unit?: Unit
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}): React.JSX.Element {
  const id = useId()
  const unit = props.unit
  return (
    <div className={row}>
      <label htmlFor={id}>{props.label}</label>
      <span className="flex items-center gap-1.5">
        <input
          id={id}
          type="number"
          className="field w-full tabular-nums"
          value={unit ? toUnit(props.value, unit) : props.value}
          min={props.min}
          max={props.max}
          step={props.step ?? (unit === 'in' ? 0.05 : 1)}
          disabled={props.disabled}
          onChange={(e) => {
            const value = e.target.valueAsNumber
            if (Number.isFinite(value)) props.onChange(unit ? fromUnit(value, unit) : value)
          }}
        />
        {unit && <span className="w-5 text-[12px] text-ink-muted">{unit}</span>}
      </span>
    </div>
  )
}

export function Pick<T extends string>(props: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
  // Long option names: the label above a full-width list.
  wide?: boolean
}): React.JSX.Element {
  const id = useId()
  return (
    <div className={props.wide ? 'grid gap-1.5 text-[13px]' : row}>
      <label htmlFor={id}>{props.label}</label>
      <select
        id={id}
        className="field w-full"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as T)}
      >
        {props.options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Check(props: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  hint?: string
}): React.JSX.Element {
  return (
    <label className="flex items-start gap-2 py-1 text-[13px]">
      <input
        type="checkbox"
        className="mt-1"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span>
        {props.label}
        {props.hint && <span className="block text-[12px] text-ink-muted">{props.hint}</span>}
      </span>
    </label>
  )
}

export function Text(props: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  hint?: string
}): React.JSX.Element {
  const id = useId()
  return (
    <div className="grid gap-1 text-[13px]">
      <label htmlFor={id}>{props.label}</label>
      {props.multiline ? (
        <textarea
          id={id}
          dir="auto"
          rows={4}
          className="field h-auto py-1.5 leading-relaxed"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          dir="auto"
          className="field"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
      {props.hint && <span className="text-[12px] text-ink-muted">{props.hint}</span>}
    </div>
  )
}

interface PanelProps {
  file: CompileFile
  set: Change
  book: Book
  unit: Unit
}

export function DocumentPanel(
  props: PanelProps & {
    presets: Preset[]
    readOnly: boolean
    onSavePreset: (name: string) => void
    onRemovePreset: (name: string) => void
    onImportPreset: () => void
    onExportPreset: (preset: Preset) => void
  }
): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const [builtIn, setBuiltIn] = useState(presets[0].id)
  const [name, setName] = useState('')
  const lang = t.locale === 'ur' ? 'ur' : 'en'
  const apply = (format: CompileFile['format']): void =>
    props.set((draft) => void (draft.format = structuredClone(format)))
  const kinds = ['pdf', 'docx', 'epub'] as const
  return (
    <>
      <h3 className={heading}>{s.preset}</h3>
      <p className="mb-2 text-[12px] text-ink-muted">{s.presetHint}</p>
      <div className="flex gap-2">
        <select
          aria-label={s.preset}
          className="field min-w-0 flex-1"
          value={builtIn}
          onChange={(e) => setBuiltIn(e.target.value)}
        >
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name[lang]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn"
          onClick={() => apply(presets.find((preset) => preset.id === builtIn)!.format)}
        >
          {s.apply}
        </button>
      </div>

      <h3 className={heading}>{s.myPresets}</h3>
      {props.presets.length === 0 && (
        <p className="mb-2 text-[12px] text-ink-muted">{s.noPresets}</p>
      )}
      <ul className="mb-2 grid gap-1">
        {props.presets.map((preset) => (
          <li key={preset.name} className="flex items-center gap-1 text-[13px]">
            <span dir="auto" className="min-w-0 flex-1 truncate">
              {preset.name}
            </span>
            <button
              type="button"
              className="btn h-7"
              aria-label={s.applyPreset(preset.name)}
              onClick={() => apply(preset.format)}
            >
              {s.apply}
            </button>
            <button
              type="button"
              className="btn h-7"
              aria-label={s.exportPreset(preset.name)}
              onClick={() => props.onExportPreset(preset)}
            >
              ↗
            </button>
            <button
              type="button"
              className="btn h-7"
              aria-label={s.removePreset(preset.name)}
              onClick={() => props.onRemovePreset(preset.name)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) props.onSavePreset(name.trim())
          setName('')
        }}
      >
        <input
          aria-label={s.presetName}
          placeholder={s.presetName}
          dir="auto"
          className="field min-w-0 flex-1"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="btn" disabled={!name.trim()}>
          {s.savePreset}
        </button>
      </form>
      <button type="button" className="btn mt-2" onClick={props.onImportPreset}>
        {s.importPreset}
      </button>

      <h3 className={heading}>{t.studio.author}</h3>
      <Text
        label={s.author}
        value={props.file.matter.author}
        onChange={(author) => props.set((draft) => void (draft.matter.author = author))}
      />

      <h3 className={heading}>{s.formats}</h3>
      <dl className="grid gap-2 text-[13px]">
        {kinds.map((kind) => {
          const missing: ExportFeature[] = unsupported(props.file, props.book.dir, kind)
          return (
            <div key={kind} data-format={kind}>
              <dt className="font-semibold">{kind.toUpperCase()}</dt>
              <dd className="text-ink-muted">
                {missing.length === 0 ? (
                  s.keepsAll
                ) : (
                  <>
                    {s.leftOut}
                    <ul className="list-disc ps-5">
                      {missing.map((feature) => (
                        <li key={feature}>{s.features[feature]}</li>
                      ))}
                    </ul>
                  </>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </>
  )
}

export function PagePanel(props: PanelProps & { onUnit: (unit: Unit) => void }): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { page } = props.file.format
  const setPage = (change: (p: CompileFile['format']['page']) => void): void =>
    props.set((draft) => change(draft.format.page))
  const landscape = page.width > page.height
  const sizes: [PageSize, string][] = [
    ...Object.entries(pageSizes).map(([name, [w, h]]): [PageSize, string] => [
      name as PageSize,
      `${name} (${w} × ${h} mm)`
    ]),
    ['custom', s.custom]
  ]
  const side = (inside: boolean): string =>
    page.facing ? (inside ? s.inside : s.outside) : inside ? s.left : s.right
  const margin = (key: keyof typeof page.margins, label: string): React.JSX.Element => (
    <Num
      key={key}
      label={label}
      value={page.margins[key]}
      unit={props.unit}
      min={0}
      onChange={(value) => setPage((p) => void (p.margins[key] = value))}
    />
  )
  // The page as a small picture: its shape and its margins.
  const scale = 140 / Math.max(page.width, page.height)
  const m = page.margins
  return (
    <>
      <div className="grid gap-2">
        <Pick
          label={s.size}
          value={page.preset}
          options={sizes}
          onChange={(preset) =>
            setPage((p) => {
              p.preset = preset
              if (preset === 'custom') return
              const [w, h] = pageSizes[preset]
              ;[p.width, p.height] = landscape ? [h, w] : [w, h]
            })
          }
        />
        <Num
          label={s.width}
          value={page.width}
          unit={props.unit}
          onChange={(width) => setPage((p) => void Object.assign(p, { width, preset: 'custom' }))}
        />
        <Num
          label={s.height}
          value={page.height}
          unit={props.unit}
          onChange={(height) => setPage((p) => void Object.assign(p, { height, preset: 'custom' }))}
        />
        <Pick
          label={s.unit}
          value={props.unit}
          options={[
            ['mm', 'mm'],
            ['in', 'in'],
            ['pt', 'pt']
          ]}
          onChange={props.onUnit}
        />
        <Check
          label={s.landscape}
          checked={landscape}
          onChange={(on) =>
            on !== landscape && setPage((p) => void ([p.width, p.height] = [p.height, p.width]))
          }
        />
        <Check
          label={s.facing}
          hint={s.facingHint}
          checked={page.facing}
          onChange={(facing) => setPage((p) => void (p.facing = facing))}
        />
      </div>
      <h3 className={heading}>{s.margins}</h3>
      <div className="grid gap-3">
        <div className="grid gap-2">
          {margin('top', s.top)}
          {margin('bottom', s.bottom)}
          {margin('inside', side(true))}
          {margin('outside', side(false))}
          {margin('gutter', s.gutter)}
        </div>
        <div
          aria-hidden="true"
          className="page-diagram"
          dir={props.book.dir}
          style={{ width: page.width * scale, height: page.height * scale }}
        >
          <span
            style={{
              insetBlockStart: m.top * scale,
              insetBlockEnd: m.bottom * scale,
              insetInlineStart: (m.inside + m.gutter) * scale,
              insetInlineEnd: m.outside * scale
            }}
          />
        </div>
      </div>
    </>
  )
}

const styleOptions = (t: ReturnType<typeof useStrings>): [NumberStyle, string][] =>
  numberStyles.map((style) => [style, t.studio.styles[style]])

export function SectionsPanel(props: PanelProps): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { sections, layouts } = props.file.format
  const layoutOptions = layouts.map((layout): [string, string] => [
    layout.id,
    shownName(layout.name, t)
  ])
  const names = { front: s.frontMatter, main: s.chaptersSection, back: s.backMatter }
  const items = (place: 'front' | 'back'): React.JSX.Element => {
    const list = props.file.matter[place]
    const setItem = (index: number, change: (item: MatterItem) => void): void =>
      props.set((draft) => change(draft.matter[place][index]))
    const move = (index: number, by: number): void =>
      props.set((draft) => {
        const all = draft.matter[place]
        const [item] = all.splice(index, 1)
        all.splice(index + by, 0, item)
      })
    return (
      <ul className="grid gap-2">
        {list.map((item, index) => {
          const name = matterTitle(item, props.book.lang)
          return (
            <li key={item.id} className="rounded-[8px] border border-border p-2">
              <div className="flex items-center gap-1">
                <Check
                  label={name}
                  checked={item.on}
                  onChange={(on) => setItem(index, (each) => void (each.on = on))}
                />
                <span className="flex-1" />
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.moveUp(name)}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.moveDown(name)}
                  disabled={index === list.length - 1}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                {item.id.startsWith('appendix-') && (
                  <button
                    type="button"
                    className="icon-btn h-7 w-7"
                    aria-label={s.removeItem(name)}
                    onClick={() => props.set((draft) => void draft.matter[place].splice(index, 1))}
                  >
                    ×
                  </button>
                )}
              </div>
              {item.on && (
                <div className="mt-2 grid gap-2">
                  <Text
                    label={s.itemTitle}
                    value={item.title || name}
                    onChange={(title) => setItem(index, (each) => void (each.title = title))}
                  />
                  {item.kind === 'toc' ? (
                    <p className="text-[12px] text-ink-muted">{s.tocHint}</p>
                  ) : (
                    <Text
                      label={s.itemText}
                      hint={s.itemTextHint}
                      multiline
                      value={item.text}
                      onChange={(text) => setItem(index, (each) => void (each.text = text))}
                    />
                  )}
                  <Check
                    label={s.numbered}
                    checked={item.numbered}
                    onChange={(on) => setItem(index, (each) => void (each.numbered = on))}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    )
  }
  return (
    <>
      <h3 className={heading}>{s.numbering}</h3>
      {(['front', 'main', 'back'] as const).map((part) => (
        <fieldset key={part} className="mb-3 grid gap-2 rounded-[8px] border border-border p-2">
          <legend className="px-1 text-[13px] font-medium">{names[part]}</legend>
          <Pick
            label={s.style}
            value={sections[part].style}
            options={styleOptions(t)}
            onChange={(style) =>
              props.set((draft) => void (draft.format.sections[part].style = style))
            }
          />
          <Check
            label={s.restartNumbers}
            hint={sections[part].restart ? undefined : s.continues}
            checked={sections[part].restart}
            onChange={(on) => props.set((draft) => void (draft.format.sections[part].restart = on))}
          />
          {sections[part].restart && (
            <Num
              label={s.restart}
              value={sections[part].start}
              min={1}
              onChange={(start) =>
                props.set((draft) => void (draft.format.sections[part].start = Math.round(start)))
              }
            />
          )}
          {(['opening', 'body', 'blank'] as const).map((role) => (
            <Pick
              key={role}
              label={`${s.layout}: ${s.roles[role]}`}
              value={sections[part][role]}
              options={layoutOptions}
              onChange={(id) => props.set((draft) => void (draft.format.sections[part][role] = id))}
            />
          ))}
        </fieldset>
      ))}
      <h3 className={heading}>{s.frontMatter}</h3>
      {items('front')}
      <h3 className={heading}>{s.backMatter}</h3>
      {items('back')}
      <button
        type="button"
        className="btn mt-2"
        onClick={() =>
          props.set((draft) =>
            draft.matter.back.push({
              id: freshId('appendix', draft.matter.back),
              kind: 'appendix',
              title: '',
              text: '',
              on: true,
              numbered: true
            })
          )
        }
      >
        {s.addAppendix}
      </button>
    </>
  )
}

export function TypePanel(props: PanelProps): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { type, chapters } = props.file.format
  const setType = (change: (draft: CompileFile['format']) => void): void =>
    props.set((draft) => change(draft.format))
  return (
    <div className="grid gap-2">
      <Pick
        label={s.englishFont}
        value={type.font}
        options={[
          ['', `${s.bookFont} (${props.book.font.replace(' Variable', '')})`],
          ...fonts
            .filter((font) => font !== '')
            .map((font): [typeof font, string] => [font, font.replace(' Variable', '')])
        ]}
        onChange={(font) => setType((f) => void (f.type.font = font))}
      />
      <Num
        label={s.textSize}
        value={type.size}
        min={4}
        max={96}
        step={0.5}
        onChange={(v) => setType((f) => void (f.type.size = v))}
      />
      <Num
        label={s.lineLatin}
        value={type.lineLatin}
        min={0.8}
        max={4}
        step={0.05}
        onChange={(v) => setType((f) => void (f.type.lineLatin = v))}
      />
      <Num
        label={s.lineUrdu}
        value={type.lineUrdu}
        min={0.8}
        max={4}
        step={0.05}
        onChange={(v) => setType((f) => void (f.type.lineUrdu = v))}
      />
      <Num
        label={s.spacing}
        value={type.spacing}
        min={0}
        max={5}
        step={0.1}
        onChange={(v) => setType((f) => void (f.type.spacing = v))}
      />
      <Num
        label={s.indent}
        value={type.indent}
        min={0}
        max={5}
        step={0.1}
        onChange={(v) => setType((f) => void (f.type.indent = v))}
      />
      <Check
        label={s.justify}
        checked={type.justify}
        onChange={(on) => setType((f) => void (f.type.justify = on))}
      />

      <h3 className={heading}>{s.chapterOpenings}</h3>
      <Pick
        label={s.begin}
        value={chapters.begin}
        options={[
          ['page', s.newPage],
          [
            'odd',
            props.book.dir === 'rtl' && props.file.format.page.facing ? s.oddPageRtl : s.oddPage
          ]
        ]}
        onChange={(begin) => setType((f) => void (f.chapters.begin = begin))}
      />
      <Check
        label={s.showTitle}
        checked={chapters.title}
        onChange={(on) => setType((f) => void (f.chapters.title = on))}
      />
      <Check
        label={s.showLabel}
        checked={chapters.label}
        onChange={(on) => setType((f) => void (f.chapters.label = on))}
      />
      {chapters.label && (
        <Pick
          label={s.labelStyle}
          value={chapters.labelStyle}
          options={styleOptions(t)}
          onChange={(style) => setType((f) => void (f.chapters.labelStyle = style))}
        />
      )}
      <Num
        label={s.titleSize}
        value={chapters.titleSize}
        min={4}
        max={96}
        onChange={(v) => setType((f) => void (f.chapters.titleSize = v))}
      />
      <Pick
        label={s.titleAlign}
        value={chapters.titleAlign}
        options={[
          ['start', s.aligns.start],
          ['center', s.aligns.center],
          ['end', s.aligns.end]
        ]}
        onChange={(align) => setType((f) => void (f.chapters.titleAlign = align))}
      />
      <Num
        label={s.sink}
        value={chapters.sink}
        min={0}
        max={500}
        onChange={(v) => setType((f) => void (f.chapters.sink = v))}
      />
    </div>
  )
}

export function HeadsPanel(props: PanelProps): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { format } = props.file
  const position = numberPosition(format)
  const heads = headsChoice(format)
  const body = format.layouts.find((layout) => layout.id === format.sections.main.body)
  const folio = body?.frames.find((frame) => frame.id === 'folio')
  const ur = props.book.lang === 'ur'
  const formats = [
    '{page}',
    ur ? 'صفحہ {page}' : 'Page {page}',
    ur ? '{page} از {pages}' : '{page} of {pages}'
  ]
  const setFolio = (change: (frame: NonNullable<typeof folio>) => void): void =>
    props.set((draft) => {
      const frame = draft.format.layouts
        .find((layout) => layout.id === draft.format.sections.main.body)
        ?.frames.find((each) => each.id === 'folio')
      if (frame) change(frame)
    })
  return (
    <div className="grid gap-2">
      <h3 className={heading}>{s.pageNumber}</h3>
      <Pick
        label={s.pageNumber}
        value={position}
        options={[...numberPositions, ...(position === 'custom' ? ['custom' as const] : [])].map(
          (each): [typeof position, string] => [each, s.positions[each]]
        )}
        onChange={(each) =>
          each !== 'custom' && props.set((draft) => placeNumber(draft.format, each))
        }
      />
      {folio && (
        <>
          <Pick
            label={s.numberFormat}
            value={formats.includes(folio.text) ? folio.text : 'custom'}
            options={[...formats.map((f): [string, string] => [f, f]), ['custom', s.formatCustom]]}
            onChange={(text) => text !== 'custom' && setFolio((frame) => void (frame.text = text))}
          />
          {!formats.includes(folio.text) && (
            <Text
              label={s.formatCustom}
              value={folio.text}
              onChange={(text) => setFolio((frame) => void (frame.text = text))}
            />
          )}
          <Num
            label={s.numberSize}
            value={folio.size}
            min={4}
            max={96}
            step={0.5}
            onChange={(v) => setFolio((frame) => void (frame.size = v))}
          />
          <Check
            label={s.bold}
            checked={folio.weight >= 600}
            onChange={(on) => setFolio((frame) => void (frame.weight = on ? 700 : 400))}
          />
          <div className={row}>
            <label htmlFor="folio-color">{s.color}</label>
            <input
              id="folio-color"
              type="color"
              value={folio.color}
              onChange={(e) => setFolio((frame) => void (frame.color = e.target.value))}
            />
          </div>
          <Check
            label={s.onOpenings}
            checked={numbersOnOpenings(format)}
            onChange={(on) => props.set((draft) => setNumbersOnOpenings(draft.format, on))}
          />
        </>
      )}
      <h3 className={heading}>{s.runningHead}</h3>
      <Pick
        wide
        label={s.runningHead}
        value={heads}
        options={[...headChoices, ...(heads === 'custom' ? ['custom' as const] : [])].map(
          (each): [typeof heads, string] => [each, s.heads[each]]
        )}
        onChange={(each) => each !== 'custom' && props.set((draft) => setHeads(draft.format, each))}
      />
    </div>
  )
}
