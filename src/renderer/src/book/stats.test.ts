import { describe, expect, it } from 'vitest'
import { frontMatter } from '../../../shared/frontMatter'
import { addStats, chapterStats, textStats } from './stats'

const book = { lang: 'ur', dir: 'rtl' as const }
const file = (body: string): string => `${frontMatter('عنوان کے الفاظ', 'ur', 'rtl')}${body}\n`

describe('textStats', () => {
  it('counts a letter with its marks as one character, in Urdu and English', () => {
    expect(textStats('کِتاب')).toEqual({ words: 1, chars: 4, charsNoSpaces: 4 })
    expect(textStats('a b')).toEqual({ words: 2, chars: 3, charsNoSpaces: 2 })
    // ZWNJ joins the letter before it, as a mark does.
    expect(textStats('خوب‌صورت ہے')).toEqual({ words: 2, chars: 10, charsNoSpaces: 9 })
    expect(textStats('')).toEqual({ words: 0, chars: 0, charsNoSpaces: 0 })
  })
})

describe('chapterStats', () => {
  it('counts text, paragraphs and headings, not the title, markers or Markdown signs', () => {
    const body = [
      '# ایک عنوان',
      '',
      '<!-- rw lang=en dir=ltr -->',
      'Two **words**',
      '',
      '&nbsp;',
      '',
      '- one',
      '- دو',
      '',
      '> quote'
    ].join('\n')
    expect(chapterStats(file(body), book)).toEqual({
      words: 7,
      chars: 28,
      charsNoSpaces: 26,
      paragraphs: 4,
      headings: 1,
      scenes: []
    })
  })

  it('counts each scene, and never a scene title', () => {
    const marker = (id: string): string => `<!-- rw scene id=${id} title="Many title words" -->`
    const body = [
      marker('a'),
      '',
      'ایک دو',
      '',
      '- three',
      '',
      marker('b'),
      '',
      marker('c'),
      '',
      'four'
    ].join('\n')
    const stats = chapterStats(file(body), book)
    expect(stats.words).toBe(4)
    expect(stats.scenes).toEqual([3, 0, 1])
  })

  it('adds up', () => {
    const one = chapterStats(file('a b'), book)
    expect(addStats(one, one)).toEqual({
      words: 4,
      chars: 6,
      charsNoSpaces: 4,
      paragraphs: 2,
      headings: 0,
      scenes: []
    })
  })
})
