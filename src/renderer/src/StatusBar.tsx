import { progress } from './book/session'
import { useStrings } from './strings'
import { zooms } from './zoom'
import Icon from './ui/Icon'

interface Props {
  save: 'saved' | 'saving' | 'failed'
  // The open chapter's place in the book, from 1.
  index: number
  count: number
  words: number
  // The scene the caret is in, by name, and its words.
  scene?: { name: string; words: number }
  // Words added (or removed) in the chapters opened since the book was.
  session: number
  // The session goal in words, 0 for none.
  goal: number
  onSession: () => void
  zoom: number
  onZoom: (zoom: number) => void
}

// A quiet line under the manuscript. Tabular digits, so numbers do not shift as they change.
function StatusBar(props: Props): React.JSX.Element {
  const { save, index, count, words, session, goal, zoom, onZoom } = props
  const t = useStrings()
  const step = zooms.indexOf(zoom)
  const number = (n: number): string => n.toLocaleString(t.locale)
  const dot = { saved: 'bg-success', saving: 'bg-ink-faint', failed: 'bg-danger' }[save]
  return (
    <footer className="statusbar flex h-7 shrink-0 items-center gap-4 border-t border-border bg-sidebar ps-4 pe-2 text-[12px] text-ink-muted tabular-nums">
      <span
        role="status"
        className={`flex items-center gap-1.5 ${save === 'failed' ? 'text-danger' : ''}`}
      >
        <span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
        {{ saved: t.saved, saving: t.saving, failed: t.notSaved }[save]}
      </span>
      <span>
        {t.chapter(index)} / {number(count)}
      </span>
      {props.scene && (
        // Only the name is isolated: an Urdu name must not turn the English count around.
        <span className="max-w-48 truncate">
          <bdi>{props.scene.name}</bdi>: {t.words(number(props.scene.words), props.scene.words)}
        </span>
      )}
      <span>{t.words(number(words), words)}</span>
      {(session !== 0 || goal > 0) && (
        // Opens the statistics, where the goal is set.
        <button
          type="button"
          className="session rounded-[4px] px-1 hover:bg-hover"
          onClick={props.onSession}
        >
          {t.session(
            // Isolated left to right, so the sign and the goal stay in place in Urdu.
            `\u2066${session > 0 ? '+' : session < 0 ? '−' : ''}${number(Math.abs(session))}` +
              `${goal > 0 ? ` / ${number(goal)}` : ''}\u2069`
          )}
          {goal > 0 && (
            <span
              aria-hidden="true"
              className="block h-px bg-accent"
              style={{ width: `${progress(session, goal).percent}%` }}
            />
          )}
        </button>
      )}
      <span className="ms-auto flex items-center">
        <button
          type="button"
          className="icon-btn size-6"
          aria-label={t.zoomOut}
          title={t.zoomOut}
          disabled={step === 0}
          onClick={() => onZoom(zooms[step - 1])}
        >
          <Icon name="minus" className="size-3.5" />
        </button>
        <button
          type="button"
          className="w-11 rounded-[4px] py-0.5 text-center hover:bg-hover"
          title={t.resetZoom}
          onClick={() => onZoom(1)}
        >
          {number(Math.round(zoom * 100))}%
        </button>
        <button
          type="button"
          className="icon-btn size-6"
          aria-label={t.zoomIn}
          title={t.zoomIn}
          disabled={step === zooms.length - 1}
          onClick={() => onZoom(zooms[step + 1])}
        >
          <Icon name="plus" className="size-3.5" />
        </button>
      </span>
    </footer>
  )
}

export default StatusBar
