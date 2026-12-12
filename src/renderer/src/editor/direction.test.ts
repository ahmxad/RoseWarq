import { describe, expect, it } from 'vitest'
import { firstStrongDir, langFor } from './direction'

describe('firstStrongDir', () => {
  it('uses the first letter', () => {
    expect(firstStrongDir('کتاب')).toBe('rtl')
    expect(firstStrongDir('Book')).toBe('ltr')
    expect(firstStrongDir('کتاب Book')).toBe('rtl')
    expect(firstStrongDir('Book کتاب')).toBe('ltr')
  })

  it('skips digits, punctuation, spaces, ZWNJ and tatweel', () => {
    expect(firstStrongDir('')).toBeNull()
    expect(firstStrongDir('123 ۱۲۳ ١٢٣ ، . ! "()" ‌ـ')).toBeNull()
    expect(firstStrongDir('۱۔ "کتاب"')).toBe('rtl')
    expect(firstStrongDir('1. "Book"')).toBe('ltr')
    expect(firstStrongDir('ـBook')).toBe('ltr')
  })

  it('reads Arabic as right to left and looks past leading space, ZWNJ and marks', () => {
    expect(firstStrongDir('بسم اللہ')).toBe('rtl')
    expect(firstStrongDir('\u200C\u200D  \n\tکتاب')).toBe('rtl')
    expect(firstStrongDir('   2024: The year')).toBe('ltr')
    expect(firstStrongDir('🙂 ★ — … ۔ ؟')).toBeNull()
    // A paragraph that starts with English in an Urdu book is left to right.
    expect(firstStrongDir('“Hello” کہا')).toBe('ltr')
  })
})

describe('langFor', () => {
  it('prefers the book language, else the first language with that direction', () => {
    expect(langFor('rtl', 'ur')).toBe('ur')
    expect(langFor('ltr', 'ur')).toBe('en')
    expect(langFor('rtl', 'en')).toBe('ur')
    expect(langFor('ltr', 'en')).toBe('en')
  })
})
