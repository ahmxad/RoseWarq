import { describe, expect, it } from 'vitest'
import {
  isSceneId,
  joinScenes,
  newSceneId,
  placeKey,
  placeOf,
  scenePosition,
  scenesIn,
  splitScenes
} from './scenes'

describe('scene markers', () => {
  it('reads a body without markers as a plain chapter, unchanged', () => {
    const body = '# گاؤں\n\nیہ ایک گاؤں تھا۔\n\n<!-- rw lang=en dir=ltr -->\nThe village.'
    expect(splitScenes(body)).toEqual({ head: body, scenes: [] })
    expect(joinScenes(splitScenes(body))).toBe(body)
  })

  it('splits a body at its marker lines and joins it back byte for byte', () => {
    const body = [
      '<!-- rw scene id=k3f9a2b1 title="" -->',
      '',
      'First scene.',
      '',
      '<!-- rw scene id=0abcd123 title="Arrival" -->',
      '',
      'Second scene.',
      '',
      '- a list'
    ].join('\n')
    const split = splitScenes(body)
    expect(split).toEqual({
      head: '',
      scenes: [
        { id: 'k3f9a2b1', title: '', body: 'First scene.' },
        { id: '0abcd123', title: 'Arrival', body: 'Second scene.\n\n- a list' }
      ]
    })
    expect(joinScenes(split)).toBe(body)
  })

  it('keeps text before the first marker and scenes with no text', () => {
    const split = { head: 'Before.', scenes: [{ id: 'aaaaaaaa', title: 'x', body: '' }] }
    const body = joinScenes(split)
    expect(body).toBe('Before.\n\n<!-- rw scene id=aaaaaaaa title="x" -->')
    expect(splitScenes(body)).toEqual(split)
  })

  it('writes any title so that it cannot end the comment, and reads it back', () => {
    for (const title of ['a --> b', '<!-- x -->', 'پہلا "منظر"\nدو', 'back\\slash', '-']) {
      const body = joinScenes({ head: '', scenes: [{ id: 'aaaaaaaa', title, body: 'Text.' }] })
      expect(body.split('\n')[0]).toMatch(/^<!-- rw scene id=aaaaaaaa title="[^\n]*" -->$/)
      expect(body.split('\n')[0].slice(4, -4)).not.toContain('--')
      expect(splitScenes(body).scenes[0].title).toBe(title)
    }
  })

  it('takes only whole, well-formed lines as markers', () => {
    for (const line of [
      '- <!-- rw scene id=aaaaaaaa title="" -->',
      '  <!-- rw scene id=aaaaaaaa title="" -->',
      '<!-- rw scene id=AAAA title="" -->',
      '<!-- rw scene id=aaaaaaaa title="\\x" -->',
      '<!-- rw scene id=aaaaaaaa title="" --> text',
      '&lt;!-- rw scene id=aaaaaaaa title="" -->'
    ]) {
      expect(splitScenes(`Text.\n\n${line}`).scenes, line).toEqual([])
    }
  })

  it('makes ids that are valid and different', () => {
    const ids = new Set(Array.from({ length: 50 }, newSceneId))
    expect(ids.size).toBe(50)
    expect([...ids].every(isSceneId)).toBe(true)
    expect(isSceneId('a-b')).toBe(false)
    expect(isSceneId(7)).toBe(false)
  })

  it("lists a chapter file's scenes, and reads a place", () => {
    const file = '---\ntitle: x\n---\n\n<!-- rw scene id=abc title="T" -->\n\nText\n'
    expect(scenesIn(file)).toEqual([{ id: 'abc', title: 'T' }])
    expect(placeOf('3:abc')).toEqual({ id: 3, scene: 'abc' })
    expect(placeOf('3')).toEqual({ id: 3 })
  })

  it('writes a place as menus and commands name it, and reads it back', () => {
    expect(placeKey({ id: 3, scene: 'abc' })).toBe('3:abc')
    expect(placeKey({ id: 3 })).toBe('3')
    for (const place of [{ id: 12, scene: 'k3f9a2b1' }, { id: 1 }]) {
      expect(placeOf(placeKey(place))).toEqual(place)
    }
  })

  it('says where a scene is in its chapter, and nothing for a scene it does not have', () => {
    const scenes = ['a', 'b', 'c'].map((id) => ({ id, title: '' }))
    expect(['a', 'b', 'c'].map((id) => scenePosition(scenes, id))).toEqual([
      'first',
      'middle',
      'last'
    ])
    expect(scenePosition(scenes.slice(0, 1), 'a')).toBe('only')
    expect(scenePosition(scenes, 'gone')).toBeUndefined()
    expect(scenePosition(scenes.slice(0, 1), 'gone')).toBeUndefined()
    expect(scenePosition([], 'a')).toBeUndefined()
  })
})
