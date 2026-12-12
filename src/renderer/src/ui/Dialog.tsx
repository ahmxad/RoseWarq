import { useEffect, useRef } from 'react'
import { useStrings } from '../strings'
import Icon from './Icon'

interface Props {
  open: boolean
  title: string
  // For content that needs room, such as a comparison of two texts.
  wide?: boolean
  onClose: () => void
  children: React.ReactNode
}

// A modal <dialog>: the browser gives it Escape, a focus trap and the backdrop.
function Dialog({ open, title, wide, onClose, children }: Props): React.JSX.Element {
  const t = useStrings()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current!
    if (open && !dialog.open) {
      dialog.showModal()
      // The dialog, not its close button: Tab still reaches every control in order. A dialog that
      // opens to type in it marks its field with data-autofocus.
      ;(dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className={`dialog outline-none ${wide ? 'dialog-wide' : ''}`}
      aria-label={title}
      tabIndex={-1}
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <button type="button" className="icon-btn -me-2" aria-label={t.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {open && <div className="px-5 py-4">{children}</div>}
    </dialog>
  )
}

export default Dialog
