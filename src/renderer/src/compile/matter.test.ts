import { getSchema } from '@tiptap/core'
import { Node } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import type { Book } from '../../../shared/types'
import { fromMarkdown } from '../book/markdown'
import { bookExtensions } from '../editor/extensions'
import { autoDirections, matterDoc } from './matter'

describe('matter text directions', () => {
  it('gives each paragraph, heading and list item the direction of its first letter', () => {
    const { doc } = fromMarkdown(
      '# Preface\n\nیہ اردو ہے۔\n\nThis is English.\n\n- ایک\n- one\n\n123',
      {
        lang: 'ur',
        dir: 'rtl'
      }
    )
    autoDirections(doc.content, 'ur')
    const blocks: [string, string, string][] = []
    const walk = (nodes: typeof doc.content): void => {
      for (const node of nodes ?? []) {
        if (node.type === 'paragraph' || node.type === 'heading') {
          blocks.push([node.content?.[0]?.text ?? '', node.attrs?.dir, node.attrs?.lang])
        } else walk(node.content)
      }
    }
    walk(doc.content)
    expect(blocks).toEqual([
      ['Preface', 'ltr', 'en'],
      ['یہ اردو ہے۔', 'rtl', 'ur'],
      ['This is English.', 'ltr', 'en'],
      ['ایک', 'rtl', 'ur'],
      ['one', 'ltr', 'en'],
      // No letter: the book's direction.
      ['123', 'rtl', 'ur']
    ])
  })

  it('fills fields before reading directions, and never reads a value as Markdown', () => {
    const book: Book = {
      formatVersion: 1,
      title: 'دریا',
      lang: 'ur',
      dir: 'rtl',
      font: '',
      chapters: []
    }
    const { doc } = matterDoc('{author}\n\n{book}', book, { author: '1. A. Writer', book: 'دریا' })
    expect(
      doc.content!.map((node) => [node.type, node.content?.[0]?.text, node.attrs?.dir])
    ).toEqual([
      ['paragraph', '1. A. Writer', 'ltr'],
      ['paragraph', 'دریا', 'rtl']
    ])
  })

  it('leaves an empty line, not an empty text, for a field with no value', () => {
    const book: Book = {
      formatVersion: 1,
      title: 'The River',
      lang: 'en',
      dir: 'ltr',
      font: '',
      chapters: []
    }
    // The default title page before the writer gives an author.
    const { doc } = matterDoc('# {book}\n\n{author}', book, { book: 'The River', author: '' })
    expect(doc.content!.map((node) => node.content?.map((each) => each.text))).toEqual([
      ['The River'],
      []
    ])
    expect(() => Node.fromJSON(getSchema(bookExtensions('en')), doc)).not.toThrow()
  })
})
