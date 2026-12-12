// Words written since the book was opened: for each chapter changed, its count now minus its count
// when first seen. Text typed and deleted again adds nothing.
export type Session = Map<number, { first: number; now: number }>

// The chapter now has `count` words; the first count seen for it is its start.
export function record(session: Session, id: number, count: number, before = count): void {
  const seen = session.get(id) ?? { first: before, now: count }
  seen.now = count
  session.set(id, seen)
}

export function net(session: Session): number {
  let change = 0
  for (const { first, now } of session.values()) change += now - first
  return change
}

// Progress toward a goal of `goal` words: whole percent (at most 100) and words still to write.
export const progress = (written: number, goal: number): { percent: number; left: number } => ({
  percent: goal > 0 ? Math.min(100, Math.max(0, Math.floor((written / goal) * 100))) : 0,
  left: Math.max(0, goal - written)
})
