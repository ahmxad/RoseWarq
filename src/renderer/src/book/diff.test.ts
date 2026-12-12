import { describe, expect, it } from 'vitest'
import { diffLines, type DiffLine } from './diff'

// Each side rebuilt from the diff must be exactly the text it came from.
const sides = (diff: DiffLine[]): [string, string] => [
  diff
    .filter((l) => l.kind !== 'add')
    .map((l) => l.text)
    .join('\n'),
  diff
    .filter((l) => l.kind !== 'remove')
    .map((l) => l.text)
    .join('\n')
]

const changes = (diff: DiffLine[]): string[] =>
  diff.filter((l) => l.kind !== 'same').map((l) => `${l.kind === 'add' ? '+' : '-'}${l.text}`)

describe('diffLines', () => {
  it('finds nothing between equal texts, also empty ones', () => {
    expect(diffLines('a\nb', 'a\nb')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'same', text: 'b' }
    ])
    expect(diffLines('', '')).toEqual([{ kind: 'same', text: '' }])
  })

  it('shows inserted, removed and changed lines in order', () => {
    const diff = diffLines('a\nb\nc\nd', 'a\nB\nc\nd\ne')!
    expect(changes(diff)).toEqual(['-b', '+B', '+e'])
    expect(diff.map((l) => l.text)).toEqual(['a', 'b', 'B', 'c', 'd', 'e'])
    expect(changes(diffLines('', 'x')!)).toEqual(['-', '+x'])
    expect(changes(diffLines('x\ny', 'y')!)).toEqual(['-x'])
  })

  it('finds a shortest diff in the middle of changes on both sides', () => {
    const diff = diffLines('a\nb\nc\na\nb\nb\na', 'c\nb\na\nb\na\nc')!
    expect(changes(diff)).toHaveLength(5)
    expect(sides(diff)).toEqual(['a\nb\nc\na\nb\nb\na', 'c\nb\na\nb\na\nc'])
  })

  it('compares Urdu exactly: ZWNJ, harakat and letter forms count as changes', () => {
    const before = 'یہ ایک گاؤں تھا۔\nکتاب\nسبق'
    const after = 'یہ ایک گاؤں تھا۔\nکتاب\u200c\nسَبق'
    expect(changes(diffLines(before, after)!)).toEqual(['-کتاب', '-سبق', '+کتاب\u200c', '+سَبق'])
    // Arabic kaf and yeh against Urdu keheh and farsi yeh.
    expect(changes(diffLines('كتابي', 'کتابی')!)).toEqual(['-كتابي', '+کتابی'])
    expect(diffLines('<!-- rw lang=en dir=ltr -->\nThe end', 'The end')).toEqual([
      { kind: 'remove', text: '<!-- rw lang=en dir=ltr -->' },
      { kind: 'same', text: 'The end' }
    ])
  })

  it('rebuilds both sides of random edits', () => {
    let seed = 7
    const random = (n: number): number => (seed = (seed * 16807) % 2147483647) % n
    for (let round = 0; round < 200; round++) {
      const a = Array.from({ length: random(30) }, () => 'abcde'[random(5)])
      const b = a.filter(() => random(4) > 0).flatMap((l) => (random(5) ? [l] : [l, 'x']))
      const diff = diffLines(a.join('\n'), b.join('\n'))!
      expect(sides(diff)).toEqual([a.join('\n'), b.join('\n')])
    }
  })

  it('gives up on texts too long or too different, at the limits and not before', () => {
    const lines = (n: number, tag: string): string =>
      Array.from({ length: n }, (_, i) => `${tag}${i}`).join('\n')
    expect(diffLines(lines(10, 'a'), lines(10, 'a'), { lines: 20, edits: 5 })).not.toBe(null)
    expect(diffLines(lines(10, 'a'), lines(11, 'a'), { lines: 20, edits: 5 })).toBe(null)
    // Three removed and two added lines are five edits.
    expect(diffLines(lines(3, 'a'), lines(2, 'b'), { lines: 20, edits: 5 })).not.toBe(null)
    expect(diffLines(lines(3, 'a'), lines(3, 'b'), { lines: 20, edits: 5 })).toBe(null)
  })

  it('compares a 50,000-word chapter with one changed paragraph quickly', () => {
    const paragraphs = Array.from({ length: 2000 }, (_, i) => `پیراگراف ${i} `.repeat(25))
    const changed = [...paragraphs]
    changed[1000] = 'نیا'
    const started = performance.now()
    const diff = diffLines(paragraphs.join('\n'), changed.join('\n'))!
    expect(performance.now() - started).toBeLessThan(500)
    expect(changes(diff)).toEqual([`-${paragraphs[1000]}`, '+نیا'])
    // Entirely different: refused rather than slow.
    expect(diffLines(paragraphs.join('\n'), paragraphs.map((p) => p + '.').join('\n'))).toBe(null)
  })
})
