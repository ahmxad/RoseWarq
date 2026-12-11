import { useRef, useState } from 'react'
import type { SearchResults } from '../../shared/types'

interface Props {
  chapters: number[]
  titles: Record<number, string>
  search: (query: string) => Promise<SearchResults>
  onOpen: (id: number) => void
}

// A search box, and below it the matching chapters. Searches while typing.
function Search({ chapters, titles, search, onOpen }: Props): React.JSX.Element {
  const [found, setFound] = useState<SearchResults | null>(null)
  const timer = useRef<number>(undefined)
  // Only the latest query's answer is shown.
  const latest = useRef(0)

  const onInput = (query: string): void => {
    clearTimeout(timer.current)
    const ticket = ++latest.current
    if (!query.trim()) return setFound(null)
    timer.current = window.setTimeout(async () => {
      const answer = await search(query)
      if (ticket === latest.current) setFound(answer)
    }, 150)
  }

  return (
    <>
      <input
        type="search"
        dir="auto"
        className="rounded border px-2 py-1"
        aria-label="Search the book"
        placeholder="Search"
        onChange={(e) => onInput(e.target.value)}
      />
      {found && (
        <ol aria-label="Search results" className="max-h-60 basis-full overflow-y-auto">
          {found.skipped > 0 && (
            <li className="text-(--error)">
              {/* Its file could not be read, so it was not searched. */}
              {found.skipped} {found.skipped === 1 ? 'chapter' : 'chapters'} skipped
            </li>
          )}
          {found.results.length === 0 && <li>No matches</li>}
          {found.results.map(({ id, snippet }) => (
            <li key={id}>
              <button
                type="button"
                className="w-full rounded px-2 py-1 text-start hover:bg-(--hover)"
                onClick={() => onOpen(id)}
              >
                <b dir="auto">{titles[id] || `Chapter ${chapters.indexOf(id) + 1}`}</b>{' '}
                <span dir="auto" className="text-(--muted)">
                  {snippet}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

export default Search
