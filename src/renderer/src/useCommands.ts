import { useEffect, useLayoutEffect, useRef } from 'react'
import { type CommandId, defs, isCommandId, matches } from '../../shared/commands'
import type { MenuState } from '../../shared/types'

export interface Action {
  run: (arg?: string | number) => void
  // Missing means yes.
  enabled?: boolean
  // For a checkbox or radio item in the menu.
  checked?: boolean
}

export type Actions = Partial<Record<CommandId, Action>>

export const isMac = navigator.userAgent.includes('Mac')

const can = (action: Action | undefined): action is Action =>
  action !== undefined && action.enabled !== false

// Runs `id` if it can run now. With a value, the action checks the value itself: a context menu
// may name a chapter other than the open one.
export function runCommand(actions: Actions, id: CommandId, arg?: string | number): void {
  const action = actions[id]
  if (action && (arg !== undefined || action.enabled !== false)) action.run(arg)
}

// The menu bar, menu clicks and shortcuts, all from `actions`. `rest` is the part of the menu
// state that is not on or off: the language, the choices and the editor's history.
// While `busy` (a book or chapter is being swapped) nothing runs, but the menu does not flicker.
export function useCommands(
  actions: Actions,
  busy: boolean,
  rest: Omit<MenuState, 'enabled' | 'checked'>
): void {
  const latest = useRef<Actions>({})
  useLayoutEffect(() => {
    latest.current = busy ? {} : actions
  })

  const ids = Object.keys(actions).filter(isCommandId)
  const state: MenuState = {
    ...rest,
    enabled: ids.filter((id) => can(actions[id])),
    checked: ids.filter((id) => actions[id]!.checked)
  }
  const json = JSON.stringify(state)
  useEffect(() => {
    window.api.menu.setState(JSON.parse(json)).catch(() => {})
  }, [json])

  useEffect(() => {
    const stop = window.api.menu.onCommand(({ id, arg }) => runCommand(latest.current, id, arg))
    // By physical key (`code`), so shortcuts also work with an Urdu keyboard layout. On macOS the
    // menu takes its keys first, so this sees only keys the menu did not.
    const keyed = Object.keys(defs).filter(isCommandId)
    const onKey = (event: KeyboardEvent): void => {
      const id = keyed.find((id) => {
        const { keys, editorKey } = defs[id]
        return keys && !editorKey && matches(keys, event, isMac)
      })
      if (!id) return
      event.preventDefault()
      runCommand(latest.current, id)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      stop()
      window.removeEventListener('keydown', onKey)
    }
  }, [])
}
