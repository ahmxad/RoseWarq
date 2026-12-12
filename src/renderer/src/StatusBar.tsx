import { useStrings } from './strings'

interface Props {
  // The open chapter's place in the book, from 1.
  index: number
  count: number
  words: number
}

// A quiet line under the manuscript. Tabular digits, so numbers do not shift as they change.
function StatusBar({ index, count, words }: Props): React.JSX.Element {
  const t = useStrings()
  return (
    <footer className="statusbar flex h-7 shrink-0 items-center gap-4 border-t border-border bg-sidebar px-4 text-[12px] text-ink-muted tabular-nums">
      <span>
        {t.chapter(index)} / {count.toLocaleString(t.locale)}
      </span>
      <span>{t.words(words.toLocaleString(t.locale), words)}</span>
    </footer>
  )
}

export default StatusBar
