import { useMemo, useRef, useState } from 'react'
import { pruneLinks, type ReferenceFile } from '../../../shared/references'
import type { SceneInfo } from '../../../shared/types'
import { createSaver, type Saver } from '../book/saver'
import { errorText } from '../errors'

const empty: ReferenceFile = { formatVersion: 1, references: [] }

export interface References {
  // Only the live links: a deleted scene's links are kept in the file but not shown or counted.
  file: ReferenceFile
  // Why the file could not be read; it is then never written.
  error: string
  save: 'saved' | 'saving' | 'failed'
  // Another program changed the file since it was read.
  conflict: boolean
  // A change of `update`, on the file with its dormant links. A name is saved after a pause in
  // typing, anything else at once.
  change: (update: (file: ReferenceFile) => ReferenceFile, now?: boolean) => void
  // Reads the open book's references; what was not saved is dropped. Given the book's scenes (as
  // it opens, when no Undo can bring a scene back), dormant links are dropped too, at the next save.
  load: (scenes?: Record<number, SceneInfo[]>) => Promise<void>
  keepMine: () => void
  pending: () => boolean
  // Saves now; false if that failed (the change stays unsaved).
  flush: () => Promise<boolean>
  // Lets the unsaved change go.
  discard: () => void
}

// The open book's references (docs/adr/0004), saved in their own queue like planning. `scenes`:
// the outline as the editor has it, which decides the live links.
export function useReferences(scenes: Record<number, SceneInfo[]> | undefined): References {
  const [file, setFile] = useState(empty)
  const live = useMemo(() => (scenes ? pruneLinks(file, scenes) : file), [file, scenes])
  const [error, setError] = useState('')
  const [save, setSave] = useState<References['save']>('saved')
  const [conflict, setConflict] = useState(false)
  // The latest file, the time of the file on disk, and whether they differ; a write reads them
  // when it runs, so it saves the latest and an older write never lands after it.
  const disk = useRef({ file: empty, mtime: null as number | null, unsaved: false }).current
  const [saver] = useState(() => {
    const created: Saver = createSaver((e) => {
      if (e === null) return void setTimeout(() => !created.pending() && setSave('saved'))
      setSave('failed')
      if (errorText(e).includes('changed on disk')) setConflict(true)
    })
    return created
  })

  const write = async (): Promise<void> => {
    if (!disk.unsaved) return
    disk.unsaved = false
    try {
      disk.mtime = await window.api.book.writeReferences(disk.file, disk.mtime)
    } catch (e) {
      disk.unsaved = true
      throw e
    }
  }

  return {
    file: live,
    error,
    save,
    conflict,
    change(update, now = true) {
      if (error || !scenes) return
      disk.file = update(disk.file)
      disk.unsaved = true
      setFile(disk.file)
      setSave('saving')
      if (now) void saver.run(write)
      else saver.edit(write)
    },
    async load(opened) {
      saver.discard()
      disk.unsaved = false
      try {
        const read = await window.api.book.readReferences()
        disk.file = read.file ?? empty
        if (opened) disk.file = pruneLinks(disk.file, opened)
        disk.mtime = read.mtime
        setError('')
      } catch (e) {
        disk.file = empty
        disk.mtime = null
        setError(errorText(e))
      }
      setFile(disk.file)
      setConflict(false)
      setSave('saved')
    },
    keepMine() {
      setConflict(false)
      void saver.run(async () => {
        // Over the other program's file, unless it is one this version cannot read.
        disk.mtime = (await window.api.book.readReferences()).mtime
        await write()
      })
    },
    pending: () => saver.pending() || disk.unsaved,
    flush: () => saver.run(write),
    discard() {
      saver.discard()
      disk.unsaved = false
    }
  }
}
