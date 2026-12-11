// A chapter file starts with flat `key: value` lines between two "---" lines.
const FRONT = /^---\n([\s\S]*?)\n---(?:\n|$)/

const clean = (text: string): string => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')

export function splitChapter(text: string): { values: Map<string, string>; body: string } {
  const source = clean(text)
  const front = FRONT.exec(source)
  const values = new Map(
    front?.[1].split('\n').map((line) => {
      const colon = line.indexOf(':')
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
    })
  )
  return { values, body: source.slice(front?.[0].length ?? 0) }
}

// A JSON string is also a valid YAML string, so other editors read the title correctly.
const titleLine = (title: string): string => `title: ${JSON.stringify(title)}`

export const frontMatter = (title: string, lang: string, dir: string): string =>
  `---\n${titleLine(title)}\nlang: ${lang}\ndir: ${dir}\n---\n\n`

export function readTitle(text: string): string {
  const title = splitChapter(text).values.get('title') ?? ''
  try {
    return title.startsWith('"') ? String(JSON.parse(title)) : title
  } catch {
    return title // Hand-written, and only starts with a quote.
  }
}

// Changes the title line and nothing else, so it is safe for chapters the editor cannot show.
export function withTitle(text: string, title: string): string {
  const source = clean(text)
  const front = FRONT.exec(source)
  if (!front) return `---\n${titleLine(title)}\n---\n\n${source}`
  const lines = front[1].split('\n')
  const at = lines.findIndex((line) => /^title\s*:/.test(line))
  lines.splice(at < 0 ? 0 : at, at < 0 ? 0 : 1, titleLine(title))
  return `---\n${lines.join('\n')}\n---\n${source.slice(front[0].length)}`
}
