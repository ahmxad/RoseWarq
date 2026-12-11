import { useRef, useState } from 'react'
import type { SearchResult } from '../../shared/types'

interface Props {
  chapters: number[]
  titles: Record<number, string>
  search: (query: string) => Promise<SearchResult[]>
  onOpen: (id: number) => void
}

// A search box, and below it the matching chapters. Searches while typing.
function Search({ chapters, titles, search, onOpen }: Props): React.JSX.Element {
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const timer = useRef<number>(undefined)
  // Only the latest query's answer is shown.
  const latest = useRef(0)

  const onInput = (query: string): void => {
    clearTimeout(timer.current)
    const ticket = ++latest.current
    if (!query.trim()) return setResults(null)
    timer.current = window.setTimeout(async () => {
      const found = await search(query)
      if (ticket === latest.current) setResults(found)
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
      {results && (
        <ol aria-label="Search results" className="max-h-60 basis-full overflow-y-auto">
          {results.length === 0 && <li>No matches</li>}
          {results.map(({ id, snippet }) => (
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
