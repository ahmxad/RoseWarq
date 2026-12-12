import { describe, expect, it } from 'vitest'
import { frontMatter } from '../../../shared/frontMatter'
import { replaceInChapter } from './replaceBook'

const book = { lang: 'ur', dir: 'rtl' as const }
const plain = { caseSensitive: false, wholeWord: false }
const file = (body: string): string => `${frontMatter('باب', 'ur', 'rtl')}${body}\n`

describe('replaceInChapter', () => {
  it('replaces through the Markdown reader, keeping markers, headings, lists, quotes and marks', () => {
    const body = [
      '## پرانا عنوان',
      '',
      '**پرانا** لفظ اور *پرانا*',
      '',
      '<!-- rw lang=en dir=ltr -->',
      'An old پرانا word',
      '',
      '- پرانا\n- نیا',
      '',
      '> پرانا‌خانہ'
    ].join('\n')
    const result = replaceInChapter(file(body), book, 'پرانا', plain, 'نیا')
    expect(result).toMatchObject({ kind: 'change', count: 6 })
    if (result.kind !== 'change') return
    expect(result.text).toBe(
      file(
        [
          '## نیا عنوان',
          '',
          '**نیا** لفظ اور *نیا*',
          '',
          '<!-- rw lang=en dir=ltr -->',
          'An old نیا word',
          '',
          '- نیا\n- نیا',
          '',
          '> نیا‌خانہ'
        ].join('\n')
      )
    )
    expect(result.samples).toHaveLength(3)
    expect(result.samples[1]).toEqual({ before: '', match: 'پرانا', after: ' لفظ اور پرانا' })
    expect(result.words).toEqual([13, 13])
  })

  it('counts the words a replacement adds or removes', () => {
    const result = replaceInChapter(file('one two one'), book, 'one', plain, 'three four')
    expect(result).toMatchObject({ kind: 'change', words: [3, 5] })
  })

  it('leaves chapters without a match, and never rewrites one the editor cannot keep', () => {
    expect(replaceInChapter(file('کچھ نہیں'), book, 'zz', plain, 'y')).toEqual({ kind: 'none' })
    const table = file('| a | b |\n|---|---|\n| x | y |\n\nx again')
    expect(replaceInChapter(table, book, 'x', plain, 'z')).toMatchObject({ kind: 'skipped' })
    const deep = file('>'.repeat(101) + ' x')
    expect(replaceInChapter(deep, book, 'x', plain, 'z')).toEqual({ kind: 'skipped', count: 0 })
  })
})
