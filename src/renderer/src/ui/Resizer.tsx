interface Props {
  label: string
  // The panel's side of the window: the handle is on its other edge, toward the text.
  side: 'start' | 'end'
  min: number
  max: number
  initial: number
  width: number
  onWidth: (width: number) => void
}

// Moving toward the text makes the panel wider, on either side and in either direction.
const sign = (side: Props['side']): number =>
  (document.documentElement.dir === 'rtl' ? -1 : 1) * (side === 'start' ? 1 : -1)

// The drag handle on a side panel's inner edge; arrow keys resize it too, double-click resets it.
function Resizer({ label, side, min, max, initial, width, onWidth }: Props): React.JSX.Element {
  const clamp = (value: number): number => Math.min(max, Math.max(min, value))

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    const handle = event.currentTarget
    const start = { x: event.clientX, width }
    handle.setPointerCapture(event.pointerId)
    const move = (e: PointerEvent): void =>
      onWidth(clamp(start.width + sign(side) * (e.clientX - start.x)))
    handle.addEventListener('pointermove', move)
    handle.addEventListener(
      'lostpointercapture',
      () => handle.removeEventListener('pointermove', move),
      {
        once: true
      }
    )
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      className={`absolute inset-y-0 z-10 w-2 cursor-col-resize hover:bg-accent/30 focus-visible:bg-accent/30 ${
        side === 'start' ? '-end-1' : '-start-1'
      }`}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onWidth(initial)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -16, ArrowRight: 16 }[e.key]
        if (!step) return
        e.preventDefault()
        // As if the handle were dragged that far.
        onWidth(clamp(width + sign(side) * step))
      }}
    />
  )
}

export default Resizer
