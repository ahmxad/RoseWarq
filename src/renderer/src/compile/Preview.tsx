import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Dir } from '../../../shared/types'
import { useStrings } from '../strings'

export type PreviewMode = 'single' | 'spread' | 'grid'
export type Zoom = 'page' | 'width' | number

const PX_PER_MM = 96 / 25.4
const GRID_SCALE = 0.18

interface Props {
  // The compiled pages themselves: the preview shows these elements, as the PDF prints them.
  pages: HTMLElement[]
  width: number
  height: number
  dir: Dir
  mode: PreviewMode
  zoom: Zoom
  // The page to show; set by the toolbar and warnings, and by scrolling.
  current: number
  onCurrent: (index: number) => void
  stale: boolean
}

// Scales with a transform, which never lays the text out again, so what is shown is what prints.
function Preview(props: Props): React.JSX.Element {
  const t = useStrings()
  const scroller = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 800, height: 600 })
  const shown = useRef(props.current)

  useEffect(() => {
    const element = scroller.current!
    const observer = new ResizeObserver(() =>
      setBox({ width: element.clientWidth, height: element.clientHeight })
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const across = props.mode === 'spread' ? 2 : 1
  const pageWidth = props.width * PX_PER_MM
  const pageHeight = props.height * PX_PER_MM
  const room = { width: box.width - 48, height: box.height - 48 }
  const scale =
    props.mode === 'grid'
      ? GRID_SCALE
      : props.zoom === 'width'
        ? room.width / (pageWidth * across)
        : props.zoom === 'page'
          ? Math.min(room.width / (pageWidth * across), room.height / pageHeight)
          : props.zoom

  // Puts each page in a frame of its scaled size; spreads pair even and odd pages, the first
  // page alone on its own side.
  useLayoutEffect(() => {
    const host = scroller.current!.firstElementChild as HTMLElement
    const frame = (page: HTMLElement | null): HTMLElement => {
      const element = document.createElement('div')
      element.className = 'preview-page'
      element.style.width = `${pageWidth * scale}px`
      element.style.height = `${pageHeight * scale}px`
      if (page) element.append(page)
      else element.classList.add('preview-empty')
      return element
    }
    const rows: HTMLElement[] = []
    if (props.mode === 'spread') {
      const pages: (HTMLElement | null)[] = [null, ...props.pages]
      for (let i = 0; i < pages.length; i += 2) {
        const row = document.createElement('div')
        row.className = 'preview-spread'
        row.dir = props.dir
        row.append(frame(pages[i]), frame(pages[i + 1] ?? null))
        rows.push(row)
      }
    } else {
      rows.push(...props.pages.map(frame))
    }
    host.replaceChildren(...rows)
    host.style.setProperty('--scale', String(scale))
    props.pages[shown.current]?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [props.pages, props.mode, scale, pageWidth, pageHeight, props.dir])

  // Scrolls to the page the toolbar or a warning asked for.
  const { current, pages } = props
  useEffect(() => {
    if (current === shown.current) return
    shown.current = current
    pages[current]?.parentElement?.scrollIntoView({ block: 'start' })
  }, [current, pages])

  // The first page in view is the current one.
  const onScroll = (): void => {
    const top = scroller.current!.getBoundingClientRect().top
    const index = props.pages.findIndex(
      (page) => page.parentElement!.getBoundingClientRect().bottom > top + 24
    )
    if (index >= 0 && index !== shown.current) {
      shown.current = index
      props.onCurrent(index)
    }
  }

  return (
    <div
      ref={scroller}
      className="preview-scroller"
      data-mode={props.mode}
      aria-label={t.studio.tabs.preview}
      aria-busy={props.stale}
      tabIndex={0}
      onScroll={onScroll}
    >
      <div className="preview-pages" />
    </div>
  )
}

export default Preview
