const DELAY = 1000
// Typing without a pause still saves this often.
const LIMIT = 10_000

export interface Saver {
  // Queues a task after earlier writes. Resolves to false if it failed.
  run: (task: () => Promise<void>) => Promise<boolean>
  // Writes the unsaved change now. After a failure it stays unsaved.
  flush: () => Promise<boolean>
  edit: (save: () => Promise<void>) => void
  pending: () => boolean
  discard: () => void
}

// Autosave. Every write goes through one queue, so writes land in the order they were made.
export function createSaver(onResult: (error: unknown) => void): Saver {
  let queue = Promise.resolve(true)
  let queued = 0
  // The latest unsaved change.
  let change: (() => Promise<void>) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let since = 0

  const run = (task: () => Promise<void>): Promise<boolean> => {
    queued++
    queue = queue.then(async () => {
      try {
        await task()
        onResult(null)
        return true
      } catch (error) {
        onResult(error)
        return false
      } finally {
        queued--
      }
    })
    return queue
  }

  const flush = (): Promise<boolean> => {
    clearTimeout(timer)
    return run(async () => {
      const save = change
      if (!save) return
      await save()
      if (change === save) {
        change = null
        since = 0
      }
    })
  }

  return {
    run,
    flush,
    edit(save) {
      // A new function each time, so an edit made while the same `save` runs is not taken as saved.
      change = () => save()
      since ||= Date.now()
      clearTimeout(timer)
      timer = setTimeout(flush, Math.min(DELAY, since + LIMIT - Date.now()))
    },
    pending: () => change !== null || queued > 0,
    discard() {
      clearTimeout(timer)
      change = null
    }
  }
}
