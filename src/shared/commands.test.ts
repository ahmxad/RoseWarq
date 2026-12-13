import { describe, expect, it } from 'vitest'
import {
  accelerator,
  commandForKey,
  commands,
  defs,
  groups,
  isCommandId,
  keyCode,
  keyLabel,
  label,
  matches,
  type CommandId
} from './commands'

const ids = Object.keys(commands) as CommandId[]
const press = (
  code: string,
  mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}
): Parameters<typeof matches>[1] => ({
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods
})

describe('command registry', () => {
  it('names every command and group in English and Urdu', () => {
    for (const id of ids) {
      expect(label(id, 'en'), id).toMatch(/\S/)
      expect(label(id, 'ur'), id).toMatch(/[\u0600-\u06ff]/)
      expect(groups[commands[id].group], id).toBeDefined()
    }
    for (const group of Object.values(groups)) expect(group.ur).toMatch(/[\u0600-\u06ff]/)
  })

  it('gives no two commands the same shortcut', () => {
    const keys = ids.flatMap((id) => defs[id].keys ?? [])
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('knows its own ids and nothing else', () => {
    expect(isCommandId('file.save')).toBe(true)
    for (const bad of ['toString', '__proto__', 'file', '', 3, null]) {
      expect(isCommandId(bad)).toBe(false)
    }
  })
})

describe('shortcuts', () => {
  it('maps keys to physical key codes', () => {
    expect(keyCode('P')).toBe('KeyP')
    expect(keyCode('8')).toBe('Digit8')
    expect(keyCode(',')).toBe('Comma')
    expect(keyCode('Up')).toBe('ArrowUp')
    expect(keyCode('F8')).toBe('F8')
  })

  it('matches by code, so an Urdu keyboard layout still works', () => {
    // On an Urdu layout the P key types پ, but its code stays KeyP.
    expect(matches('Mod+Shift+P', press('KeyP', { ctrlKey: true, shiftKey: true }), false)).toBe(
      true
    )
    expect(matches('Mod+Shift+P', press('KeyP', { metaKey: true, shiftKey: true }), true)).toBe(
      true
    )
    expect(matches('Shift+F8', press('F8', { shiftKey: true }), false)).toBe(true)
    expect(matches('F2', press('F2'), true)).toBe(true)
  })

  it('needs exactly the named modifiers', () => {
    expect(matches('Mod+S', press('KeyS'), false)).toBe(false)
    expect(matches('Mod+S', press('KeyS', { ctrlKey: true, shiftKey: true }), false)).toBe(false)
    expect(matches('Mod+S', press('KeyS', { ctrlKey: true, altKey: true }), false)).toBe(false)
    expect(matches('Mod+S', press('KeyS', { ctrlKey: true, metaKey: true }), false)).toBe(false)
    // On macOS Ctrl is not Cmd.
    expect(matches('Mod+S', press('KeyS', { ctrlKey: true }), true)).toBe(false)
    expect(matches('Mod+S', press('KeyD', { ctrlKey: true }), false)).toBe(false)
  })

  it('writes accelerators and labels for each platform', () => {
    expect(accelerator('Mod+Shift+P')).toBe('CmdOrCtrl+Shift+P')
    expect(accelerator('Shift+F8')).toBe('Shift+F8')
    expect(keyLabel('Mod+Shift+P', false)).toBe('Ctrl+Shift+P')
    expect(keyLabel('Mod+Alt+1', true)).toBe('⌘⌥1')
    expect(keyLabel('Mod+Shift+P', true)).toBe('⌘⇧P')
    expect(keyLabel('F2', true)).toBe('F2')
  })

  it('finds the command for a key, leaving the editor’s own keys to the editor', () => {
    expect(commandForKey(press('KeyP', { ctrlKey: true, shiftKey: true }), false)).toBe(
      'tools.palette'
    )
    expect(commandForKey(press('F8', { shiftKey: true }), true)).toBe('view.binder')
    expect(commandForKey(press('Digit2', { ctrlKey: true }), false)).toBe('view.corkboard')
    expect(commandForKey(press('Digit3', { ctrlKey: true }), false)).toBe('view.compile')
    expect(commandForKey(press('Digit1', { metaKey: true }), true)).toBe('view.editor')
    // Mod+Alt+2 stays the editor's Heading 2.
    expect(commandForKey(press('Digit2', { ctrlKey: true, altKey: true }), false)).toBeUndefined()
    expect(commandForKey(press('KeyB', { metaKey: true }), true)).toBeUndefined()
    expect(commandForKey(press('KeyQ', { ctrlKey: true }), false)).toBeUndefined()
  })
})
