import { describe, expect, it, vi } from 'vitest'
import { type Actions, menuState, runCommand } from './useCommands'

const rest = { uiLang: 'en' as const, canUndo: true, canRedo: false, choices: {} }

describe('menuState', () => {
  it('lists the commands that can run and those that are checked', () => {
    const actions: Actions = {
      'file.save': { run: vi.fn() },
      'file.close': { run: vi.fn(), enabled: false },
      'view.binder': { run: vi.fn(), checked: true },
      'view.focus': { run: vi.fn(), enabled: false, checked: false }
    }
    expect(menuState(actions, rest)).toEqual({
      ...rest,
      enabled: ['file.save', 'view.binder'],
      checked: ['view.binder']
    })
  })
})

describe('runCommand', () => {
  it('runs an enabled command, and never a disabled or missing one', () => {
    const save = vi.fn()
    const close = vi.fn()
    const actions: Actions = {
      'file.save': { run: save },
      'file.close': { run: close, enabled: false }
    }
    runCommand(actions, 'file.save')
    runCommand(actions, 'file.close')
    runCommand(actions, 'file.open')
    expect(save).toHaveBeenCalledOnce()
    expect(close).not.toHaveBeenCalled()
  })

  it('leaves a command with a value to check that value itself', () => {
    const move = vi.fn()
    // Move Down is off for the open (last) chapter, but a context menu may name another one.
    runCommand({ 'book.moveDown': { run: move, enabled: false } }, 'book.moveDown', 2)
    expect(move).toHaveBeenCalledWith(2)
  })
})
