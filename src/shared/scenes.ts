import { splitChapter } from './frontMatter'
import type { SceneInfo, ScenePosition } from './types'

// Scenes are marked sections of a chapter file's body (docs/adr/0003): each starts at a line
// `<!-- rw scene id=k3f9a2b1 title="Arrival" -->`. A body with no marker is a plain chapter.

export interface SceneText {
  id: string
  // '' gives the default name, "Scene N".
  title: string
  body: string
}

// `head`: text before the first marker; all of a plain chapter's text.
export interface SplitBody {
  head: string
  scenes: SceneText[]
}

const ID = /^[a-z0-9]{1,16}$/
export const isSceneId = (value: unknown): value is string =>
  typeof value === 'string' && ID.test(value)

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const newSceneId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => ALPHABET[byte % 36]).join('')

const MARKER = /^<!-- rw scene id=([a-z0-9]{1,16}) title=("(?:[^"\\\n]|\\.)*") -->$/gm

// JSON, with < > - escaped as well, so that no title can close the comment.
const marker = (id: string, title: string): string =>
  `<!-- rw scene id=${id} title=${JSON.stringify(title).replace(
    /[<>-]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  )} -->`

const trimLines = (text: string): string => text.replace(/^\n+/, '').replace(/\n+$/, '')

export function splitScenes(body: string): SplitBody {
  const found: { id: string; title: string; start: number; end: number }[] = []
  for (const match of body.matchAll(MARKER)) {
    let title: string
    try {
      title = JSON.parse(match[2])
    } catch {
      continue // Not a title RoseWarq wrote, so not a marker.
    }
    found.push({ id: match[1], title, start: match.index, end: match.index + match[0].length })
  }
  if (!found.length) return { head: body, scenes: [] }
  return {
    head: trimLines(body.slice(0, found[0].start)),
    scenes: found.map(({ id, title, end }, i) => ({
      id,
      title,
      body: trimLines(body.slice(end, found[i + 1]?.start ?? body.length))
    }))
  }
}

export const joinScenes = ({ head, scenes }: SplitBody): string =>
  [
    ...(head || !scenes.length ? [head] : []),
    ...scenes.map(({ id, title, body }) => marker(id, title) + (body ? `\n\n${body}` : ''))
  ].join('\n\n')

// The scenes of a chapter file, for lists; [] for a plain chapter.
export const scenesIn = (text: string): SceneInfo[] =>
  splitScenes(splitChapter(text).body).scenes.map(({ id, title }) => ({ id, title }))

// A place in the manuscript: chapter `id`, or its scene `scene`. Written "3" or "3:k3f9a2b1" in
// menus and commands.
export interface Place {
  id: number
  scene?: string
}

export const placeKey = ({ id, scene }: Place): string => (scene ? `${id}:${scene}` : String(id))

export const placeOf = (key: string): Place => {
  const [id, scene] = key.split(':')
  return { id: Number(id), ...(scene ? { scene } : {}) }
}

// Where scene `id` is among its chapter's `scenes`, for the Move items; undefined when the chapter
// does not have it, so neither move is offered.
export function scenePosition(scenes: SceneInfo[], id: string): ScenePosition | undefined {
  const at = scenes.findIndex((scene) => scene.id === id)
  if (at < 0) return undefined
  if (scenes.length === 1) return 'only'
  return at === 0 ? 'first' : at === scenes.length - 1 ? 'last' : 'middle'
}
