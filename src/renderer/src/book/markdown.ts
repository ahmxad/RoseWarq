import type { JSONContent } from '@tiptap/core'
import Heading from '@tiptap/extension-heading'
import Paragraph from '@tiptap/extension-paragraph'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { frontMatter, readTitle, splitChapter } from '../../../shared/frontMatter'
import languages from '../../../shared/languages.json'
import { joinScenes, newSceneId, splitScenes } from '../../../shared/scenes'
import type { Dir } from '../../../shared/types'

export interface ChapterMeta {
  title: string
  lang: string
  dir: Dir
}

// `@tiptap/markdown` drops `lang`/`dir` and reads an HTML comment as visible text, and it does not
// escape text that looks like a block ("# x", "- x", "1. x"). Only those gaps are filled here.
// While parsing, a marker becomes a tag at the start of its block's text, so the library's list and
// quote parsers only ever see ordinary Markdown.
const MARKER = /^([ >]*(?:(?:[-+*]|\d+[.)]) +)*)<!-- rw lang=([a-z]+) dir=(ltr|rtl) -->\n(.*)/gm
const TAG = /^\uE000([a-z]+),(ltr|rtl)\u2046/

const EMPTY_ITEM = /^([ >]*(?:(?:[-+*]|\d+[.)]) +)+)&nbsp;$/gm

// An empty list item gets a tag too, so that its "&nbsp;" is not read as text.
const tagMarkers = (markdown: string, { lang, dir }: ChapterMeta): string =>
  markdown
    .replace(EMPTY_ITEM, `$1\uE000${lang},${dir}\u2046`)
    .replace(MARKER, (_, prefix: string, lang: string, dir: string, next: string) => {
      const rest = next.replace(new RegExp(`^[ >]{0,${prefix.length}}`), '')
      const hashes = /^#{1,6}(?: |$)/.exec(rest)?.[0] ?? ''
      // Ends in punctuation so that "**" right after it still opens bold.
      return `${prefix}${hashes}\uE000${lang},${dir}\u2046${rest.slice(hashes.length)}`
    })

// The list renderer does not indent the line after a marker, which would end the list item.
const indentAfterMarker = (markdown: string): string =>
  markdown.replace(
    /^([ >]*(?:(?:-|\d+\.) +)+)(<!-- rw [^\n]*-->\n)(?:[ >]*>)?[ ]*/gm,
    (_, prefix: string, mark: string) => prefix + mark + prefix.replace(/[^>]/g, ' ')
  )

// The library writes every & and < as an entity. Plain is easier to read, and is only unsafe
// where it could start an entity (&amp;) or an HTML tag or comment (<b, </, <!, <?).
const plainEntities = (markdown: string): string =>
  markdown
    .replace(/&amp;(?![a-z][a-z0-9]*;|#\d+;|#x[0-9a-f]+;)/gi, '&')
    .replace(/&lt;(?![a-z/!?])/gi, '<')

const escapeLineStarts = (markdown: string): string =>
  markdown
    .replace(/^( {0,3})(?=[-+=|:]|#{1,6}(?:\s|$))/gm, '$1\\')
    .replace(/^( {0,3}\d{1,9})(?=[.)](?:\s|$))/gm, '$1\\')
    .replace(/^(?: {4}| {0,3}\t)/, (indent) => `&#${indent.charCodeAt(0)};${indent.slice(1)}`)

function manager(chapter: ChapterMeta): MarkdownManager {
  const marker = (node: JSONContent): string => {
    const lang: string = node.attrs?.lang ?? chapter.lang
    const dir: string = node.attrs?.dir ?? chapter.dir
    return lang === chapter.lang && dir === chapter.dir
      ? ''
      : `<!-- rw lang=${lang} dir=${dir} -->\n`
  }

  return new MarkdownManager({
    extensions: [
      StarterKit.configure({
        paragraph: false,
        heading: false,
        code: false,
        codeBlock: false,
        link: false
      }),
      Paragraph.extend({
        renderMarkdown(node, helpers, context) {
          const body = escapeLineStarts(this.parent!(node, helpers, context) as string)
          // An empty paragraph needs no marker: typing detects its direction again.
          if (body) return marker(node) + body
          // A bare "- " that starts a list is read back as text.
          return context.parentType === 'listItem' ? '&nbsp;' : ''
        }
      }),
      Heading.extend({
        renderMarkdown(node, helpers, context) {
          const body = (this.parent!(node, helpers, context) as string)
            // A "#" heading is one line, and a trailing "#" would be read as its closing marker.
            .replace(/ {2}\n/g, '<br>')
            .replace(/(\s)(#+\s*)$/, '$1\\$2')
          // The library writes nothing for an empty heading.
          return marker(node) + (body || `${'#'.repeat(node.attrs?.level ?? 1)} `)
        }
      })
    ]
  })
}

// Gives every block its marker's values, or the chapter's. Non-empty blocks get `dirSet` so the
// editor does not detect their direction again.
function applyDirection(node: JSONContent, chapter: ChapterMeta): JSONContent {
  // A lone image leaves bare text, which the editor would reject by showing a blank chapter.
  if (node.type === 'text') node = { type: 'paragraph', content: [node] }
  if (node.type !== 'paragraph' && node.type !== 'heading') {
    if (!node.content) return node
    return { ...node, content: node.content.map((child) => applyDirection(child, chapter)) }
  }
  let content = node.content ?? []
  const tag = TAG.exec(content[0]?.text ?? '')
  if (tag) {
    const first = { ...content[0], text: content[0].text!.slice(tag[0].length) }
    content = [first, ...content.slice(1)].filter((child) => child.text !== '')
    // The "&nbsp;" that stands for an empty paragraph.
    if (content.length === 1 && ['&nbsp;', '\u00a0'].includes(content[0].text!)) content = []
  }
  const attrs = {
    ...node.attrs,
    lang: tag?.[1] ?? chapter.lang,
    dir: tag?.[2] ?? chapter.dir,
    dirSet: content.length ? 'auto' : null
  }
  return { type: node.type, attrs, content }
}

export function toMarkdown(doc: JSONContent, chapter: ChapterMeta): string {
  const { title, lang, dir } = chapter
  const markdown = manager(chapter)
  const serialize = (blocks: JSONContent[]): string => {
    // The editor adds an empty paragraph after a closing list or heading; it is not part of the book.
    const content = [...blocks]
    while (content.at(-1)?.type === 'paragraph' && !content.at(-1)?.content?.length) content.pop()
    return plainEntities(indentAfterMarker(markdown.serialize({ type: 'doc', content })))
  }
  // Scene nodes become marker lines; the Markdown library never sees them (docs/adr/0003).
  const parts: JSONContent[][] = [[]]
  const scenes: { id: string; title: string }[] = []
  for (const node of doc.content ?? []) {
    if (node.type !== 'scene') parts.at(-1)!.push(node)
    else {
      scenes.push({ id: node.attrs?.id, title: node.attrs?.title ?? '' })
      parts.push([])
    }
  }
  const [head, ...bodies] = parts.map(serialize)
  const body = joinScenes({
    head,
    scenes: scenes.map((scene, i) => ({ ...scene, body: bodies[i] }))
  })
  return `${frontMatter(title, lang, dir)}${body}\n`
}

// The chapter as the reader gets it: a scene break between scenes, never a scene title. A break the
// writer put at a scene's edge is not doubled.
function readerDoc(doc: JSONContent): JSONContent {
  const content: JSONContent[] = []
  // The last block is the break between two scenes.
  let made = false
  let previous: string | undefined
  for (const node of doc.content ?? []) {
    const last = content.at(-1)?.type
    const after = previous
    previous = node.type
    if (node.type === 'scene') {
      if (last && last !== 'horizontalRule') content.push({ type: 'horizontalRule' })
      // A break already there now stands for the scene too.
      made = last !== undefined
      continue
    }
    if (node.type === 'horizontalRule' && made) continue
    // The empty line an empty scene gets to write in.
    if (after === 'scene' && node.type === 'paragraph' && !node.content?.length) continue
    content.push(node)
    made = false
  }
  // Empty last scenes leave no break at the chapter's end.
  if (made) content.pop()
  return { ...doc, content }
}

// The Markdown library overflows the stack past about 350 nested lists or quotes; Word stops at 9.
export const MAX_NESTING = 100

// The deepest list or quote nesting: indentation (2 columns a level) plus "-", "1." and ">" signs.
export function nesting(body: string): number {
  let deepest = 0
  for (const [, indent, signs] of body.matchAll(
    /^([ \t]*)((?:(?:[-+*]|\d{1,9}[.)])[ \t]+|>[ \t]*)*)/gm
  )) {
    const columns = indent.replace(/\t/g, '    ').length
    deepest = Math.max(
      deepest,
      Math.floor(columns / 2) + (signs.match(/[-+*>]|\d[.)]/g)?.length ?? 0)
    )
  }
  return deepest
}

export function fromMarkdown(
  text: string,
  fallback: Omit<ChapterMeta, 'title'>
): { meta: ChapterMeta; doc: JSONContent } {
  const { values, body: raw } = splitChapter(text)
  const depth = nesting(raw)
  if (depth > MAX_NESTING) {
    throw new Error(
      `This chapter nests lists or quotes ${depth} levels deep, and RoseWarq opens at most ${MAX_NESTING}. ` +
        'The file was not changed; reduce the nesting in another editor to open it.'
    )
  }
  const dir = values.get('dir')
  const lang = values.get('lang')
  const meta: ChapterMeta = {
    title: readTitle(text),
    // Only a known code: the value goes into exported XML and HTML as it is.
    lang: languages.some((l) => l.code === lang) ? lang! : fallback.lang,
    dir: dir === 'ltr' || dir === 'rtl' ? dir : fallback.dir
  }

  // The newline that ends the file is not content.
  const body = raw.replace(/^\n/, '').replace(/\n$/, '')
  const markdown = manager(meta)
  const parse = (text: string): JSONContent[] =>
    (markdown.parse(tagMarkers(text, meta)).content ?? []).map((node) => applyDirection(node, meta))
  const { head, scenes } = splitScenes(body)
  const seen = new Set<string>()
  const empty = { type: 'paragraph', attrs: { lang: meta.lang, dir: meta.dir, dirSet: null } }
  const content = [
    ...(head ? parse(head) : []),
    ...scenes.flatMap(({ id, title, body }) => {
      // A copied marker gets an id of its own, so a link names one scene; saving writes it.
      const unique = seen.has(id) ? newSceneId() : id
      seen.add(unique)
      // A scene with no text gets an empty line to write in; it is not written back.
      return [{ type: 'scene', attrs: { id: unique, title } }, ...(body ? parse(body) : [empty])]
    })
  ]
  return { meta, doc: { type: 'doc', content: content.length ? content : [empty] } }
}

// Markdown that differs only in these ways says the same thing.
const comparable = (markdown: string): string =>
  markdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/(<!-- rw [^\n]*-->\n[ >]*)?&nbsp;/g, '')
    // No blank line after the front matter.
    .replace(/\n---\n+/, '\n---\n')
    .replace(/^title: "(.*)"$/m, 'title: $1')
    .replace(/^([ >]*)[*+] /gm, '$1- ')
    .replace(/\\(?=[!-/:-@[-`{-~])/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{2,}/g, '\n\n')
    .trim()

// False when saving would change what the file says (tables, images, code, HTML, other keys).
export function isLossless(text: string, fallback: Omit<ChapterMeta, 'title'>): boolean {
  const { meta, doc } = fromMarkdown(text, fallback)
  let written = toMarkdown(doc, meta)
  // Adding the front matter to a file that has none loses nothing.
  if (!/^\uFEFF?---\r?\n/.test(text)) written = written.replace(/^---[\s\S]*?\n---\n/, '')
  return comparable(written) === comparable(text)
}

// A chapter file as the compile and the exports read it.
export function readerMarkdown(
  text: string,
  fallback: Omit<ChapterMeta, 'title'>
): ReturnType<typeof fromMarkdown> {
  const { meta, doc } = fromMarkdown(text, fallback)
  return { meta, doc: readerDoc(doc) }
}
