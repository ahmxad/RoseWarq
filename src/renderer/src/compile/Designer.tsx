import { useEffect, useRef, useState } from 'react'
import {
  compileDefaults,
  fields,
  fonts,
  type Frame,
  type Layout,
  layoutFrames
} from '../../../shared/compile'
import type { Book } from '../../../shared/types'
import { shownName, useStrings } from '../strings'
import { frameStyle } from './compose'
import { bookWords } from './words'
import {
  type Box,
  contentBox,
  fillFields,
  frameBox,
  freshId,
  fromBox,
  snap,
  type Unit
} from './layouts'
import { formatNumber } from './pages'
import { type Change, Check, heading, Num, Pick, Text } from './Panels'
import type { CompileFile } from '../../../shared/compile'

const PX_PER_MM = 96 / 25.4
// How close, in millimetres, an edge must come to a guide to snap to it.
const REACH = 2
const GRID = 5
const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const

interface Props {
  file: CompileFile
  set: Change
  book: Book
  titles: Record<number, string>
  unit: Unit
}

const round = (mm: number): number => Math.round(mm * 10) / 10

// Page layouts: the list and a selected frame's settings beside a page drawn at its real
// proportions, where frames are dragged, resized and nudged with the arrow keys.
function Designer({ file, set, book, titles, unit }: Props): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { format } = file
  const { page } = format
  const [layoutId, setLayoutId] = useState(format.sections.main.body)
  const [frameId, setFrameId] = useState<string | null>(null)
  const [odd, setOdd] = useState(true)
  const [grid, setGrid] = useState(false)
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null })
  const canvas = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ width: 600, height: 600 })
  const drag = useRef<{ id: string; mode: string; x: number; y: number; box: Box } | null>(null)

  useEffect(() => {
    const element = canvas.current!
    const observer = new ResizeObserver(() =>
      setRoom({ width: element.clientWidth, height: element.clientHeight })
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const layout = format.layouts.find((each) => each.id === layoutId) ?? format.layouts[0]
  const frame = layout.frames.find((each) => each.id === frameId) ?? null
  const shown = layoutFrames(format.layouts, layout.id).filter(
    (each) => each.side === 'all' || (each.side === 'odd') === odd
  )
  const inherited = layout.basedOn ? layoutFrames(format.layouts, layout.basedOn) : []
  const scale = Math.max(
    0.1,
    Math.min(
      (room.width - 48) / (page.width * PX_PER_MM),
      (room.height - 48) / (page.height * PX_PER_MM)
    )
  )
  const content = contentBox(page, page.margins, odd, book.dir)
  const style = format.sections.main.style
  const values = {
    page: formatNumber(odd ? 13 : 12, style),
    pages: formatNumber(240, style),
    book: book.title,
    author: file.matter.author || s.fieldNames.author,
    chapter: s.fieldNames.chapter,
    section: bookWords(book.lang).sections.front,
    date: new Date().toLocaleDateString(book.lang),
    year: String(new Date().getFullYear())
  }

  const setLayout = (change: (draft: Layout) => void): void =>
    set((draft) => change(draft.format.layouts.find((each) => each.id === layout.id)!))
  const setFrame = (id: string, change: (draft: Frame) => void): void =>
    setLayout((draft) => {
      const found = draft.frames.find((each) => each.id === id)
      if (found) change(found)
    })
  const place = (id: string, box: Box): void =>
    setFrame(id, (draft) => {
      const at = fromBox(draft, box, page, odd, book.dir)
      Object.assign(draft, { x: round(at.x), y: round(at.y), w: round(at.w), h: round(at.h) })
    })

  const guidesX = (id: string): number[] => [
    0,
    page.width / 2,
    page.width,
    content.left,
    content.left + content.width,
    ...(grid ? Array.from({ length: Math.floor(page.width / GRID) }, (_, i) => i * GRID) : []),
    ...shown
      .filter((each) => each.id !== id)
      .flatMap((each) => {
        const box = frameBox(each, page, odd, book.dir)
        return [box.left, box.left + box.width]
      })
  ]
  const guidesY = (id: string): number[] => [
    0,
    page.height / 2,
    page.height,
    content.top,
    content.top + content.height,
    ...(grid ? Array.from({ length: Math.floor(page.height / GRID) }, (_, i) => i * GRID) : []),
    ...shown
      .filter((each) => each.id !== id)
      .flatMap((each) => {
        const box = frameBox(each, page, odd, book.dir)
        return [box.top, box.top + box.height]
      })
  ]

  const onPointerDown = (e: React.PointerEvent, target: Frame, mode: string): void => {
    e.stopPropagation()
    setFrameId(target.id)
    if (target.locked || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: target.id,
      mode,
      x: e.clientX,
      y: e.clientY,
      box: frameBox(target, page, odd, book.dir)
    }
  }
  const onPointerMove = (e: React.PointerEvent): void => {
    const now = drag.current
    if (!now) return
    const mm = 1 / (scale * PX_PER_MM)
    const dx = (e.clientX - now.x) * mm
    const dy = (e.clientY - now.y) * mm
    const box = { ...now.box }
    let x: number | null = null
    let y: number | null = null
    if (now.mode === 'move') {
      const sx = snap(box.left + dx, box.width, guidesX(now.id), REACH)
      const sy = snap(box.top + dy, box.height, guidesY(now.id), REACH)
      ;[box.left, box.top, x, y] = [sx.value, sy.value, sx.guide, sy.guide]
    } else {
      if (now.mode.includes('e')) box.width = Math.max(1, box.width + dx)
      if (now.mode.includes('s')) box.height = Math.max(1, box.height + dy)
      if (now.mode.includes('w')) {
        const width = Math.max(1, box.width - dx)
        box.left += box.width - width
        box.width = width
      }
      if (now.mode.includes('n')) {
        const height = Math.max(1, box.height - dy)
        box.top += box.height - height
        box.height = height
      }
    }
    setGuides({ x, y })
    place(now.id, box)
  }
  const onPointerUp = (): void => {
    drag.current = null
    setGuides({ x: null, y: null })
  }
  const onKeyDown = (e: React.KeyboardEvent, target: Frame): void => {
    const step = e.shiftKey ? 10 : 1
    const move = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step]
    }[e.key]
    if (move && !target.locked) {
      e.preventDefault()
      const box = frameBox(target, page, odd, book.dir)
      place(target.id, { ...box, left: box.left + move[0], top: box.top + move[1] })
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !target.locked) {
      e.preventDefault()
      removeFrame(target.id)
    }
  }

  const removeFrame = (id: string): void => {
    setLayout((draft) => void (draft.frames = draft.frames.filter((each) => each.id !== id)))
    setFrameId(null)
  }
  const addFrame = (copy?: Frame): void => {
    const id = freshId('frame', layout.frames)
    const base = copy ?? {
      ...compileDefaults.format.layouts[0].frames[0],
      name: s.addFrame,
      text: book.title,
      anchorX: 'left' as const,
      anchorY: 'top' as const,
      x: content.left,
      y: content.top,
      w: 60,
      h: 12
    }
    setLayout((draft) =>
      draft.frames.push({
        ...base,
        id,
        name: copy ? `${copy.name} 2` : base.name,
        y: base.y + (copy ? 5 : 0),
        locked: false
      })
    )
    setFrameId(id)
  }
  const restack = (by: number): void =>
    setLayout((draft) => {
      const index = draft.frames.findIndex((each) => each.id === frameId)
      const to = index + by
      if (index < 0 || to < 0 || to >= draft.frames.length) return
      const [moved] = draft.frames.splice(index, 1)
      draft.frames.splice(to, 0, moved)
    })

  const uses = (['front', 'main', 'back'] as const).flatMap((part) =>
    (['opening', 'body', 'blank'] as const)
      .filter((role) => format.sections[part][role] === layout.id)
      .map(
        (role) =>
          `${{ front: s.frontMatter, main: s.chaptersSection, back: s.backMatter }[part]}: ${s.roles[role]}`
      )
  )

  return (
    <>
      <section className="studio-panel" aria-label={s.tabs.layouts}>
        <h3 className={heading}>{s.layouts}</h3>
        <div className="grid gap-2">
          <Pick
            label={s.layout}
            value={layout.id}
            options={format.layouts.map((each): [string, string] => [
              each.id,
              shownName(each.name, t)
            ])}
            onChange={(id) => {
              setLayoutId(id)
              setFrameId(null)
            }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const id = freshId('layout', format.layouts)
                set((draft) =>
                  draft.format.layouts.push({
                    id,
                    name: s.addLayout,
                    basedOn: layout.id,
                    hidden: [],
                    frames: []
                  })
                )
                setLayoutId(id)
              }}
            >
              {s.addLayout}
            </button>
            <button
              type="button"
              className="btn"
              disabled={format.layouts.length < 2}
              onClick={() => {
                set(
                  (draft) =>
                    void (draft.format.layouts = draft.format.layouts.filter(
                      (each) => each.id !== layout.id
                    ))
                )
                setLayoutId(format.layouts.find((each) => each.id !== layout.id)!.id)
              }}
            >
              {s.removeLayout}
            </button>
          </div>
          <Text
            label={s.layoutName}
            value={shownName(layout.name, t)}
            onChange={(name) => setLayout((draft) => void (draft.name = name))}
          />
          <Pick
            label={s.basedOn}
            value={layout.basedOn}
            options={[
              ['', s.noBase],
              ...format.layouts
                .filter((each) => each.id !== layout.id)
                .map((each): [string, string] => [each.id, shownName(each.name, t)])
            ]}
            onChange={(id) => setLayout((draft) => void (draft.basedOn = id))}
          />
          {uses.length > 0 && (
            <p className="text-[12px] text-ink-muted">
              {s.usedFor}: {uses.join('، ')}
            </p>
          )}
          {inherited.map((each) => (
            <Check
              key={each.id}
              label={s.hideInherited(shownName(each.name, t))}
              checked={!layout.hidden.includes(each.id)}
              onChange={(on) =>
                setLayout((draft) => {
                  draft.hidden = draft.hidden.filter((id) => id !== each.id)
                  if (!on) draft.hidden.push(each.id)
                })
              }
            />
          ))}
        </div>

        <h3 className={heading}>{s.frames}</h3>
        <ul className="mb-2 grid gap-1">
          {layout.frames.map((each) => (
            <li key={each.id}>
              <button
                type="button"
                className="btn w-full justify-start"
                aria-pressed={each.id === frameId}
                onClick={() => setFrameId(each.id)}
              >
                <span dir="auto" className="truncate">
                  {shownName(each.name, t)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => addFrame()}>
          {s.addFrame}
        </button>

        {frame && (
          <FrameFields
            frame={frame}
            unit={unit}
            onChange={(change) => setFrame(frame.id, change)}
            onDuplicate={() => addFrame(frame)}
            onRemove={() => removeFrame(frame.id)}
            onForward={() => restack(1)}
            onBackward={() => restack(-1)}
          />
        )}

        <h3 className={heading}>{s.exceptions}</h3>
        <p className="mb-2 text-[12px] text-ink-muted">{s.exceptionsHint}</p>
        <ul className="grid gap-2">
          {format.overrides.map((override, index) => (
            <li key={index} className="grid gap-2 rounded-[8px] border border-border p-2">
              <Pick
                label={s.chaptersSection}
                value={String(override.chapter)}
                options={[
                  ...book.chapters.map((id, n): [string, string] => [
                    String(id),
                    titles[id] || t.chapter(n + 1)
                  ]),
                  ...(book.chapters.includes(override.chapter)
                    ? []
                    : [[String(override.chapter), s.deletedChapter] as [string, string]])
                ]}
                onChange={(id) =>
                  set((draft) => void (draft.format.overrides[index].chapter = Number(id)))
                }
              />
              <Num
                label={s.pageOfChapter}
                value={override.page}
                min={1}
                onChange={(n) =>
                  set((draft) => void (draft.format.overrides[index].page = Math.round(n)))
                }
              />
              <Pick
                label={s.layout}
                value={override.layout}
                options={format.layouts.map((each): [string, string] => [
                  each.id,
                  shownName(each.name, t)
                ])}
                onChange={(id) => set((draft) => void (draft.format.overrides[index].layout = id))}
              />
              <button
                type="button"
                className="btn"
                onClick={() => set((draft) => void draft.format.overrides.splice(index, 1))}
              >
                {s.remove}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn mt-2"
          disabled={!book.chapters.length}
          onClick={() =>
            set((draft) =>
              draft.format.overrides.push({ chapter: book.chapters[0], page: 1, layout: layout.id })
            )
          }
        >
          {s.addException}
        </button>
      </section>

      <section className="studio-canvas" aria-label={s.layout}>
        <div className="studio-toolbar">
          <div role="radiogroup" aria-label={s.showing} className="flex gap-1">
            {[true, false].map((side) => (
              <button
                key={String(side)}
                type="button"
                role="radio"
                aria-checked={odd === side}
                className="btn h-7"
                onClick={() => setOdd(side)}
              >
                {side ? s.oddPreview : s.evenPreview}
              </button>
            ))}
          </div>
          <Check label={s.grid} checked={grid} onChange={setGrid} />
        </div>
        <div ref={canvas} className="designer-scroller" onPointerDown={() => setFrameId(null)}>
          <div
            className="preview-page designer"
            style={{
              width: page.width * PX_PER_MM * scale,
              height: page.height * PX_PER_MM * scale,
              ['--scale' as string]: scale
            }}
          >
            <div
              className={`book-page ${grid ? 'with-grid' : ''}`}
              dir={book.dir}
              style={{ width: `${page.width}mm`, height: `${page.height}mm` }}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            >
              <div
                className="margin-guide"
                style={{
                  left: `${content.left}mm`,
                  top: `${content.top}mm`,
                  width: `${content.width}mm`,
                  height: `${content.height}mm`
                }}
              />
              {shown.map((each) => {
                const own = layout.frames.includes(each)
                const text = fillFields(each.text, values).text
                const look = frameStyle(each, text, file, book, odd).style
                return (
                  <div
                    key={each.id}
                    className="page-frame designer-frame"
                    style={look}
                    data-own={own || undefined}
                    data-selected={each.id === frameId || undefined}
                    data-locked={each.locked || undefined}
                    role={own ? 'button' : undefined}
                    tabIndex={own ? 0 : undefined}
                    aria-label={
                      own
                        ? s.frameLabel(shownName(each.name, t), text.replace(/\n/g, ' '))
                        : undefined
                    }
                    aria-pressed={own ? each.id === frameId : undefined}
                    onPointerDown={own ? (e) => onPointerDown(e, each, 'move') : undefined}
                    onKeyDown={own ? (e) => onKeyDown(e, each) : undefined}
                    onFocus={own ? () => setFrameId(each.id) : undefined}
                  >
                    {text.split('\n').map((line, index) => (
                      <div key={index} dir="auto">
                        {line || ' '}
                      </div>
                    ))}
                    {own &&
                      each.id === frameId &&
                      !each.locked &&
                      HANDLES.map((handle) => (
                        <span
                          key={handle}
                          className="handle"
                          data-handle={handle}
                          aria-hidden="true"
                          onPointerDown={(e) => onPointerDown(e, each, handle)}
                        />
                      ))}
                  </div>
                )
              })}
              {guides.x !== null && (
                <div className="snap-guide-x" style={{ left: `${guides.x}mm` }} />
              )}
              {guides.y !== null && (
                <div className="snap-guide-y" style={{ top: `${guides.y}mm` }} />
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

function FrameFields(props: {
  frame: Frame
  unit: Unit
  onChange: (change: (draft: Frame) => void) => void
  onDuplicate: () => void
  onRemove: () => void
  onForward: () => void
  onBackward: () => void
}): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { frame, onChange } = props
  const textArea = useRef<HTMLTextAreaElement>(null)
  const set =
    <K extends keyof Frame>(key: K) =>
    (value: Frame[K]): void =>
      onChange((draft) => void (draft[key] = value))
  const insert = (field: string): void => {
    const area = textArea.current
    const at = area?.selectionStart ?? frame.text.length
    onChange(
      (draft) =>
        void (draft.text = `${frame.text.slice(0, at)}{${field}}${frame.text.slice(area?.selectionEnd ?? at)}`)
    )
  }
  return (
    <div className="mt-3 grid gap-2 rounded-[8px] border border-border p-2">
      <Text label={s.frameName} value={shownName(frame.name, t)} onChange={set('name')} />
      <label className="grid gap-1 text-[13px]">
        {s.frameText}
        <textarea
          ref={textArea}
          dir="auto"
          rows={3}
          className="field h-auto py-1.5"
          value={frame.text}
          onChange={(e) => set('text')(e.target.value)}
        />
      </label>
      <select
        aria-label={s.insertField}
        className="field"
        value=""
        onChange={(e) => e.target.value && insert(e.target.value)}
      >
        <option value="">{s.insertField}</option>
        {fields.map((field) => (
          <option key={field} value={field}>
            {s.fieldNames[field as keyof typeof s.fieldNames]}
          </option>
        ))}
      </select>
      <Pick
        label={s.anchorX}
        value={frame.anchorX}
        options={(['left', 'center', 'right', 'inside', 'outside'] as const).map(
          (a) => [a, s.anchorsX[a]] as const
        )}
        onChange={set('anchorX')}
      />
      <Pick
        label={s.anchorY}
        value={frame.anchorY}
        options={(['top', 'bottom'] as const).map((a) => [a, s.anchorsY[a]] as const)}
        onChange={set('anchorY')}
      />
      <Num label={s.x} value={frame.x} unit={props.unit} onChange={set('x')} />
      <Num label={s.y} value={frame.y} unit={props.unit} onChange={set('y')} />
      <Num label={s.w} value={frame.w} unit={props.unit} min={1} onChange={set('w')} />
      <Num label={s.h} value={frame.h} unit={props.unit} min={1} onChange={set('h')} />
      <Pick
        label={s.side}
        value={frame.side}
        options={(['all', 'odd', 'even'] as const).map((a) => [a, s.sides[a]] as const)}
        onChange={set('side')}
      />
      <Pick
        label={s.font}
        value={frame.font}
        options={fonts.map(
          (font) => [font, font ? font.replace(' Variable', '') : s.bookFont] as const
        )}
        onChange={set('font')}
      />
      <Num label={s.size2} value={frame.size} min={4} max={96} step={0.5} onChange={set('size')} />
      <Check
        label={s.bold}
        checked={frame.weight >= 600}
        onChange={(on) => set('weight')(on ? 700 : 400)}
      />
      <Check label={s.italic} checked={frame.italic} onChange={set('italic')} />
      <div className="flex items-center justify-between text-[13px]">
        <label htmlFor="frame-color">{s.color}</label>
        <input
          id="frame-color"
          type="color"
          value={frame.color}
          onChange={(e) => set('color')(e.target.value)}
        />
      </div>
      <Pick
        label={s.align}
        value={frame.align}
        options={(['left', 'center', 'right', 'inside', 'outside'] as const).map(
          (a) => [a, s.alignsX[a]] as const
        )}
        onChange={set('align')}
      />
      <Pick
        label={s.valign}
        value={frame.valign}
        options={(['top', 'middle', 'bottom'] as const).map((a) => [a, s.valigns[a]] as const)}
        onChange={set('valign')}
      />
      <Num label={s.line} value={frame.line} min={0} max={4} step={0.1} onChange={set('line')} />
      <Num
        label={s.inset}
        value={frame.inset}
        min={0}
        max={50}
        step={0.5}
        onChange={set('inset')}
      />
      <Check
        label={s.background}
        checked={frame.background !== ''}
        onChange={(on) => set('background')(on ? '#eeeeee' : '')}
      />
      {frame.background && (
        <div className="flex items-center justify-between text-[13px]">
          <label htmlFor="frame-background">{s.background}</label>
          <input
            id="frame-background"
            type="color"
            value={frame.background}
            onChange={(e) => set('background')(e.target.value)}
          />
        </div>
      )}
      <Num
        label={s.border}
        value={frame.border}
        min={0}
        max={10}
        step={0.25}
        onChange={set('border')}
      />
      <Check label={s.lock} checked={frame.locked} onChange={set('locked')} />
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn h-7" onClick={props.onDuplicate}>
          {s.duplicate}
        </button>
        <button type="button" className="btn h-7" onClick={props.onForward}>
          {s.forward}
        </button>
        <button type="button" className="btn h-7" onClick={props.onBackward}>
          {s.backward}
        </button>
        <button type="button" className="btn h-7" disabled={frame.locked} onClick={props.onRemove}>
          {s.remove}
        </button>
      </div>
    </div>
  )
}

export default Designer
