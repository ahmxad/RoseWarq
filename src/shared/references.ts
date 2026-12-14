// References: characters, locations and notes, linked to chapters and scenes by id
// (docs/adr/0004). The index is notes/references.json; each one's notes are a note file.
import { isSceneId, placeKey } from './scenes'
import type { SceneInfo } from './types'

export const referenceKinds = ['character', 'location', 'note'] as const
export type ReferenceKind = (typeof referenceKinds)[number]

// A chapter, or one of its scenes.
export interface Link {
  chapter: number
  scene?: string
}

export interface Reference {
  // Same form as a scene id; also the note file's name.
  id: string
  kind: ReferenceKind
  name: string
  aliases: string[]
  links: Link[]
}

export interface ReferenceFile {
  formatVersion: 1
  references: Reference[]
}

// Far more than a book needs; only limits on what the page may send.
const LIMITS = { references: 5000, name: 200, aliases: 50, links: 5000 }

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max

const linkKey = ({ chapter, scene }: Link): string => placeKey({ id: chapter, scene })

function isLink(value: unknown): value is Link {
  if (typeof value !== 'object' || value === null) return false
  const { chapter, scene, ...rest } = value as Record<string, unknown>
  return (
    Object.keys(rest).length === 0 &&
    Number.isSafeInteger(chapter) &&
    (chapter as number) > 0 &&
    (scene === undefined || isSceneId(scene))
  )
}

// A reference's id names its notes file (notes/references/<id>.md), so it must be a safe file
// name. Kept apart from scene ids, so either can change alone.
const REFERENCE_ID = /^[a-z0-9]{1,16}$/
export const isReferenceId = (value: unknown): value is string =>
  typeof value === 'string' && REFERENCE_ID.test(value)
export const newReferenceId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')

function isReference(value: unknown): value is Reference {
  if (typeof value !== 'object' || value === null) return false
  const { id, kind, name, aliases, links } = value as Record<string, unknown>
  return (
    isReferenceId(id) &&
    referenceKinds.includes(kind as ReferenceKind) &&
    isText(name, LIMITS.name) &&
    name.trim() !== '' &&
    Array.isArray(aliases) &&
    aliases.length <= LIMITS.aliases &&
    aliases.every((alias) => isText(alias, LIMITS.name)) &&
    Array.isArray(links) &&
    links.length <= LIMITS.links &&
    links.every(isLink) &&
    new Set(links.map(linkKey)).size === links.length
  )
}

export function isReferences(value: unknown): value is ReferenceFile {
  if (typeof value !== 'object' || value === null) return false
  const { formatVersion, references } = value as Record<string, unknown>
  return (
    formatVersion === 1 &&
    Array.isArray(references) &&
    references.length <= LIMITS.references &&
    references.every(isReference) &&
    new Set(references.map((each) => each.id)).size === references.length
  )
}

// references.json as this version reads it. Throws for a damaged or newer file, which is then
// never written over.
export function parseReferences(text: string): ReferenceFile {
  let file: unknown
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new Error(`notes/references.json is not valid JSON: ${(error as Error).message}`, {
      cause: error
    })
  }
  if ((file as { formatVersion?: unknown } | null)?.formatVersion !== 1) {
    throw new Error('notes/references.json has a missing or unknown "formatVersion"')
  }
  if (!isReferences(file)) throw new Error('notes/references.json is not a reference list')
  return file
}

// A link is live while its chapter, and its scene if it names one, are in the manuscript; `scenes`
// has every chapter of the book. A deleted scene's links stay in the file, dormant, so Undo brings
// them back with the scene (docs/adr/0004).
const isLive = ({ chapter, scene }: Link, scenes: Record<number, SceneInfo[]>): boolean =>
  Object.hasOwn(scenes, chapter) &&
  (scene === undefined || scenes[chapter].some((s) => s.id === scene))

// Without the links that are not live. The same file when every link is.
export function pruneLinks(
  file: ReferenceFile,
  scenes: Record<number, SceneInfo[]>
): ReferenceFile {
  const kept = (link: Link): boolean => isLive(link, scenes)
  if (file.references.every((each) => each.links.every(kept))) return file
  return {
    ...file,
    references: file.references.map((each) =>
      each.links.every(kept) ? each : { ...each, links: each.links.filter(kept) }
    )
  }
}
