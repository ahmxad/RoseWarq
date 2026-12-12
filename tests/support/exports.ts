// Reads exported files back for checks, in Vitest and in the E2E tests. Regex reading is enough
// for the files the app writes itself; it is not a general DOCX or EPUB parser.
import { strFromU8, unzipSync } from 'fflate'

const unescapeXml = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

export interface DocxParagraph {
  text: string
  // The paragraph is right to left (<w:bidi/>).
  bidi: boolean
  // Text of the runs marked right to left (<w:rtl/>).
  rtlRuns: string[]
  // The w:lang attributes of its runs.
  langs: string[]
}

export function docxParagraphs(file: Uint8Array): DocxParagraph[] {
  const xml = strFromU8(unzipSync(file)['word/document.xml'])
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(([, body]) => {
    const runs = [...body.matchAll(/<w:r>([\s\S]*?)<\/w:r>/g)].map(([, run]) => ({
      text: unescapeXml([...run.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join('')),
      rtl: /<w:rtl\/>/.test(run),
      lang: /<w:lang ([^>]*)\/>/.exec(run)?.[1] ?? ''
    }))
    return {
      text: runs.map((run) => run.text).join(''),
      bidi: /<w:bidi\/>/.test(body),
      rtlRuns: runs.filter((run) => run.rtl).map((run) => run.text),
      langs: [...new Set(runs.map((run) => run.lang).filter(Boolean))]
    }
  })
}

export const epubFiles = (file: Uint8Array): Record<string, string> =>
  Object.fromEntries(
    Object.entries(unzipSync(file)).map(([name, data]) => [
      name,
      /\.(xhtml|opf|xml|css)$|^mimetype$/.test(name) ? strFromU8(data) : `<${data.length} bytes>`
    ])
  )

// The first bytes of a zip, as written: EPUB readers need "mimetype" first and uncompressed.
export const zipFirstName = (file: Uint8Array): string =>
  strFromU8(file.slice(30, 30 + (file[26] | (file[27] << 8))))

export interface PdfFacts {
  header: string
  pages: number
  ends: boolean
}

// Enough to tell a whole PDF from a broken or empty one. Its Nastaliq text is not extracted: it
// copies as separate letters (accepted in M5).
export function pdfFacts(file: Uint8Array): PdfFacts {
  const text = new TextDecoder('latin1').decode(file)
  return {
    header: text.slice(0, 5),
    pages: text.match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0,
    ends: /%%EOF\s*$/.test(text)
  }
}
