import { describe, expect, it } from 'vitest'
import { ftsQuery, normalize, plainText, snippet } from './searchText'

describe('normalize', () => {
  it('folds Arabic yeh, kaf and heh to Urdu', () => {
    expect(normalize('كتابي')).toBe('کتابی')
    expect(normalize('ده')).toBe('دہ')
  })

  it('keeps do-chashmi heh and the alef forms', () => {
    expect(normalize('بھائی آیا أ إ')).toBe('بھائی آیا أ إ')
  })

  it('removes harakat, superscript alef, tatweel, ZWNJ and ZWJ', () => {
    expect(normalize('مُحَمَّد')).toBe('محمد')
    expect(normalize('رحمٰن')).toBe('رحمن')
    expect(normalize('کتـــاب')).toBe('کتاب')
    expect(normalize('ہم\u200Cسفر\u200D')).toBe('ہمسفر')
  })

  it('folds Arabic-Indic and Persian digits to ASCII', () => {
    expect(normalize('٢٠٢٤ ۱۹۴۷')).toBe('2024 1947')
  })

  it('lowercases English', () => {
    expect(normalize("The River's")).toBe("the river's")
  })
})

describe('plainText', () => {
  it('drops front matter, markers and Markdown syntax', () => {
    const text = [
      '---',
      'title: "باب"',
      '---',
      '',
      '## ایک **عنوان**',
      '',
      '<!-- rw lang=en dir=ltr -->',
      'The *river*.',
      '',
      '- پہلی بات',
      '> 1. quoted',
      '- &nbsp;'
    ].join('\n')
    expect(plainText(text)).toBe('ایک عنوان The river . پہلی بات quoted')
  })
})

describe('ftsQuery', () => {
  it('makes a prefix query of each word, normalized and quoted', () => {
    expect(ftsQuery('  كتاب  The ')).toBe('"کتاب"* "the"*')
    expect(ftsQuery('say "hi"')).toBe('"say"* """hi"""*')
  })

  it('ignores words with no letters or digits', () => {
    expect(ftsQuery('۔ ، - ؟')).toBe('')
  })
})

describe('snippet', () => {
  const text = 'ا'.repeat(100) + ' ' + 'مُحَمَّد کی کتاب' + ' ' + 'ب'.repeat(100)

  it('shows the original text around the first match', () => {
    const shown = snippet(text, 'محمد', 40)
    expect(shown.startsWith('…')).toBe(true)
    expect(shown).toContain('مُحَمَّد کی')
  })

  it('starts at the beginning when only the title matched', () => {
    expect(snippet('abc def', 'zzz')).toBe('abc def')
  })
})
