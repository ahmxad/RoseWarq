// Planning for each chapter: a synopsis and a status the writer sets on the corkboard. Kept in
// .rosewarq/planning.json by chapter id, never in the chapter files, so counts, search, exports and
// snapshots never see it. A chapter with no entry has no synopsis and no status.
export const statuses = ['planned', 'writing', 'revising', 'done'] as const
export type ChapterStatus = (typeof statuses)[number]

export interface ChapterPlan {
  synopsis: string
  // null: the writer has not chosen one.
  status: ChapterStatus | null
}

// What the corkboard reads: the plans of the book's chapters that have one, and the file's time
// (null: no file yet).
export interface PlanFile {
  plans: Record<number, ChapterPlan>
  mtime: number | null
}

// Room for a long summary; only a limit on what the page may send.
export const SYNOPSIS_MAX = 20_000

export const noPlan: ChapterPlan = { synopsis: '', status: null }

const isStatus = (value: unknown): value is ChapterStatus =>
  statuses.some((status) => status === value)

// One chapter's entry as read from the file: a field another program got wrong gives its default.
export function planOf(raw: unknown): ChapterPlan {
  const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    synopsis: typeof value.synopsis === 'string' ? value.synopsis.slice(0, SYNOPSIS_MAX) : '',
    status: isStatus(value.status) ? value.status : null
  }
}

// A plan from the page, checked whole: a bad one is refused rather than repaired.
export function isPlan(value: unknown): value is ChapterPlan {
  if (typeof value !== 'object' || value === null) return false
  const { synopsis, status } = value as Record<string, unknown>
  return (
    typeof synopsis === 'string' &&
    synopsis.length <= SYNOPSIS_MAX &&
    (status === null || isStatus(status))
  )
}

// The entry as written: empty fields are left out.
export const planEntry = ({ synopsis, status }: ChapterPlan): Record<string, string> => ({
  ...(synopsis ? { synopsis } : {}),
  ...(status ? { status } : {})
})

// The raw entries of planning.json by id. Throws if the file is not one this version can write
// back, so a damaged or newer file is never overwritten.
export function planEntries(text: string): Record<string, unknown> {
  let file: Record<string, unknown> | null
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new Error(`.rosewarq/planning.json is not valid JSON: ${(error as Error).message}`, {
      cause: error
    })
  }
  if (typeof file !== 'object' || file === null || file.formatVersion !== 1) {
    throw new Error('.rosewarq/planning.json has a missing or unknown "formatVersion"')
  }
  const { chapters } = file
  if (typeof chapters !== 'object' || chapters === null || Array.isArray(chapters)) {
    throw new Error('.rosewarq/planning.json has a missing or wrong "chapters"')
  }
  return chapters as Record<string, unknown>
}
