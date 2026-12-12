import { describe, expect, it } from 'vitest'
import { frontMatter, readTitle, splitChapter, withTitle } from './frontMatter'

describe('front matter', () => {
  it('writes the title as a JSON string and reads it back', () => {
    const text = frontMatter('باب: "اول"', 'ur', 'rtl') + 'متن\n'
    expect(text).toBe('---\ntitle: "باب: \\"اول\\""\nlang: ur\ndir: rtl\n---\n\nمتن\n')
    expect(readTitle(text)).toBe('باب: "اول"')
    expect(splitChapter(text).values.get('lang')).toBe('ur')
  })

  it('reads hand-written, BOM and CRLF files, and treats a broken block as text', () => {
    expect(readTitle('﻿---\r\ntitle: Plain: title\r\n---\r\nx')).toBe('Plain: title')
    expect(readTitle('---\ntitle: "unclosed\n---\n')).toBe('"unclosed')
    const open = splitChapter('---\ntitle: x\nno end')
    expect(open.values.size).toBe(0)
    expect(open.body).toBe('---\ntitle: x\nno end')
  })

  it('changes only the title line, adding one when it is missing', () => {
    const text = '---\nauthor: me\ntitle: old\nlang: en\n---\nbody\n'
    expect(withTitle(text, 'new')).toBe('---\nauthor: me\ntitle: "new"\nlang: en\n---\nbody\n')
    expect(withTitle('---\nlang: en\n---\nbody', 'T')).toBe('---\ntitle: "T"\nlang: en\n---\nbody')
    expect(withTitle('just text', 'T')).toBe('---\ntitle: "T"\n---\n\njust text')
  })
})
