import { describe, expect, it } from 'vitest'
import {
  isReferenceId,
  isReferences,
  newReferenceId,
  parseReferences,
  pruneLinks,
  type ReferenceFile
} from './references'

const file: ReferenceFile = {
  formatVersion: 1,
  references: [
    {
      id: 'amina',
      kind: 'character',
      name: 'آمنہ',
      aliases: ['Amina', 'اماں'],
      links: [{ chapter: 1 }, { chapter: 2, scene: 'k3f9a2b1' }]
    },
    { id: 'river', kind: 'location', name: 'The river', aliases: [], links: [] }
  ]
}

describe('references', () => {
  it('makes reference ids that are different and safe as file names, and refuses others', () => {
    const ids = new Set(Array.from({ length: 50 }, newReferenceId))
    expect(ids.size).toBe(50)
    expect([...ids].every(isReferenceId)).toBe(true)
    // Ids written by earlier versions stay valid.
    expect(isReferenceId('amina')).toBe(true)
    for (const bad of ['', '../x', 'A', 'a b', 'x'.repeat(17), 7, null]) {
      expect(isReferenceId(bad), String(bad)).toBe(false)
    }
  })

  it('reads a file it wrote', () => {
    expect(parseReferences(JSON.stringify(file))).toEqual(file)
  })

  it('refuses a damaged or newer file, so it is never written over', () => {
    expect(() => parseReferences('{"formatVersion":1,')).toThrow('not valid JSON')
    expect(() => parseReferences('{"formatVersion":2,"references":[]}')).toThrow('formatVersion')
    const bad = { ...file, references: [{ ...file.references[0], kind: 'dragon' }] }
    expect(() => parseReferences(JSON.stringify(bad))).toThrow('not a reference list')
  })

  it('accepts only well-formed references with one id each', () => {
    expect(isReferences(file)).toBe(true)
    const [amina, river] = file.references
    const variants: unknown[] = [
      { ...file, references: [amina, { ...river, id: 'amina' }] },
      { ...file, references: [{ ...amina, id: '../x' }] },
      { ...file, references: [{ ...amina, name: '' }] },
      { ...file, references: [{ ...amina, aliases: [7] }] },
      { ...file, references: [{ ...amina, links: [{ chapter: '1' }] }] },
      { ...file, references: [{ ...amina, links: [{ chapter: 1, scene: 'A B' }] }] },
      { ...file, references: [{ ...amina, links: [{ chapter: 1 }, { chapter: 1 }] }] },
      { formatVersion: 1, references: {} },
      // Not objects where objects belong: a damaged file, never a crash.
      { ...file, references: [{ ...amina, links: [null] }] },
      { ...file, references: [amina, 'river'] },
      null,
      'references'
    ]
    for (const each of variants) expect(isReferences(each)).toBe(false)
  })

  it('drops links to chapters and scenes that are gone, and keeps the rest', () => {
    const pruned = pruneLinks(file, { 1: [], 2: [{ id: 'other', title: '' }] })
    expect(pruned.references[0].links).toEqual([{ chapter: 1 }])
    expect(pruneLinks(file, { 2: [{ id: 'k3f9a2b1', title: '' }] }).references[0].links).toEqual([
      { chapter: 2, scene: 'k3f9a2b1' }
    ])
    // Nothing changed: the same object, so the caller writes nothing.
    const all = { 1: [], 2: [{ id: 'k3f9a2b1', title: '' }] }
    expect(pruneLinks(file, all)).toBe(file)
  })
})
