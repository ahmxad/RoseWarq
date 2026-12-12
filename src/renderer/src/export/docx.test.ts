import { describe, expect, it } from 'vitest'
import { scriptRuns } from './docx'

const rtl = (text: string): { text: string; rtl: boolean } => ({ text, rtl: true })
const ltr = (text: string): { text: string; rtl: boolean } => ({ text, rtl: false })

describe('scriptRuns', () => {
  it('keeps Urdu or English alone as one run', () => {
    expect(scriptRuns('یہ کتاب ہے')).toEqual([rtl('یہ کتاب ہے')])
    expect(scriptRuns("The river's edge")).toEqual([ltr("The river's edge")])
  })

  it('splits English inside Urdu into its own left-to-right run', () => {
    expect(scriptRuns('یہ Word ہے')).toEqual([rtl('یہ'), ltr(' Word '), rtl('ہے')])
  })

  it('keeps Urdu punctuation and ZWNJ inside the Urdu run', () => {
    expect(scriptRuns('کتاب۔ پڑھی، کیا؟')).toEqual([rtl('کتاب۔ پڑھی، کیا؟')])
    expect(scriptRuns('ہم\u200Cسفر')).toEqual([rtl('ہم\u200Cسفر')])
  })

  it('leaves ASCII digits left to right and Urdu digits in the Urdu run', () => {
    expect(scriptRuns('سال 2024 میں')).toEqual([rtl('سال'), ltr(' 2024 '), rtl('میں')])
    expect(scriptRuns('سال ۱۹۴۷')).toEqual([rtl('سال ۱۹۴۷')])
  })
})
