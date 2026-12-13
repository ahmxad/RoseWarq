import { describe, expect, it } from 'vitest'
import { ftsQuery, indexText, normalize, sceneOf, snippet } from './searchText'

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

  it('gives the same text for the Arabic and Urdu spellings of a word', () => {
    const variants = ['كتابي', 'کتابی', 'کِتابی', 'کتـابی', 'ك\u200Cتابي']
    for (const variant of variants) expect(normalize(variant), variant).toBe('کتابی')
  })

  it('keeps the Urdu letters that only look alike and is stable', () => {
    const urdu = 'ے ں ٹ ڈ ڑ ء ئ ؤ ۃ ھ'
    expect(normalize(urdu)).toBe(urdu)
    const mixed = 'یہ Book كتاب ٢٠٢٤'
    expect(normalize(normalize(mixed))).toBe(normalize(mixed))
    expect(normalize('')).toBe('')
  })
})

describe('indexText', () => {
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
    expect(indexText(text)).toEqual({ text: 'ایک عنوان The river . پہلی بات quoted', scenes: [] })
  })

  it('keeps where each scene starts in the plain text, and finds the scene of a match', () => {
    const text = [
      '---',
      'title: "باب"',
      '---',
      '',
      '<!-- rw scene id=aaaaaaaa title="Hidden title" -->',
      '',
      'پہلا **منظر**',
      '',
      '<!-- rw scene id=bbbbbbbb title="" -->',
      '',
      'The river.'
    ].join('\n')
    const indexed = indexText(text)
    expect(indexed.text).toBe('پہلا منظر The river.')
    expect(indexed.scenes).toEqual([
      ['aaaaaaaa', 0],
      ['bbbbbbbb', 10]
    ])
    expect(sceneOf(indexed, 'riv')).toBe('bbbbbbbb')
    expect(sceneOf(indexed, 'منظر')).toBe('aaaaaaaa')
    // A title is not text, so a word only in it is not found in any scene.
    expect(indexed.text).not.toContain('Hidden')
    // Found only in the chapter title (by the index): no scene is named.
    expect(sceneOf(indexed, 'Hidden')).toBeUndefined()
  })

  it('gives a plain chapter its text and no scenes', () => {
    const plain = '---\ntitle: x\n---\n\nOne *two*.'
    expect(indexText(plain)).toEqual({ text: 'One two .', scenes: [] })
    expect(sceneOf(indexText(plain), 'two')).toBeUndefined()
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
