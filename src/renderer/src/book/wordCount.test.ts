import { describe, expect, it } from 'vitest'
import { chapterWords, countWords } from './wordCount'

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

  it('ignores runs of spaces and newlines, and counts mixed scripts', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('one   two\n\nthree\tfour')).toBe(4)
    expect(countWords('یہ English ہے\nاور 2 more')).toBe(6)
  })

  it('counts a long text without missing words', () => {
    expect(countWords('کتاب book '.repeat(50_000))).toBe(100_000)
  })
})

describe('chapterWords', () => {
  it('counts only the text, not the title, markers or Markdown signs', () => {
    const file =
      '---\ntitle: "Title words"\nlang: ur\ndir: rtl\n---\n\n# ایک عنوان\n\n' +
      '<!-- rw lang=en dir=ltr -->\nTwo **words**\n\n&nbsp;\n\n- one\n'
    expect(chapterWords(file)).toBe(5)
  })

  it('keeps the words on either side of a marker apart', () => {
    expect(chapterWords('one<!-- rw dir=ltr -->two')).toBe(2)
  })
})
