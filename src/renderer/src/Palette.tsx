import { useState } from 'react'
import { flushSync } from 'react-dom'
import { type CommandId, defs, groups, isCommandId, keyLabel, label } from '../../shared/commands'
import type { UiLang } from '../../shared/settings'
import type { MenuState } from '../../shared/types'
import { fuzzyScore } from './fuzzy'
import { useStrings } from './strings'
import Dialog from './ui/Dialog'
import { type Actions, isMac, runCommand } from './useCommands'

export interface ChapterEntry {
  id: number
  title: string
  // Known once counted (Statistics), else left out.
  words?: number
}

interface Props {
  // 'shortcuts' lists the keys and runs nothing; 'chapters' is Quick Open.
  mode: 'commands' | 'shortcuts' | 'chapters' | null
  actions: Actions
  choices: MenuState['choices']
  uiLang: UiLang
  chapters: ChapterEntry[]
  // Words of a chapter counted earlier, if any.
  wordsOf: (id: number) => number | undefined
  // Chapter ids, most recently opened first.
  recent: number[]
  onOpenChapter: (id: number) => void
  onClose: () => void
}

interface Entry {
  key: string
  id?: CommandId
  arg?: string | number
  group: string
  label: string
  // Searched too, so English words find a command in the Urdu interface.
  english: string
  // As shown: "Ctrl+Shift+P", or "⌘⇧P" on macOS.
  keys?: string
  enabled: boolean
  chapter?: number
  detail?: string
}

// Values the palette lists as commands of their own; the chapters and recent books are in the menu.
const expanded = ['view.theme', 'format.font'] as const

const shortcut = (keys: string[]): string => keys.map((k) => keyLabel(k, isMac)).join(' / ')

function entries(props: Props, extra: [string, string[]][]): Entry[] {
  const { actions, choices, uiLang: lang } = props
  const group = (id: CommandId): string => groups[defs[id].group][lang].replaceAll('&', '')
  const list: Entry[] = []
  for (const id of Object.keys(defs).filter(isCommandId)) {
    const action = actions[id]
    const def = defs[id]
    if (!action || (id === 'tools.palette' && props.mode === 'commands')) continue
    const enabled = action.enabled !== false
    const common = { id, group: group(id), enabled }
    if (expanded.includes(id as (typeof expanded)[number])) {
      for (const item of choices[id as (typeof expanded)[number]]?.items ?? []) {
        list.push({
          ...common,
          key: `${id}:${item.value}`,
          arg: item.value,
          label: `${label(id, lang)}: ${item.label}`,
          english: `${def.en} ${item.value}`
        })
      }
    } else if (!def.arg) {
      const keys = def.keys && shortcut([def.keys])
      list.push({ ...common, key: id, label: label(id, lang), english: def.en, keys })
    }
  }
  if (props.mode === 'shortcuts') {
    const other = groups.edit[lang].replaceAll('&', '')
    return [
      ...list.filter((entry) => entry.keys),
      ...extra.map(([name, keys]) => ({
        key: name,
        group: other,
        label: name,
        english: name,
        keys: shortcut(keys),
        enabled: true
      }))
    ]
  }
  return list
}

// Chapters matching `query` by fuzzy title (or number), best first; ties and an empty query go to the
// most recently opened, then to book order.
function chapterEntries(props: Props, query: string, words: (n: number) => string): Entry[] {
  const rank = (id: number): number => {
    const at = props.recent.indexOf(id)
    return at === -1 ? Infinity : at
  }
  return props.chapters
    .map((chapter, index) => ({
      chapter,
      index,
      score: fuzzyScore(query, `${index + 1} ${chapter.title}`)
    }))
    .filter((x) => x.score !== null)
    .sort(
      (a, b) =>
        Math.round(b.score!) - Math.round(a.score!) ||
        rank(a.chapter.id) - rank(b.chapter.id) ||
        b.score! - a.score! ||
        a.index - b.index
    )
    .map(({ chapter, index }) => ({
      key: `chapter:${chapter.id}`,
      chapter: chapter.id,
      group: '',
      label: `${index + 1}. ${chapter.title}`,
      english: '',
      enabled: true,
      detail: (() => {
        const count = chapter.words ?? props.wordsOf(chapter.id)
        return count === undefined ? undefined : words(count)
      })()
    }))
}

// The command palette, the same list as a reference of keyboard shortcuts, and Quick Open.
function Palette(props: Props): React.JSX.Element {
  const { mode, actions, onClose } = props
  const t = useStrings()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const shortcuts = mode === 'shortcuts'
  const chapters = mode === 'chapters'

  const words = query.trim().toLowerCase()
  const shown = chapters
    ? chapterEntries(props, query, (n) => t.words(n.toLocaleString(t.locale), n))
    : entries(props, [
        [t.keysUndo, ['Mod+Z']],
        [t.keysRedo, ['Mod+Shift+Z']],
        [t.keysMoveChapter, ['Alt+↑', 'Alt+↓']],
        [t.keysEscape, ['Esc']]
      ]).filter((entry) =>
        `${entry.label} ${entry.english} ${entry.group}`.toLowerCase().includes(words)
      )
  const current = Math.min(active, shown.length - 1)

  const close = (): void => {
    setQuery('')
    setActive(0)
    onClose()
  }

  const run = (entry: Entry | undefined): void => {
    if (entry?.chapter !== undefined) {
      flushSync(close)
      return props.onOpenChapter(entry.chapter)
    }
    if (shortcuts || !entry?.id || !entry.enabled) return
    // Closed first, so focus is back where it was before the command moves it.
    flushSync(close)
    runCommand(actions, entry.id, entry.arg)
  }

  const onKey = (event: React.KeyboardEvent): void => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) setActive((current + step + shown.length) % shown.length)
    else if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(shown.length - 1)
    else if (event.key === 'Enter') run(shown[current])
    // A search field would only clear its text on the first Escape.
    else if (event.key === 'Escape') close()
    else return
    event.preventDefault()
  }

  const optionId = (index: number): string => `palette-option-${index}`
  const title = chapters ? t.quickOpen : shortcuts ? t.shortcuts : t.palette
  const hint = chapters ? t.findChapter : shortcuts ? t.filterShortcuts : t.findCommand

  return (
    <Dialog open={mode !== null} title={title} onClose={close}>
      <input
        data-autofocus
        type="search"
        dir="auto"
        className="field mb-3 w-full"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={current >= 0 ? optionId(current) : undefined}
        aria-label={hint}
        placeholder={hint}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onKeyDown={onKey}
      />
      <div
        id="palette-list"
        role="listbox"
        aria-label={title}
        className="-mx-2 max-h-[min(60vh,28rem)] overflow-y-auto"
      >
        {shown.length === 0 && (
          <p className="px-2 py-3 text-[13px] text-ink-muted">
            {chapters ? t.noMatches : t.noCommands}
          </p>
        )}
        {shown.map((entry, index) => {
          const heading = entry.group && entry.group !== shown[index - 1]?.group
          return (
            <div key={entry.key}>
              {heading && (
                <p className="label px-2 pt-3 pb-1" aria-hidden="true">
                  {entry.group}
                </p>
              )}
              <div
                id={optionId(index)}
                role="option"
                aria-selected={index === current}
                aria-disabled={!shortcuts && !entry.enabled}
                className={`flex h-8 cursor-default items-center gap-4 rounded-[6px] px-2 text-[13px] ${
                  index === current ? 'bg-accent-soft' : ''
                } ${!shortcuts && !entry.enabled ? 'text-ink-faint' : ''}`}
                onMouseMove={() => index !== current && setActive(index)}
                onClick={() => run(entry)}
              >
                <span className="flex-1 truncate">
                  <bdi>{entry.label}</bdi>
                </span>
                {entry.detail && (
                  <span className="shrink-0 text-[12px] text-ink-muted tabular-nums">
                    {entry.detail}
                  </span>
                )}
                {entry.keys && (
                  <kbd dir="ltr" className="shrink-0 font-sans text-[12px] text-ink-muted">
                    {entry.keys}
                  </kbd>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </Dialog>
  )
}

export default Palette
