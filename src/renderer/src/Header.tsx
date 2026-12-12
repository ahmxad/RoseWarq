import { mod, useStrings } from './strings'
import Icon, { type IconName } from './ui/Icon'

interface Props {
  title: string
  chapterTitle: string
  binderOpen: boolean
  inspectorOpen: boolean
  onLibrary: () => void
  onBinder: () => void
  onInspector: () => void
  onExport: () => void
  onFocus: () => void
  onSettings: () => void
}

// The studio's one bar: where you are on the start side, what you can do on the end side.
function Header(props: Props): React.JSX.Element {
  const t = useStrings()
  const action = (
    icon: IconName,
    label: string,
    onClick: () => void,
    state?: { pressed?: boolean; expanded?: boolean },
    className = ''
  ): React.JSX.Element => (
    <button
      type="button"
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={state?.pressed}
      aria-expanded={state?.expanded}
      onClick={onClick}
    >
      <Icon name={icon} className={icon === 'binder' ? 'rtl:-scale-x-100' : ''} />
    </button>
  )
  return (
    <header className="studio-header flex h-11 shrink-0 items-center gap-1 border-b border-border bg-sidebar px-2">
      {action('library', t.library, props.onLibrary)}
      {action(
        'binder',
        `${props.binderOpen ? t.hideBinder : t.showBinder} (Shift+F8)`,
        props.onBinder,
        { pressed: props.binderOpen }
      )}
      <div className="mx-2 flex min-w-0 items-baseline gap-2 text-[13px]">
        <span dir="auto" className="truncate font-semibold">
          {props.title}
        </span>
        <span aria-hidden="true" className="text-ink-faint">
          /
        </span>
        <span dir="auto" className="truncate text-ink-muted">
          {props.chapterTitle}
        </span>
      </div>
      <div className="ms-auto flex shrink-0 items-center gap-0.5">
        {action(
          'inspector',
          `${props.inspectorOpen ? t.hideInspector : t.showInspector} (${mod}Alt+I)`,
          props.onInspector,
          { pressed: props.inspectorOpen },
          'rtl:[&_svg]:-scale-x-100'
        )}
        {action('export', t.export, props.onExport)}
        {action('focus', `${t.focus} (${mod}Shift+F)`, props.onFocus)}
        {action('settings', `${t.settings} (${mod},)`, props.onSettings)}
      </div>
    </header>
  )
}

export default Header
