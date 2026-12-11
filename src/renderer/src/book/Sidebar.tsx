interface Props {
  chapters: number[]
  titles: Record<number, string>
  activeId: number | undefined
  onSelect: (id: number) => void
  onRename: (title: string) => void
  onMove: (offset: -1 | 1) => void
  onAdd: () => void
}

const button = 'rounded border px-2 py-1 disabled:opacity-40'

// The open chapter is the one that can be renamed and moved.
function Sidebar(props: Props): React.JSX.Element {
  const { chapters, titles, activeId } = props
  return (
    <nav aria-label="Chapters" className="w-52 shrink-0 text-sm">
      <ol className="mb-2">
        {chapters.map((id, index) => {
          const name = `Chapter ${index + 1}`
          return (
            <li key={id} className="mb-1">
              {id === activeId ? (
                <div className="flex gap-1">
                  <input
                    className="min-w-0 flex-1 rounded border-2 px-2 py-1"
                    aria-label={`${name} title`}
                    aria-current="true"
                    dir="auto"
                    placeholder={name}
                    defaultValue={titles[id]}
                    onBlur={(e) => props.onRename(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />
                  <button
                    type="button"
                    className={button}
                    aria-label="Move chapter up"
                    disabled={index === 0}
                    onClick={() => props.onMove(-1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={button}
                    aria-label="Move chapter down"
                    disabled={index === chapters.length - 1}
                    onClick={() => props.onMove(1)}
                  >
                    ↓
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="w-full rounded px-2 py-1 text-start hover:bg-(--hover)"
                  dir="auto"
                  onClick={() => props.onSelect(id)}
                >
                  {titles[id] || name}
                </button>
              )}
            </li>
          )
        })}
      </ol>
      <button type="button" className={button} onClick={props.onAdd}>
        Add chapter
      </button>
    </nav>
  )
}

export default Sidebar
