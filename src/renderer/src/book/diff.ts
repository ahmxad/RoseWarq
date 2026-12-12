// Line diff for comparing a snapshot with the chapter. Lines are compared exactly: no folding of
// ZWNJ, harakat or letter forms, so every change the writer made shows.
export interface DiffLine {
  kind: 'same' | 'add' | 'remove'
  text: string
}

// Beyond these a comparison could take seconds and tens of MB, so none is made.
export const DIFF_LIMITS = { lines: 20_000, edits: 2_000 }

const same = (text: string): DiffLine => ({ kind: 'same', text })

// From `before` to `after`, in order; null when they are too long or too different to compare.
export function diffLines(before: string, after: string, limits = DIFF_LIMITS): DiffLine[] | null {
  const a = before.split('\n')
  const b = after.split('\n')
  if (a.length + b.length > limits.lines) return null
  // Most edits touch a few places, so the common start and end are cut off first.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const middle = myers(a.slice(start, endA), b.slice(start, endB), limits.edits)
  if (!middle) return null
  return [...a.slice(0, start).map(same), ...middle, ...a.slice(endA).map(same)]
}

// Myers (1986), "An O(ND) difference algorithm": time O((N+M)·D), memory O(D²) for the trace.
function myers(a: string[], b: string[], max: number): DiffLine[] | null {
  const n = a.length
  const m = b.length
  const off = max + 1
  // v[k + off]: the furthest x reached on diagonal k = x - y.
  const v = new Int32Array(2 * max + 3)
  // Before each round d, the part of v that round can read: k from -d-1 to d+1.
  const trace: Int32Array[] = []
  v[off + 1] = 0
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])
          ? v[off + k + 1]
          : v[off + k - 1] + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) {
        x++
        y++
      }
      v[off + k] = x
      if (x >= n && y >= m) return backtrack(a, b, trace)
    }
  }
  return null
}

function backtrack(a: string[], b: string[], trace: Int32Array[]): DiffLine[] {
  const out: DiffLine[] = []
  let x = a.length
  let y = b.length
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]
    const at = (k: number): number => v[k + d + 1]
    const k = x - y
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1
    const prevX = at(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      x--
      y--
      out.push(same(a[x]))
    }
    if (d > 0) {
      if (x === prevX) out.push({ kind: 'add', text: b[--y] })
      else out.push({ kind: 'remove', text: a[--x] })
    }
  }
  return out.reverse()
}
