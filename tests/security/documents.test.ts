// Odd and hostile book content must neither crash the app nor change other files.
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  createBook,
  openBook,
  readChapter,
  renameChapter,
  writeChapter
} from '../../src/main/bookFiles'
import { fromMarkdown } from '../../src/renderer/src/book/markdown'
import { tempDir } from '../support/tempDir'

const odd = [
  '\u202Eevil\u202C', // right-to-left override
  'nul\u0000byte',
  'lone \uD800 surrogate',
  '\uFEFF bom inside',
  'e\u0301 combining',
  '🧕🏽 emoji',
  '<script>alert(1)</script>',
  '---\ntitle: injected\n---'
]

describe('odd book content', () => {
  it('keeps very long and odd Unicode titles and text exactly', async () => {
    const root = await tempDir()
    const long = 'ب'.repeat(1_000_000)
    await createBook(root, 'ur', long)
    expect((await openBook(root)).book.title).toBe(long)
    for (const text of odd) {
      await writeChapter(root, 1, text)
      // A lone surrogate cannot be stored in UTF-8: in the text it becomes U+FFFD, as in any editor.
      expect((await readChapter(root, 1)).text).toBe(text.toWellFormed())
      // The title is a JSON string, which escapes it, so it comes back exactly.
      await renameChapter(root, 1, text)
      expect((await openBook(root)).titles[1], JSON.stringify(text)).toBe(text)
    }
    expect(JSON.parse(await readFile(join(root, 'book.json'), 'utf8')).chapters).toEqual([1])
  })

  it('opens malformed Markdown as something the editor accepts', () => {
    const schema = getSchema([StarterKit])
    const broken = [
      '**unclosed bold',
      '<!-- rw lang=xx dir=sideways -->\ntext',
      '<!-- rw lang=en dir=ltr -->',
      '<!-- unclosed comment',
      '> > > > > > > > > > deep',
      // Past about 350 levels the Markdown library overflows the stack; the app then shows an
      // error for that chapter and writes nothing (docs/TESTING.md, known limits).
      '- '.repeat(200) + 'nested',
      '\u0000\u0001\u0002',
      ...odd
    ]
    for (const body of broken) {
      const { doc } = fromMarkdown(`---\ntitle: x\n---\n${body}`, { lang: 'ur', dir: 'rtl' })
      expect(() => schema.nodeFromJSON(doc).check(), JSON.stringify(body)).not.toThrow()
    }
  })
})
