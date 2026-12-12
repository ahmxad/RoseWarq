import { useEffect, useRef } from 'react'
import { type Group, groups } from '../../shared/commands'
import logo from './assets/logo.png'
import { mod, useStrings } from './strings'
import Icon, { type IconName } from './ui/Icon'
import { isMac } from './useCommands'

// The book's part of the bar: where you are and what you can do with it.
export interface Studio {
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

interface Props {
  uiLang: 'en' | 'ur'
  // Missing on the welcome screen.
  studio?: Studio
  focus: boolean
  onExitFocus: () => void
}

const names = Object.keys(groups) as Group[]

// The menu bar's groups pop up from main's menu, so the bar, the palette and the shortcuts run
// the same commands. macOS keeps its menus in the system's menu bar instead.
const popup = (button: HTMLElement, group: Group | 'all'): void => {
  const { left, bottom } = button.getBoundingClientRect()
  void window.api.menu.popup('bar', group, left, bottom).catch(() => {})
}

// The window's title bar, drawn by the page: the system's window buttons lie over its far corner
// (outside env(titlebar-area-*)), and its empty parts move the window.
function Titlebar({ uiLang, studio, focus, onExitFocus }: Props): React.JSX.Element {
  const t = useStrings()
  const bar = useRef<HTMLDivElement>(null)

  // Alt and a group's underlined letter opens it, by physical key so an Urdu layout works too.
  useEffect(() => {
    if (isMac || focus) return
    const onKey = (event: KeyboardEvent): void => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const group = names.find(
        (name) => `Key${groups[name].en.split('&')[1][0].toUpperCase()}` === event.code
      )
      if (!group) return
      event.preventDefault()
      const button = bar.current?.querySelector<HTMLElement>(`[data-group="${group}"]`)
      // Too narrow for the groups: the one menu button holds them all.
      if (button?.offsetParent) popup(button, group)
      else {
        const all = bar.current?.querySelector<HTMLElement>('[data-group="all"]')
        if (all) popup(all, 'all')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus])

  // ← and → move along the menu bar, in the order it is drawn.
  const onMenuKey = (event: React.KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('button')].filter(
      (button) => button.offsetParent
    )
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1
    const index = buttons.indexOf(document.activeElement as HTMLElement)
    buttons[(index + step + buttons.length) % buttons.length]?.focus()
    event.preventDefault()
  }

  const action = (
    icon: IconName,
    label: string,
    onClick: () => void,
    pressed?: boolean,
    className = ''
  ): React.JSX.Element => (
    <button
      type="button"
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Icon name={icon} className={icon === 'binder' ? 'rtl:-scale-x-100' : ''} />
    </button>
  )

  return (
    <header className={`titlebar ${focus ? 'titlebar-focus' : ''}`}>
      <div ref={bar} className="titlebar-area">
        <div className="titlebar-start">
          {/* Each panel's toggle sits above its panel: chapters at the start, inspector at the end. */}
          {studio && !focus && (
            <>
              {action(
                'binder',
                `${studio.binderOpen ? t.hideBinder : t.showBinder} (Shift+F8)`,
                studio.onBinder,
                studio.binderOpen
              )}
              <span aria-hidden="true" className="titlebar-divider" />
            </>
          )}
          {!isMac && !focus && (
            <img src={logo} alt="" width={16} height={16} className="titlebar-logo" />
          )}
          {!isMac && !focus && (
            <div role="menubar" aria-label={t.menuBar} className="flex" onKeyDown={onMenuKey}>
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                data-group="all"
                // One stop for Tab: this button when narrow, else File; arrows do the rest.
                tabIndex={0}
                className="titlebar-menu titlebar-all"
                aria-label={t.appMenu}
                title={t.appMenu}
                onClick={(event) => popup(event.currentTarget, 'all')}
              >
                <Icon name="menu" />
              </button>
              {names.map((name) => {
                const [before, after = ''] = groups[name][uiLang].split('&')
                return (
                  <button
                    key={name}
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    data-group={name}
                    tabIndex={name === 'file' ? 0 : -1}
                    className="titlebar-menu titlebar-group"
                    onClick={(event) => popup(event.currentTarget, name)}
                  >
                    {before}
                    {after && <span className="titlebar-mnemonic">{after[0]}</span>}
                    {after.slice(1)}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <div className="titlebar-title">
          {studio && !focus && (
            <>
              <span dir="auto" className="font-semibold text-ink">
                {studio.title}
              </span>
              <span aria-hidden="true" className="text-ink-faint">
                {' — '}
              </span>
              <span dir="auto">{studio.chapterTitle}</span>
            </>
          )}
        </div>
        <div className="titlebar-end">
          {studio && !focus && (
            <>
              {action('library', t.library, studio.onLibrary)}
              {action('export', t.export, studio.onExport)}
              {action('focus', `${t.focus} (${mod}Shift+F)`, studio.onFocus)}
              {action('settings', `${t.settings} (${mod},)`, studio.onSettings)}
              <span aria-hidden="true" className="titlebar-divider" />
              {action(
                'inspector',
                `${studio.inspectorOpen ? t.hideInspector : t.showInspector} (${mod}Alt+I)`,
                studio.onInspector,
                studio.inspectorOpen,
                'rtl:[&_svg]:-scale-x-100'
              )}
            </>
          )}
          {focus && (
            <button type="button" className="focus-exit btn h-7" onClick={onExitFocus}>
              <Icon name="close" className="size-3.5" />
              {t.exitFocus} (Esc)
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

export default Titlebar
