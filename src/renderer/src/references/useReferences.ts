import { useMemo, useState } from 'react'
import { pruneLinks, type ReferenceFile } from '../../../shared/references'
import type { SceneInfo } from '../../../shared/types'
import {
  createReferenceStore,
  emptyReferences,
  type ReferenceState,
  type ReferenceStore
} from './store'

export interface References extends Omit<ReferenceState, 'file'>, Omit<ReferenceStore, 'change'> {
  // Only the live links: a deleted scene's links are kept in the file but not shown or counted.
  file: ReferenceFile
  // A change of `update`, on the file with its dormant links. A name is saved after a pause in
  // typing, anything else at once. Nothing changes until the book's scenes are known.
  change: ReferenceStore['change']
}

// The open book's references (store.ts). `scenes`: the outline as the editor has it, which decides
// the live links.
export function useReferences(scenes: Record<number, SceneInfo[]> | undefined): References {
  const [state, setState] = useState<ReferenceState>({
    file: emptyReferences,
    error: '',
    save: 'saved',
    conflict: false
  })
  const [store] = useState(() => createReferenceStore(window.api.book, setState))
  const live = useMemo(
    () => (scenes ? pruneLinks(state.file, scenes) : state.file),
    [state.file, scenes]
  )
  return {
    ...store,
    ...state,
    file: live,
    change: (update, now) => {
      if (scenes) store.change(update, now)
    }
  }
}
