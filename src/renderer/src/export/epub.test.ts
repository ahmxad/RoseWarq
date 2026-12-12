import { describe, expect, it } from 'vitest'
import { chapterXhtml } from './epub'

const p = (text: string, dir: string, lang: string): object => ({
  type: 'paragraph',
  attrs: { dir, lang },
  content: [{ type: 'text', text }]
})

describe('chapterXhtml', () => {
  it('marks only the paragraphs whose direction or language differ', () => {
    const doc = { type: 'doc', content: [p('اردو', 'rtl', 'ur'), p('English', 'ltr', 'en')] }
    expect(chapterXhtml(doc, 'rtl', 'ur')).toBe(
      '<p>اردو</p>\n<p dir="ltr" xml:lang="en" lang="en">English</p>'
    )
  })

  it('escapes text and nests marks', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, dir: 'ltr', lang: 'en' },
          content: [
            { type: 'text', text: 'a < b & "c"', marks: [{ type: 'bold' }, { type: 'italic' }] },
            { type: 'hardBreak' }
          ]
        }
      ]
    }
    expect(chapterXhtml(doc, 'ltr', 'en')).toBe(
      '<h2><strong><em>a &lt; b &amp; &quot;c&quot;</em></strong><br/></h2>'
    )
  })

  it('gives a list and an item the direction of their first paragraph', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [p('English', 'ltr', 'en')] },
            { type: 'listItem', content: [p('اردو', 'rtl', 'ur')] }
          ]
        }
      ]
    }
    expect(chapterXhtml(doc, 'rtl', 'ur')).toBe(
      '<ul dir="ltr"><li><p xml:lang="en" lang="en">English</p></li><li dir="rtl"><p>اردو</p></li></ul>'
    )
  })
})
