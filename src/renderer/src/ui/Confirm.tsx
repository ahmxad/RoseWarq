import { useStrings } from '../strings'
import Dialog from './Dialog'

interface Props {
  open: boolean
  title: string
  // What is deleted, shown apart from the sentences around it, and where or what it is.
  name: string
  detail?: string
  confirm: string
  onConfirm: () => void
  // Also on Escape and a click outside.
  onCancel: () => void
  children: React.ReactNode
}

// Asks before something is deleted, as the welcome screen's Delete Book does. Cancel has the focus,
// so Enter keeps the item.
function Confirm(props: Props): React.JSX.Element {
  const t = useStrings()
  return (
    <Dialog open={props.open} title={props.title} onClose={props.onCancel}>
      <div className="grid gap-3 text-[14px] leading-relaxed">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-[6px] bg-canvas px-3 py-2 break-words">
          <bdi className="font-semibold">{props.name}</bdi>
          {props.detail && <bdi className="text-[13px] text-ink-muted">{props.detail}</bdi>}
        </p>
        {props.children}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" className="btn h-9 px-4" data-autofocus onClick={props.onCancel}>
            {t.cancel}
          </button>
          <button type="button" className="btn btn-danger h-9 px-4" onClick={props.onConfirm}>
            {props.confirm}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

export default Confirm
