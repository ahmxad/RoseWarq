import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { place } from './menus'

export interface Option<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
  // The accessible name; also the tooltip.
  label: string
  disabled?: boolean
  className?: string
}

// A drop-down list drawn like the app's menus (WAI-ARIA select-only combobox): the focus stays on
// the button, the lit option is its active descendant. The list is `fixed`, so a toolbar that
// scrolls sideways does not clip it.
function Select<T extends string>(props: Props<T>): React.JSX.Element {
  const { value, options, onChange } = props
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // The lit option while the list is open; -1 when closed.
  const [active, setActive] = useState(-1)
  const open = active !== -1
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  )
  const typed = useRef({ text: '', at: 0 })

  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) return
    const box = button.current.getBoundingClientRect()
    list.current.style.minWidth = `${box.width}px`
    place(list.current, new DOMRect(box.left, box.top, box.width, box.height + 4), false)
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = (event: Event): void => {
      const target = event.target as Node
      if (list.current?.contains(target) || button.current?.contains(target)) return
      setActive(-1)
    }
    const closeNow = (): void => setActive(-1)
    window.addEventListener('pointerdown', close, true)
    // The list is placed once: a wheel scrolling something else would leave it behind its button.
    // Not `scroll`, which also fires when the button is scrolled into view just before it opens.
    window.addEventListener('wheel', close, { capture: true, passive: true })
    window.addEventListener('resize', closeNow)
    window.addEventListener('blur', closeNow)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('wheel', close, { capture: true })
      window.removeEventListener('resize', closeNow)
      window.removeEventListener('blur', closeNow)
    }
  }, [open])

  const choose = (index: number): void => {
    setActive(-1)
    if (options[index].value !== value) onChange(options[index].value)
  }

  // Letters go to the next option that starts with what was typed in the last half second.
  const find = (key: string, from: number): number => {
    const now = Date.now()
    const text = (now - typed.current.at < 500 ? typed.current.text : '') + key.toLocaleLowerCase()
    typed.current = { text, at: now }
    // One letter, also pressed again, goes on to the next option with it; a word may stay put.
    const same = [...text].every((letter) => letter === text[0])
    const prefix = same ? text[0] : text
    const start = same ? from + 1 : from
    const order = options.map((_, i) => (start + i) % options.length)
    return order.find((i) => options[i].label.toLocaleLowerCase().startsWith(prefix)) ?? from
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const key = event.key
    const last = options.length - 1
    if (!open) {
      // Each opening starts a new type-ahead.
      typed.current = { text: '', at: 0 }
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) setActive(selected)
      else if (key === 'Home' || key === 'End') setActive(key === 'Home' ? 0 : last)
      else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        setActive(find(key, selected))
      } else return
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      setActive(Math.min(last, Math.max(0, active + (key === 'ArrowDown' ? 1 : -1))))
    } else if (key === 'Home' || key === 'End') {
      setActive(key === 'Home' ? 0 : last)
    } else if (key === ' ' && typed.current.text && Date.now() - typed.current.at < 500) {
      // Inside a name being typed, a space is a letter.
      setActive(find(key, active))
    } else if (key === 'Enter' || key === ' ') {
      choose(active)
    } else if (key === 'Escape') {
      setActive(-1)
    } else if (key === 'Tab') {
      setActive(-1)
      return
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      setActive(find(key, active))
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={props.label}
        title={props.label}
        disabled={props.disabled}
        className={`field select ${props.className ?? ''}`}
        onClick={() => setActive(open ? -1 : selected)}
        onKeyDown={onKeyDown}
      >
        <span className="truncate">{options[selected]?.label}</span>
        <Icon name="chevron" className="select-chevron" />
      </button>
      {open && (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={props.label}
          className="menu"
          // The button keeps the focus, also when an option is clicked.
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, index) => (
            <div
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === selected}
              data-active={index === active || undefined}
              className="menu-item"
              onPointerMove={() => index !== active && setActive(index)}
              onClick={() => choose(index)}
            >
              <span className="menu-check" aria-hidden="true">
                {index === selected && <Icon name="check" className="size-3.5" />}
              </span>
              <span className="menu-label">{option.label}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export default Select
