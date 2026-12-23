// The open book's references file as the page keeps it (docs/adr/0004): read once, changed in the
// page, saved in its own queue like planning. React holds only its state (useReferences).
import { pruneLinks, type ReferenceFile } from '../../../shared/references'
import type { Api, SceneInfo } from '../../../shared/types'
import { createSaver, type Saver } from '../book/saver'
import { errorText } from '../errors'

export const emptyReferences: ReferenceFile = { formatVersion: 1, references: [] }

export interface ReferenceState {
  // With its dormant links: a deleted scene's links are kept until the book opens again.
  file: ReferenceFile
  // Why the file could not be read; it is then never written.
  error: string
  save: 'saved' | 'saving' | 'failed'
  // Another program changed the file since it was read.
  conflict: boolean
}

export interface ReferenceStore {
  // A change of `update`; a name is saved after a pause in typing (`now` false), anything else at once.
  change: (update: (file: ReferenceFile) => ReferenceFile, now?: boolean) => void
  // Reads the open book's references; what was not saved is dropped. Given the book's scenes (as
  // it opens, when no Undo can bring a scene back), dormant links are dropped too, at the next save.
  load: (scenes?: Record<number, SceneInfo[]>) => Promise<void>
  // Writes the page's file over the one another program changed.
  keepMine: () => void
  pending: () => boolean
  // Saves now; false if that failed (the change stays unsaved).
  flush: () => Promise<boolean>
  // Lets the unsaved change go.
  discard: () => void
}

export function createReferenceStore(
  api: Pick<Api['book'], 'readReferences' | 'writeReferences'>,
  onState: (state: ReferenceState) => void
): ReferenceStore {
  let state: ReferenceState = { file: emptyReferences, error: '', save: 'saved', conflict: false }
  const set = (change: Partial<ReferenceState>): void => {
    state = { ...state, ...change }
    onState(state)
  }
  // The time of the file on disk and whether the page's file differs from it; a write reads them
  // when it runs, so it saves the latest and an older write never lands after it.
  const disk = { mtime: null as number | null, unsaved: false }
  const saver: Saver = createSaver((e) => {
    if (e === null) return void setTimeout(() => !saver.pending() && set({ save: 'saved' }))
    set({ save: 'failed', conflict: state.conflict || errorText(e).includes('changed on disk') })
  })

  const write = async (): Promise<void> => {
    if (!disk.unsaved) return
    disk.unsaved = false
    try {
      disk.mtime = await api.writeReferences(state.file, disk.mtime)
    } catch (e) {
      disk.unsaved = true
      throw e
    }
  }

  return {
    change(update, now = true) {
      if (state.error) return
      disk.unsaved = true
      set({ file: update(state.file), save: 'saving' })
      saver.edit(write)
      if (now) void saver.flush()
    },
    async load(opened) {
      saver.discard()
      disk.unsaved = false
      try {
        const read = await api.readReferences()
        const file = read.file ?? emptyReferences
        disk.mtime = read.mtime
        set({ file: opened ? pruneLinks(file, opened) : file, error: '' })
      } catch (e) {
        disk.mtime = null
        set({ file: emptyReferences, error: errorText(e) })
      }
      set({ conflict: false, save: 'saved' })
    },
    keepMine() {
      set({ conflict: false })
      // In place of the change that failed, which would stay pending after this write.
      saver.edit(async () => {
        // Over the other program's file, unless it is one this version cannot read.
        disk.mtime = (await api.readReferences()).mtime
        await write()
      })
      void saver.flush()
    },
    pending: () => saver.pending() || disk.unsaved,
    flush: saver.flush,
    discard() {
      saver.discard()
      disk.unsaved = false
    }
  }
}
