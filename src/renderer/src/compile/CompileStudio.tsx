import { useEffect, useRef, useState } from 'react'
import {
  type CompileFile,
  compileDefaults,
  conformCompile,
  type Preset,
  unsupported
} from '../../../shared/compile'
import type { Book, ExportKind } from '../../../shared/types'
import { errorText } from '../errors'
import { shownName, useStrings } from '../strings'
import Icon from '../ui/Icon'
import { compose, type CompileWarning, type Composition } from './compose'
import Designer from './Designer'
import type { Unit } from './layouts'
import { DocumentPanel, HeadsPanel, PagePanel, SectionsPanel, TypePanel } from './Panels'
import Preview, { type PreviewMode, type Zoom } from './Preview'

const tabs = ['document', 'page', 'sections', 'type', 'heads', 'layouts', 'preview'] as const
type Tab = (typeof tabs)[number]

// Settings are written this long after the last change, and pages laid out this long after.
const SAVE_DELAY = 600
const COMPOSE_DELAY = 250

interface Props {
  book: Book
  titles: Record<number, string>
  // Saves the open chapter, then reads every chapter file.
  readTexts: () => Promise<string[]>
  // Exports with these settings, which may not be on disk yet.
  onExport: (kind: ExportKind, file: CompileFile) => Promise<void>
  onBack: () => void
  // Shows the Preview tab when it goes up (Final Preview); 0 opens the first tab.
  preview: number
}

// How the finished book looks: settings on one side, the real pages on the other.
function CompileStudio(props: Props): React.JSX.Element {
  const t = useStrings()
  const s = t.studio
  const { book } = props
  const [file, setFile] = useState<CompileFile>(compileDefaults)
  const [mtime, setMtime] = useState<number | null>(null)
  // Saved only after the file was read, and never over one that could not be read.
  const [state, setState] = useState<'loading' | 'ready' | 'unreadable'>('loading')
  const [problem, setProblem] = useState('')
  const [conflict, setConflict] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [presetList, setPresetList] = useState<Preset[]>([])
  const [tab, setTab] = useState<Tab>(props.preview ? 'preview' : 'document')
  const [asked, setAsked] = useState(props.preview)
  if (props.preview !== asked) {
    setAsked(props.preview)
    if (props.preview) setTab('preview')
  }
  const [unit, setUnit] = useState<Unit>('mm')
  const [texts, setTexts] = useState<string[] | null>(null)
  const [composition, setComposition] = useState<Composition | null>(null)
  // The settings and texts the shown pages were made from: other ones are being laid out.
  const [madeFrom, setMadeFrom] = useState<{ file: CompileFile; texts: string[] } | null>(null)
  const [mode, setMode] = useState<PreviewMode>('single')
  const [zoom, setZoom] = useState<Zoom>('page')
  const [current, setCurrent] = useState(0)
  const [busy, setBusy] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const generation = useRef(0)

  const load = (): void => {
    window.api.book.readCompile().then(
      (read) => {
        setFile(read.file ?? compileDefaults)
        setMtime(read.mtime)
        setState('ready')
        setConflict(false)
        setDirty(false)
      },
      (error) => {
        setProblem(s.unreadable(errorText(error)))
        setState('unreadable')
      }
    )
  }

  const refresh = (): void => {
    props.readTexts().then(setTexts, (error) => setProblem(s.composeFailed(errorText(error))))
  }

  useEffect(() => {
    load()
    refresh()
    window.api.compile.presets().then(setPresetList, () => {})
    // Once per book.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Every change goes through the same checks as a file from disk.
  const set = (change: (draft: CompileFile) => void): void => {
    setFile((old) => {
      const draft = structuredClone(old)
      change(draft)
      return conformCompile(draft)
    })
    setDirty(true)
  }

  useEffect(() => {
    if (!dirty || state !== 'ready' || conflict) return
    const timer = setTimeout(() => {
      window.api.book.writeCompile(file, mtime).then(
        (time) => {
          setMtime(time)
          setDirty(false)
          setProblem('')
        },
        (error) => {
          const text = errorText(error)
          if (text.includes('changed on disk')) setConflict(true)
          else setProblem(s.notSaved(text))
        }
      )
    }, SAVE_DELAY)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, dirty, state, conflict])

  // A newer compile makes an older one stop and drop its pages.
  useEffect(() => {
    if (!texts) return
    const run = ++generation.current
    const timer = setTimeout(() => {
      compose(file, book, texts, host.current!, () => run === generation.current).then(
        (result) => {
          if (!result || run !== generation.current) return
          setComposition(result)
          setMadeFrom({ file, texts })
          setCurrent((page) => Math.min(page, result.pages.length - 1))
        },
        (error) => {
          if (run !== generation.current) return
          setMadeFrom({ file, texts })
          setProblem(s.composeFailed(errorText(error)))
        }
      )
    }, COMPOSE_DELAY)
    return () => clearTimeout(timer)
  }, [file, texts, book, s])
  const composing = madeFrom?.file !== file || madeFrom.texts !== texts

  const keepMine = async (): Promise<void> => {
    try {
      const { mtime: now } = await window.api.book.readCompile().catch(() => ({ mtime }))
      setMtime(await window.api.book.writeCompile(file, now ?? null))
      setConflict(false)
      setDirty(false)
    } catch (error) {
      setProblem(s.notSaved(errorText(error)))
    }
  }

  const exportAs = async (kind: ExportKind): Promise<void> => {
    setBusy(true)
    try {
      await props.onExport(kind, file)
    } finally {
      setBusy(false)
    }
  }

  const pages = composition?.pages ?? []
  const total = pages.length
  const go = (index: number): void => setCurrent(Math.max(0, Math.min(total - 1, index)))
  const zoomBy = (factor: number): void => {
    const now = typeof zoom === 'number' ? zoom : 1
    setZoom(Math.min(4, Math.max(0.2, now * factor)))
  }

  const warningText = (w: CompileWarning): string => {
    const page = 'page' in w ? w.page + 1 : 0
    switch (w.code) {
      case 'override':
        return s.warning.override(props.titles[w.chapter] || s.deletedChapter, w.page)
      case 'sameNumbers':
        return s.warning.sameNumbers(page)
      case 'blank':
        return s.warning.blank(w.count)
      case 'frameOverflow':
      case 'frameOutside':
        return s.warning[w.code](shownName(w.frame, t), page)
      case 'missingField':
        return s.warning.missingField(
          s.fieldNames[w.field as keyof typeof s.fieldNames] ?? w.field,
          page
        )
      case 'missingFont':
        return s.warning.missingFont(w.font)
      default:
        return s.warning[w.code](page)
    }
  }

  const onTabKey = (e: React.KeyboardEvent): void => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const step = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      Home: -tabs.length,
      End: tabs.length
    }[e.key]
    if (step === undefined) return
    e.preventDefault()
    const next = tabs[Math.max(0, Math.min(tabs.length - 1, tabs.indexOf(tab) + step))]
    setTab(next)
    document.getElementById(`studio-tab-${next}`)?.focus()
  }

  const panelProps = { file, set, book, unit }
  const panel = {
    document: (
      <DocumentPanel
        {...panelProps}
        presets={presetList}
        readOnly={state !== 'ready'}
        onSavePreset={(name) =>
          window.api.compile
            .savePreset({ name, format: file.format })
            .then(setPresetList, (e) => setProblem(errorText(e)))
        }
        onRemovePreset={(name) =>
          window.api.compile.removePreset(name).then(setPresetList, (e) => setProblem(errorText(e)))
        }
        onImportPreset={() =>
          window.api.compile.importPreset().then(
            (list) => list && setPresetList(list),
            (e) => setProblem(errorText(e))
          )
        }
        onExportPreset={(preset) =>
          void window.api.compile.exportPreset(preset).catch((e) => setProblem(errorText(e)))
        }
      />
    ),
    page: <PagePanel {...panelProps} onUnit={setUnit} />,
    sections: <SectionsPanel {...panelProps} />,
    type: <TypePanel {...panelProps} />,
    heads: <HeadsPanel {...panelProps} />,
    layouts: null,
    preview: (
      <>
        <h3 className="mb-2 text-[13px] font-semibold">{s.warnings}</h3>
        {composition && composition.warnings.length === 0 && (
          <p className="text-[13px] text-ink-muted">{s.noWarnings}</p>
        )}
        <ul className="grid gap-1">
          {composition?.warnings.map((w, index) => (
            <li key={index}>
              <button
                type="button"
                className="w-full rounded-[6px] px-2 py-1.5 text-start text-[13px] hover:bg-hover"
                data-warning={w.code}
                onClick={() => {
                  if ('page' in w && w.code !== 'override') go(w.page)
                  else if (w.code === 'override') setTab('layouts')
                }}
              >
                {warningText(w)}
              </button>
            </li>
          ))}
        </ul>
        <h3 className="mt-5 mb-2 text-[13px] font-semibold">{s.formats}</h3>
        <ul className="grid gap-1 text-[12px] text-ink-muted">
          {(['pdf', 'docx', 'epub'] as const).map((kind) => {
            const missing = unsupported(file, book.dir, kind)
            return (
              <li key={kind}>
                <b className="text-ink">{kind.toUpperCase()}</b>:{' '}
                {missing.length
                  ? `${s.leftOut} ${missing.map((f) => s.features[f]).join('; ')}`
                  : s.keepsAll}
              </li>
            )
          })}
        </ul>
      </>
    )
  }[tab]

  return (
    <div className="studio">
      <div className="studio-bar">
        <div role="tablist" aria-label={s.title} className="studio-tabs" onKeyDown={onTabKey}>
          {tabs.map((name) => (
            <button
              key={name}
              id={`studio-tab-${name}`}
              type="button"
              role="tab"
              aria-selected={tab === name}
              aria-controls="studio-body"
              tabIndex={tab === name ? 0 : -1}
              className="studio-tab"
              onClick={() => setTab(name)}
            >
              {s.tabs[name]}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <span className="label">{s.exportAs}</span>
        {(['pdf', 'docx', 'epub'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className={`btn h-7 ${kind === 'pdf' ? 'btn-primary' : ''}`}
            aria-label={`${s.exportAs} ${kind.toUpperCase()}`}
            disabled={busy || (kind === 'pdf' && (!composition || composing))}
            onClick={() => void exportAs(kind)}
          >
            {kind.toUpperCase()}
          </button>
        ))}
        <button
          type="button"
          className="icon-btn h-7 w-7"
          aria-label={s.back}
          title={s.back}
          onClick={props.onBack}
        >
          <Icon name="close" />
        </button>
      </div>
      {problem && (
        <p role="alert" className="notice studio-notice text-danger">
          <span className="flex-1">{problem}</span>
          {state === 'unreadable' &&
            (resetting ? (
              <button
                type="button"
                className="btn btn-danger h-7"
                onClick={() => {
                  setResetting(false)
                  window.api.book.resetCompile().then(
                    (time) => {
                      setFile(compileDefaults)
                      setMtime(time)
                      setDirty(false)
                      setState('ready')
                      setProblem('')
                    },
                    (error) => setProblem(s.notSaved(errorText(error)))
                  )
                }}
              >
                {s.resetConfirm}
              </button>
            ) : (
              <button type="button" className="btn h-7" onClick={() => setResetting(true)}>
                {s.reset}
              </button>
            ))}
        </p>
      )}
      {conflict && (
        <p role="status" className="notice studio-notice">
          <span className="flex-1">{s.changedOnDisk}</span>
          <button type="button" className="btn h-7" onClick={load}>
            {t.reload}
          </button>
          <button type="button" className="btn h-7" onClick={() => void keepMine()}>
            {t.keepMine}
          </button>
        </p>
      )}
      <div
        id="studio-body"
        role="tabpanel"
        aria-labelledby={`studio-tab-${tab}`}
        className="studio-body"
      >
        {tab === 'layouts' ? (
          <Designer file={file} set={set} book={book} titles={props.titles} unit={unit} />
        ) : (
          <>
            <section className="studio-panel" aria-label={s.tabs[tab]}>
              {panel}
            </section>
            <section className="studio-canvas" aria-label={s.tabs.preview}>
              <div className="studio-toolbar">
                <div role="radiogroup" aria-label={s.tabs.preview} className="flex gap-1">
                  {(['single', 'spread', 'grid'] as const).map((each) => (
                    <button
                      key={each}
                      type="button"
                      role="radio"
                      aria-checked={mode === each}
                      className="btn h-7 px-2"
                      onClick={() => setMode(each)}
                    >
                      {{ single: s.single, spread: s.spread, grid: s.thumbnails }[each]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.zoomOut}
                  title={s.zoomOut}
                  onClick={() => zoomBy(1 / 1.2)}
                >
                  <Icon name="minus" />
                </button>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.zoomIn}
                  title={s.zoomIn}
                  onClick={() => zoomBy(1.2)}
                >
                  <Icon name="plus" />
                </button>
                <button
                  type="button"
                  className="btn h-7 px-2"
                  aria-pressed={zoom === 'page'}
                  onClick={() => setZoom('page')}
                >
                  {s.fitPage}
                </button>
                <button
                  type="button"
                  className="btn h-7 px-2"
                  aria-pressed={zoom === 'width'}
                  onClick={() => setZoom('width')}
                >
                  {s.fitWidth}
                </button>
                <span className="flex-1" />
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.previous}
                  disabled={current <= 0}
                  onClick={() => go(current - 1)}
                >
                  <Icon name="chevron" className="-scale-x-100 rtl:scale-x-100" />
                </button>
                <input
                  aria-label={s.goToPage}
                  type="number"
                  className="field h-7 w-14 px-1.5 tabular-nums"
                  min={1}
                  max={total}
                  value={total ? current + 1 : 0}
                  onChange={(e) =>
                    Number.isFinite(e.target.valueAsNumber) && go(e.target.valueAsNumber - 1)
                  }
                />
                <span className="text-[12px] text-ink-muted tabular-nums" aria-live="polite">
                  {composing ? s.composing : s.pageOf(total ? current + 1 : 0, total)}
                </span>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.next}
                  disabled={current >= total - 1}
                  onClick={() => go(current + 1)}
                >
                  <Icon name="chevron" className="rtl:-scale-x-100" />
                </button>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.refresh}
                  title={s.refresh}
                  onClick={refresh}
                >
                  <Icon name="refresh" />
                </button>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  aria-label={s.fullScreen}
                  title={s.fullScreen}
                  onClick={() =>
                    void document
                      .querySelector('.studio-canvas .preview-scroller')
                      ?.requestFullscreen()
                  }
                >
                  <Icon name="focus" />
                </button>
              </div>
              <Preview
                pages={pages}
                width={file.format.page.width}
                height={file.format.page.height}
                dir={book.dir}
                mode={mode}
                zoom={zoom}
                current={current}
                onCurrent={setCurrent}
                stale={composing}
              />
            </section>
          </>
        )}
      </div>
      <div ref={host} className="compose-host" aria-hidden="true" />
    </div>
  )
}

export default CompileStudio
