// Where a dragged card lands on the corkboard. Pure, so both reading directions are tested.

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

// The place in book order (0 to the number of cards) a card dropped at x, y goes before. `boxes`
// are the cards in book order. The row nearest y decides, then the half of the card the pointer is
// on: in a right-to-left layout a card's right half comes first.
export function dropIndex(boxes: Box[], x: number, y: number, rtl: boolean): number {
  if (!boxes.length) return 0
  // Rows in book order; the cards of a row share their top.
  const rows: number[][] = []
  boxes.forEach((box, index) => {
    const row = rows[rows.length - 1]
    if (row && boxes[row[0]].top === box.top) row.push(index)
    else rows.push([index])
  })
  const middle = (index: number): number => boxes[index].top + boxes[index].height / 2
  const row = rows.reduce((best, candidate) =>
    Math.abs(middle(candidate[0]) - y) < Math.abs(middle(best[0]) - y) ? candidate : best
  )
  for (const index of row) {
    const center = boxes[index].left + boxes[index].width / 2
    if (rtl ? x > center : x < center) return index
  }
  return row[row.length - 1] + 1
}

// `order` with the item at `from` put before the item that was at `to` (or last).
export function moved<T>(order: T[], from: number, to: number): T[] {
  const next = order.filter((_, index) => index !== from)
  next.splice(to > from ? to - 1 : to, 0, order[from])
  return next
}
