import { useEffect, useRef } from 'react'
import { type Group, groups } from '../../shared/commands'
import logo from './assets/logo.png'
import { mod, useStrings } from './strings'
import Icon, { type IconName } from './ui/Icon'
import { closeMenu, openMenu, useOpenMenu } from './ui/menus'
import { isMac } from './useCommands'

// The book's part of the bar: where you are and what you can do with it.
export interface Studio {
  title: string
  chapterTitle: string
  binderOpen: boolean
  corkboard: boolean
  inspectorOpen: boolean
  onLibrary: () => void
  onBinder: () => void
  // Shows the corkboard, or the manuscript again.
  onCorkboard: () => void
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

// The visible group buttons, in the order they are drawn.
const shownGroups = (bar: Element): HTMLElement[] =>
  [...bar.querySelectorAll<HTMLElement>('[data-group]')].filter((button) => button.offsetParent)

// The menu bar's groups come from main's menu, so the bar, the palette and the shortcuts run the
// same commands. The menu hangs from the bar's lower edge. macOS keeps its menus in the system's
// menu bar instead.
async function popup(button: HTMLElement, group: Group | 'all', keyboard: boolean): Promise<void> {
  const rect = button.getBoundingClientRect()
  const bottom = button.closest('header')!.getBoundingClientRect().bottom
  const nodes = await window.api.menu.popup('bar', group, rect.left, bottom).catch(() => undefined)
  if (!nodes) return
  const bar = button.closest('[role=menubar]')!
  openMenu({
    nodes,
    anchor: new DOMRect(rect.left, rect.top, rect.width, bottom - rect.top),
    label: button.textContent || button.getAttribute('aria-label') || undefined,
    group,
    keyboard,
    // ← and → go on to the next group, as on the bar; the one menu button has no neighbours.
    onSide: (key) => {
      const buttons = shownGroups(bar)
      if (buttons.length < 2) return
      const step = (key === 'ArrowRight') !== (getComputedStyle(bar).direction === 'rtl') ? 1 : -1
      const next = buttons[(buttons.indexOf(button) + step + buttons.length) % buttons.length]
      void popup(next, next.dataset.group as Group, true)
    }
  })
}

// The window's title bar, drawn by the page: the system's window buttons lie over its far corner
// (outside env(titlebar-area-*)), and its empty parts move the window.
function Titlebar({ uiLang, studio, focus, onExitFocus }: Props): React.JSX.Element {
  const t = useStrings()
  const bar = useRef<HTMLDivElement>(null)
  const shown = useOpenMenu()?.group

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
      if (button?.offsetParent) void popup(button, group, true)
      else {
        const all = bar.current?.querySelector<HTMLElement>('[data-group="all"]')
        if (all) void popup(all, 'all', true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus])

  // ← and → move along the menu bar, in the order it is drawn; ↓ opens the group.
  const onMenuKey = (event: React.KeyboardEvent): void => {
    const target = event.target as HTMLElement
    if (event.key === 'ArrowDown' && target.dataset.group) {
      void popup(target, target.dataset.group as Group, true)
      event.preventDefault()
      return
    }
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

  // A group's button: a click opens its menu or closes it again; while another group's menu is
  // open, pointing at it is enough. The text keeps the focus until the keyboard moves it.
  const groupButton = (name: Group | 'all'): React.ButtonHTMLAttributes<HTMLButtonElement> => ({
    'aria-expanded': shown === name,
    onMouseDown: (event) => event.preventDefault(),
    onClick: (event) => {
      if (shown === name) closeMenu()
      else void popup(event.currentTarget, name, event.detail === 0)
    },
    onPointerEnter: (event) => {
      if (shown && shown !== name) void popup(event.currentTarget, name, false)
    }
  })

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
              {action(
                'cards',
                `${studio.corkboard ? t.hideCorkboard : t.showCorkboard} (${mod}${studio.corkboard ? 1 : 2})`,
                studio.onCorkboard,
                studio.corkboard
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
                {...groupButton('all')}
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
                    {...groupButton(name)}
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
