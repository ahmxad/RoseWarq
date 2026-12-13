import { describe, expect, it } from 'vitest'
import {
  type CompileFile,
  type Layout,
  layoutFrames,
  compileDefaults,
  conformCompile,
  isCompile,
  parseCompile,
  parsePreset,
  presets,
  unsupported
} from './compile'

const copy = (): CompileFile => structuredClone(compileDefaults)
// Settings as another program might write them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = Record<string, any>

describe('compile settings', () => {
  it('gives the defaults for anything that is not a settings object', () => {
    for (const raw of [null, undefined, 3, 'x', [], {}]) {
      expect(conformCompile(raw), JSON.stringify(raw)).toEqual(compileDefaults)
    }
  })

  it('keeps every valid value', () => {
    const file = copy()
    file.format.page = {
      preset: 'custom',
      width: 160,
      height: 240,
      facing: true,
      margins: { top: 15, bottom: 20, inside: 22, outside: 14, gutter: 3 }
    }
    file.format.sections.front.style = 'lower-roman'
    file.format.sections.main = { ...file.format.sections.main, restart: true, start: 5 }
    file.format.layouts[0].frames.push({
      ...file.format.layouts[0].frames[0],
      id: 'head',
      text: '{chapter} — باب',
      anchorX: 'outside',
      anchorY: 'top',
      color: '#336699',
      background: '#ffeecc',
      locked: true
    })
    file.format.overrides = [{ chapter: 3, page: 2, layout: 'blank' }]
    file.matter.author = 'مصنف'
    expect(conformCompile(JSON.parse(JSON.stringify(file)))).toEqual(file)
    expect(isCompile(file)).toBe(true)
  })

  it('replaces each bad value with its default and clamps lengths', () => {
    const raw = copy() as unknown as Raw
    raw.format.page.width = 5000
    raw.format.page.height = 'tall'
    raw.format.page.preset = 'A9'
    raw.format.page.margins.top = -3
    raw.format.sections.main.style = 'klingon'
    raw.format.layouts[0].frames[0].color = 'red'
    raw.format.layouts[0].frames[0].background = 'blue'
    raw.format.chapters.titleAlign = 'left'
    raw.format.layouts[0].frames[0].w = 0
    raw.format.layouts[0].frames[0].x = Infinity
    const file = conformCompile(raw)
    expect(file.format.page.width).toBe(1000)
    expect(file.format.page.height).toBe(compileDefaults.format.page.height)
    expect(file.format.page.preset).toBe(compileDefaults.format.page.preset)
    expect(file.format.page.margins.top).toBe(0)
    expect(file.format.sections.main.style).toBe('arabic')
    const frame = file.format.layouts[0].frames[0]
    expect(frame.color).toBe(compileDefaults.format.layouts[0].frames[0].color)
    expect(frame.background).toBe('')
    expect(file.format.chapters.titleAlign).toBe('start')
    expect(frame.w).toBe(1)
    expect(frame.x).toBe(compileDefaults.format.layouts[0].frames[0].x)
    expect(isCompile(raw)).toBe(false)
  })

  it('drops layouts, frames and items without a unique id, and repairs layout references', () => {
    const raw = copy() as unknown as Raw
    const body = raw.format.layouts.find((l: { id: string }) => l.id === 'body')
    raw.format.layouts.push({ ...body }, { ...body, id: '' })
    body.frames.push({ ...body.frames[0] })
    raw.format.sections.back.opening = 'gone'
    raw.format.layouts.find((l: { id: string }) => l.id === 'opening').basedOn = 'gone'
    raw.matter.front.push({ ...raw.matter.front[0] })
    const file = conformCompile(raw)
    expect(file.format.layouts.map((l) => l.id)).toEqual(
      compileDefaults.format.layouts.map((l) => l.id)
    )
    expect(file.format.layouts.find((l) => l.id === 'body')!.frames).toHaveLength(1)
    expect(file.format.sections.back.opening).toBe('body')
    expect(file.format.layouts.find((l) => l.id === 'opening')!.basedOn).toBe('')
    expect(file.matter.front).toHaveLength(compileDefaults.matter.front.length)
  })

  it('puts the default layouts back when none are left', () => {
    const raw = copy() as unknown as Raw
    raw.format.layouts = [{ id: '' }]
    expect(conformCompile(raw).format.layouts).toEqual(compileDefaults.format.layouts)
  })

  it('reads compile.json, and refuses a file it could not write back', () => {
    expect(parseCompile('﻿' + JSON.stringify(compileDefaults))).toEqual(compileDefaults)
    expect(() => parseCompile('{"formatVersion":1,')).toThrow('not valid JSON')
    expect(() => parseCompile('{"formatVersion":2}')).toThrow('formatVersion')
    expect(() => parseCompile('null')).toThrow('formatVersion')
  })

  it('reads a preset file, and refuses one without a name or of another version', () => {
    const format = presets[1].format
    expect(parsePreset(JSON.stringify({ formatVersion: 1, name: ' Mine ', format }))).toEqual({
      name: 'Mine',
      format
    })
    expect(() => parsePreset('{')).toThrow('not valid JSON')
    expect(() => parsePreset(JSON.stringify({ formatVersion: 2, name: 'x', format }))).toThrow(
      'formatVersion'
    )
    for (const name of [' ', 3]) {
      expect(() => parsePreset(JSON.stringify({ formatVersion: 1, name, format }))).toThrow('name')
    }
  })

  it('gives a layout’s frames over those it is based on, less the hidden ones, even in a loop', () => {
    const frame = compileDefaults.format.layouts[0].frames[0]
    const layouts: Layout[] = [
      { id: 'a', name: 'A', basedOn: 'b', hidden: ['x'], frames: [{ ...frame, id: 'a1' }] },
      {
        id: 'b',
        name: 'B',
        basedOn: 'a',
        hidden: [],
        frames: [
          { ...frame, id: 'x' },
          { ...frame, id: 'b1' }
        ]
      }
    ]
    expect(layoutFrames(layouts, 'a').map((each) => each.id)).toEqual(['b1', 'a1'])
    expect(layoutFrames(layouts, 'gone')).toEqual([])
  })

  it('keeps preset frames clear of the page’s edge and inside their margin', () => {
    for (const preset of presets) {
      for (const frame of preset.format.layouts.flatMap((layout) => layout.frames)) {
        if (frame.anchorX !== 'center')
          expect(frame.x, `${preset.id} ${frame.id}`).toBeGreaterThan(5)
        // Heads and numbers stay in their margin, clear of the text.
        const margin = preset.format.page.margins[frame.anchorY]
        expect(frame.y + frame.h, `${preset.id} ${frame.id}`).toBeLessThanOrEqual(margin)
      }
    }
  })

  it('has built-in presets that are valid formats', () => {
    expect(new Set(presets.map((p) => p.id)).size).toBe(presets.length)
    for (const preset of presets) {
      expect(isCompile({ ...compileDefaults, format: preset.format }), preset.id).toBe(true)
    }
  })

  it('names the features a format cannot keep, only when the settings use them', () => {
    const plain = copy()
    plain.format.layouts = plain.format.layouts.map((l) => ({ ...l, frames: [] }))
    expect(unsupported(plain, 'ltr', 'pdf')).toEqual([])
    expect(unsupported(plain, 'ltr', 'docx')).toEqual([])
    expect(unsupported(plain, 'ltr', 'epub')).toEqual(['pageSetup'])

    const rich = copy()
    rich.format.page.facing = true
    rich.format.overrides = [{ chapter: 1, page: 1, layout: 'blank' }]
    const frame = rich.format.layouts[0].frames[0]
    rich.format.layouts[0].frames.push({
      ...frame,
      id: 'box',
      text: '{page} of {pages}',
      background: '#eeeeee'
    })
    rich.format.layouts.find((l) => l.id === 'blank')!.frames.push({ ...frame, id: 'b' })
    rich.format.sections.main.style = 'urdu'
    expect(unsupported(rich, 'ltr', 'pdf')).toEqual([])
    expect(unsupported(rich, 'rtl', 'docx')).toEqual([
      'overrides',
      'totalPages',
      'frameBoxes',
      'blankLayout',
      'rtlBinding',
      'urduNumbers'
    ])
    expect(unsupported(rich, 'ltr', 'docx')).not.toContain('rtlBinding')
    expect(unsupported(rich, 'rtl', 'epub')).toEqual(['pageSetup', 'frames', 'overrides'])
  })
})
