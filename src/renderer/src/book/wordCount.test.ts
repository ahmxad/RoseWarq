import { describe, expect, it } from 'vitest'
import { countWords } from './wordCount'

describe('countWords', () => {
  it('counts an Urdu paragraph like a reader would', () => {
    // 19 words, counted by hand.
    const paragraph =
      'یہ ایک چھوٹا سا گاؤں تھا، جہاں لوگ صبح سویرے اٹھتے اور اپنے کھیتوں کی طرف چل پڑتے تھے۔'
    expect(countWords(paragraph)).toBe(19)
  })

  it('handles English, digits, ZWNJ and punctuation', () => {
    expect(countWords("It's 1947 — the book کتاب۔")).toBe(5)
    expect(countWords('خوب‌صورت')).toBe(1)
    expect(countWords(' ، ۔ … ')).toBe(0)
  })
})
