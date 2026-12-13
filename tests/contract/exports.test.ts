// DOCX and EPUB are structured files: check what is inside them, not only that they exist.
// The golden book: chapter 2 (English, with an Urdu paragraph) comes before chapter 1 (Urdu).
import { strFromU8, unzipSync } from 'fflate'
import { readFile } from 'fs/promises'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { readBook } from '../../src/main/bookFiles'
import { compileDefaults, presets } from '../../src/shared/compile'
import { bookDocx } from '../../src/renderer/src/export/docx'
import { bookEpub, type FontFile } from '../../src/renderer/src/export/epub'
import { docxParagraphs, epubFiles, zipFirstName } from '../support/exports'
import { chapterFile } from '../support/factories'

const golden = join(__dirname, '../fixtures/books/v1-mixed')
const fonts = join(__dirname, '../../src/renderer/src/assets/fonts')

async function goldenBook(): Promise<{
  book: Awaited<ReturnType<typeof readBook>>
  texts: string[]
}> {
  const book = await readBook(golden)
  const texts = await Promise.all(
    book.chapters.map((id) => readFile(join(golden, chapterFile(id)), 'utf8'))
  )
  return { book, texts }
}

describe('DOCX', () => {
  it('has the paragraphs in book order, each with its direction and language', async () => {
    const { book, texts } = await goldenBook()
    const paragraphs = docxParagraphs(await bookDocx(texts, book))
    const text = paragraphs.map((p) => p.text).filter(Boolean)
    // Each chapter opens with its title, as in the PDF.
    expect(text).toEqual([
      'Chapter Two',
      'A heading',
      'Plain text with bold and italic.',
      'اردو کا ایک پیراگراف۔',
      'one',
      'two',
      'پہلا باب: "گاؤں"',
      'گاؤں',
      'یہ ایک چھوٹا سا گاؤں تھا، جہاں لوگ صبح سویرے اٹھتے تھے۔',
      'The village was small, and everyone knew the way to the river.',
      'پہلی بات',
      'second point',
      'اقتباس'
    ])
    const find = (start: string): (typeof paragraphs)[number] =>
      paragraphs.find((p) => p.text.startsWith(start))!
    expect(find('A heading').bidi).toBe(false)
    expect(find('اردو کا').bidi).toBe(true)
    expect(find('اردو کا').rtlRuns).toEqual(['اردو کا ایک پیراگراف۔'])
    expect(find('The village').bidi).toBe(false)
    expect(find('The village').rtlRuns).toEqual([])
    expect(find('گاؤں').bidi).toBe(true)
    for (const p of paragraphs.filter((p) => p.text)) {
      expect(p.langs, p.text).toEqual(['w:val="en-US" w:bidi="ur-PK"'])
    }
  })
})

describe('DOCX with compile settings', () => {
  const parts = async (
    change: (file: typeof compileDefaults) => void
  ): Promise<Record<string, string>> => {
    const { book, texts } = await goldenBook()
    const file = structuredClone(compileDefaults)
    change(file)
    const zip = unzipSync(await bookDocx(texts, book, file))
    return Object.fromEntries(Object.entries(zip).map(([name, data]) => [name, strFromU8(data)]))
  }

  it('has the page size, margins and gutter, mirrored for facing pages', async () => {
    const files = await parts((file) => {
      file.format = structuredClone(presets.find((p) => p.id === 'paperback')!.format)
      file.format.page.margins.gutter = 5
    })
    const xml = files['word/document.xml']
    // 5.5 x 8.5 in, in twentieths of a point.
    expect(xml).toMatch(/<w:pgSz w:w="7920" w:h="12240"/)
    expect(xml).toMatch(/<w:pgMar [^>]*w:gutter="283"/)
    expect(files['word/settings.xml']).toContain('<w:mirrorMargins/>')
    expect(files['word/settings.xml']).toContain('<w:evenAndOddHeaders/>')
  })

  it('numbers front matter in roman from i, then chapters from 1, each part on an odd page', async () => {
    const files = await parts((file) => {
      file.format.chapters.begin = 'odd'
      for (const item of file.matter.front) item.on = item.kind === 'preface'
      file.matter.front.find((item) => item.kind === 'preface')!.text = 'Before the book.'
    })
    const xml = files['word/document.xml']
    const numbering = [...xml.matchAll(/<w:pgNumType([^>]*)\/>/g)].map((m) => m[1].trim())
    expect(numbering).toEqual([
      'w:start="1" w:fmt="lowerRoman"',
      'w:start="1" w:fmt="decimal"',
      'w:fmt="decimal"'
    ])
    expect(xml.match(/<w:type w:val="oddPage"\/>/g)).toHaveLength(2)
    expect(xml).toContain('دیباچہ')
  })

  it('puts frames in headers and footers, with Word’s page fields and the chapter’s title', async () => {
    const files = await parts((file) => {
      file.format = structuredClone(presets.find((p) => p.id === 'paperback')!.format)
    })
    const headers = Object.entries(files)
      .filter(([name]) => /^word\/(header|footer)\d+\.xml$/.test(name))
      .map(([, xml]) => xml)
      .join('')
    expect(headers).toMatch(/<w:instrText[^>]*>PAGE<\/w:instrText>/)
    expect(headers).toContain('<w:framePr')
    expect(headers).toContain('Chapter Two')
    expect(headers).toContain('دو زبانیں')
  })

  it('writes the title page, copyright and a contents field Word fills on opening', async () => {
    const files = await parts((file) => {
      file.matter.author = 'A. Writer'
      for (const item of file.matter.front) {
        item.on = ['title', 'copyright', 'toc'].includes(item.kind)
      }
    })
    const xml = files['word/document.xml']
    // The author's name stays text: "A." never becomes a numbered list.
    const paragraph = (text: string): string =>
      [...xml.matchAll(/<w:p>(?:(?!<\/w:p>).)*<\/w:p>/g)].find(([p]) => p.includes(text))![0]
    expect(paragraph('>A. Writer<')).not.toContain('<w:numPr>')
    // An English line in the Urdu book's matter is left to right.
    expect(paragraph('>© ')).toContain('<w:bidi w:val="false"/>')
    // The contents' title is no heading, so the contents do not list themselves.
    expect(xml).not.toMatch(/<w:pStyle w:val="Heading1"\/>(?:(?!<\/w:p>).)*فہرست/)
    expect(xml).toContain(`© ${new Date().getFullYear()} A. Writer`)
    expect(xml).toContain('TOC \\h \\o &quot;1-1&quot;')
    expect(files['word/settings.xml']).toMatch(/<w:updateFields(?: w:val="true")?\/>/)
    expect(files['docProps/core.xml']).toContain('<dc:creator>A. Writer</dc:creator>')
  })
})

describe('EPUB', () => {
  async function goldenEpub(): Promise<{ file: Uint8Array; files: Record<string, string> }> {
    const { book, texts } = await goldenBook()
    const font: FontFile = {
      name: 'NotoNastaliqUrdu.ttf',
      type: 'font/ttf',
      data: new Uint8Array(await readFile(join(fonts, 'NotoNastaliqUrdu.ttf')))
    }
    const file = bookEpub(texts, book, [font])
    return { file, files: epubFiles(file) }
  }

  it('starts with an uncompressed mimetype and points to the package', async () => {
    const { file, files } = await goldenEpub()
    expect(zipFirstName(file)).toBe('mimetype')
    expect(files.mimetype).toBe('application/epub+zip')
    expect(files['META-INF/container.xml']).toContain('full-path="EPUB/content.opf"')
  })

  it('declares the language, right-to-left reading and the chapters in book order', async () => {
    const opf = (await goldenEpub()).files['EPUB/content.opf']
    expect(opf).toMatch(/<package [^>]*xml:lang="ur" dir="rtl"/)
    expect(opf).toContain('<dc:language>ur</dc:language>')
    expect(opf).toContain('<dc:title>دو زبانیں</dc:title>')
    expect(opf).toContain('<spine page-progression-direction="rtl">')
    expect([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'chapter-1',
      'chapter-2',
      'licenses'
    ])
    // Every manifest item is in the file.
    const { files } = await goldenEpub()
    for (const [, href] of opf.matchAll(/<item [^>]*href="([^"]+)"/g)) {
      expect(files[`EPUB/${href}`], href).toBeDefined()
    }
  })

  it('gives each chapter its own direction and language, and each paragraph that differs', async () => {
    const { files } = await goldenEpub()
    const first = files['EPUB/chapter-1.xhtml']
    const second = files['EPUB/chapter-2.xhtml']
    // chapter-1 is the book's first chapter, id 2: English.
    expect(first).toMatch(/<html [^>]*xml:lang="en" lang="en" dir="ltr"/)
    expect(first).toContain('<h1>Chapter Two</h1>')
    expect(first).toContain('<p dir="rtl" xml:lang="ur" lang="ur">اردو کا ایک پیراگراف۔</p>')
    expect(second).toMatch(/<html [^>]*xml:lang="ur" lang="ur" dir="rtl"/)
    expect(second).toContain('<h1>پہلا باب: &quot;گاؤں&quot;</h1>')
    expect(second).toContain('<strong>چھوٹا</strong>')
  })

  it('links every page outside the reading order from the table of contents', async () => {
    const { files } = await goldenEpub()
    const opf = files['EPUB/content.opf']
    const ids = [...opf.matchAll(/<itemref idref="([^"]+)" linear="no"/g)].map((m) => m[1])
    expect(ids).toEqual(['licenses'])
    // EPUBCheck OPF-096: non-linear content must be reachable by a link.
    expect(files['EPUB/nav.xhtml']).toContain('href="licenses.xhtml"')
  })

  it('embeds the Nastaliq font with its license', async () => {
    const { files } = await goldenEpub()
    expect(files['EPUB/fonts/NotoNastaliqUrdu.ttf']).toMatch(/^<\d+ bytes>$/)
    expect(files['EPUB/style.css']).toContain("font-family: 'Noto Nastaliq Urdu'")
    expect(files['EPUB/licenses.xhtml']).toContain('SIL OPEN FONT LICENSE')
  })
})

describe('EPUB with compile settings', () => {
  it('has the author, matter items in reading order, chapter labels and the book’s typography', async () => {
    const { book, texts } = await goldenBook()
    const file = structuredClone(compileDefaults)
    file.matter.author = 'A. Writer'
    file.format.chapters.label = true
    file.format.type.lineLatin = 1.8
    file.format.type.justify = true
    for (const item of file.matter.front) {
      item.on = ['title', 'dedication', 'toc'].includes(item.kind)
    }
    file.matter.front.find((item) => item.kind === 'dedication')!.text =
      'For {author}\n\nاپنے گاؤں کے نام'
    file.matter.back.find((item) => item.kind === 'about')!.on = true
    const files = epubFiles(bookEpub(texts, book, [], file))
    const opf = files['EPUB/content.opf']
    expect(opf).toContain('<dc:creator>A. Writer</dc:creator>')
    expect([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])).toEqual([
      'front-1',
      'front-2',
      'front-3',
      'chapter-1',
      'chapter-2',
      'back-1',
      'licenses'
    ])
    for (const [, href] of opf.matchAll(/<item [^>]*href="([^"]+)"/g)) {
      expect(files[`EPUB/${href}`], href).toBeDefined()
    }
    // The title page: the author stays text, never a list.
    expect(files['EPUB/front-1.xhtml']).toContain('<section class="matter-title">')
    expect(files['EPUB/front-1.xhtml']).toContain(
      '<p dir="ltr" xml:lang="en" lang="en">A. Writer</p>'
    )
    // Matter paragraphs take the direction of their first letter.
    expect(files['EPUB/front-2.xhtml']).toContain(
      '<p dir="ltr" xml:lang="en" lang="en">For A. Writer</p>'
    )
    expect(files['EPUB/front-2.xhtml']).toContain('<p>اپنے گاؤں کے نام</p>')
    // The contents page links what follows it.
    expect(files['EPUB/front-3.xhtml']).toContain(
      '<a href="chapter-1.xhtml" dir="auto">Chapter Two</a>'
    )
    expect(files['EPUB/front-3.xhtml']).toContain('href="back-1.xhtml"')
    expect(files['EPUB/chapter-1.xhtml']).toContain('<p class="chapter-label">باب 1</p>')
    expect(files['EPUB/back-1.xhtml']).toContain('<h1>مصنف کے بارے میں</h1>')
    expect(files['EPUB/nav.xhtml']).toContain('<nav epub:type="landmarks"')
    expect(files['EPUB/nav.xhtml']).toContain('epub:type="bodymatter" href="chapter-1.xhtml"')
    expect(files['EPUB/nav.xhtml']).toContain('epub:type="toc" href="front-3.xhtml"')
    expect(files['EPUB/style.css']).toContain('line-height: 1.8;')
    expect(files['EPUB/style.css']).toContain('text-align: justify;')
  })
})

describe('scene breaks', () => {
  it('stay between their paragraphs in DOCX and EPUB', async () => {
    const { book } = await goldenBook()
    const text = '---\ntitle: ""\nlang: ur\ndir: rtl\n---\n\nپہلا منظر\n\n---\n\nدوسرا منظر\n'
    const docx = strFromU8(unzipSync(await bookDocx([text], book))['word/document.xml'])
    expect(docx).toMatch(/پہلا منظر[\s\S]*<w:pBdr><w:bottom [^>]*\/><\/w:pBdr>[\s\S]*دوسرا منظر/)
    const xhtml = Object.entries(epubFiles(bookEpub([text], book, [])))
      .filter(([name]) => /chapter/.test(name))
      .map(([, body]) => body)
      .join('')
    expect(xhtml).toMatch(/پہلا منظر<\/p>\s*<hr\/>\s*<p[^>]*>دوسرا منظر/)
  })

  it('come between scenes, once, and scene titles never print', async () => {
    const { book } = await goldenBook()
    const scene = (id: string, title: string): string =>
      `<!-- rw scene id=${id} title="${title}" -->`
    const text = [
      '---\ntitle: "باب"\nlang: ur\ndir: rtl\n---\n',
      scene('aaaaaaaa', 'SceneTitleOne'),
      'پہلا منظر',
      scene('bbbbbbbb', 'SceneTitleTwo'),
      'دوسرا منظر',
      '---',
      scene('cccccccc', 'SceneTitleThree'),
      'تیسرا منظر\n'
    ].join('\n\n')
    const docx = strFromU8(unzipSync(await bookDocx([text], book))['word/document.xml'])
    expect(docx).not.toContain('SceneTitle')
    expect(docx.match(/<w:pBdr>/g)).toHaveLength(2)
    expect(docx).toMatch(/باب[\s\S]*پہلا منظر[\s\S]*<w:pBdr>[\s\S]*دوسرا منظر[\s\S]*<w:pBdr>/)
    const files = epubFiles(bookEpub([text], book, []))
    expect(Object.values(files).join('')).not.toContain('SceneTitle')
    const xhtml = Object.entries(files)
      .filter(([name]) => /chapter/.test(name))
      .map(([, body]) => body)
      .join('')
    expect(xhtml.match(/<hr\/>/g)).toHaveLength(2)
    expect(xhtml).not.toMatch(/<h1[^>]*>[\s\S]*<hr\/>[\s\S]*پہلا منظر/)
  })
})
