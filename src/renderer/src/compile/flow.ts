// Splits a part's text into page-sized pieces, the way it will print: blocks go into a box the
// size of the page's text area one at a time, and the block that overflows is cut at the start of
// its first line that does not fit. Lines run in logical (typing) order, so a binary search over
// characters finds that line in mixed Urdu and English text too. Range.extractContents copies the
// cut elements with their dir, lang, list and marks. Needs a laid-out page with its fonts loaded.

// A heading stays with the text after it.
const KEEP = /^(H[1-6]|HEADER)$/
const BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, header'
// Layout rounding.
const EPS = 0.5

type Place = { text: Text; offset: number } | { before: Element }

interface Char {
  text: Text
  offset: number
}

// The visible characters of `node`, in logical order. Spaces are left out: a line never starts
// with one, and collapsed spaces have no box.
function chars(node: Element): Char[] {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  const found: Char[] = []
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    const data = text.data
    for (let offset = 0; offset < data.length; offset++) {
      const code = data.charCodeAt(offset)
      // Not the second half of a surrogate pair, nor a space.
      if ((code < 0xdc00 || code > 0xdfff) && !/\s/.test(data[offset])) {
        found.push({ text, offset })
      }
    }
  }
  return found
}

const range = document.createRange()

// The middle of a character's box, and the height of the line it is on.
function measure({ text, offset }: Char): { middle: number; line: number } {
  range.setStart(text, offset)
  range.setEnd(text, Math.min(offset + 1, text.data.length))
  const box = range.getBoundingClientRect()
  const line = parseFloat(getComputedStyle(text.parentElement!).lineHeight)
  return { middle: (box.top + box.bottom) / 2, line: Number.isFinite(line) ? line : box.height }
}

const sameLine = (a: Char, b: Char): boolean => {
  const first = measure(a)
  return Math.abs(first.middle - measure(b).middle) < first.line / 2
}

// The first character on the same line as cs[k].
function lineStart(cs: Char[], k: number): number {
  while (k > 0 && sameLine(cs[k], cs[k - 1])) k--
  return k
}

const contains = (element: Element, char: Char): boolean => element.contains(char.text)

// True when `char` is the first visible character of `element`.
function startsWith(element: Element, char: Char): boolean {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    const offset = text.data.search(/\S/)
    if (offset >= 0) return text === char.text && offset === char.offset
  }
  return false
}

// Where to cut `node`, whose end is past `limit`: null when none of it fits, 'fits' when all its
// lines do (only padding or a margin overflows).
function cutPlace(node: Element, limit: number): Place | null | 'fits' {
  const cs = chars(node)
  const over = (k: number): boolean => {
    const { middle, line } = measure(cs[k])
    return middle + line / 2 > limit + EPS
  }
  let low = 0
  let high = cs.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (over(mid)) high = mid
    else low = mid + 1
  }
  if (low === cs.length) return 'fits'
  let k = lineStart(cs, low)
  if (k === 0) return null

  // The block the cut is in keeps at least two lines on each page.
  const block = cs[k].text.parentElement!.closest(BLOCK) ?? node
  let first = k
  while (first > 0 && contains(block, cs[first - 1])) first--
  let last = k
  while (last + 1 < cs.length && contains(block, cs[last + 1])) last++
  if (first < k && sameLine(cs[last], cs[k])) k = lineStart(cs, k - 1)
  if (first < k && sameLine(cs[first], cs[k - 1])) k = first
  if (k === 0) return null
  if (k > first) return { text: cs[k].text, offset: cs[k].offset }

  // The cut is before a whole block: before the outermost element that starts there, so no
  // empty list item or quote is left behind.
  let whole: Element = block
  while (whole.parentElement !== node && startsWith(whole.parentElement!, cs[k])) {
    whole = whole.parentElement!
  }
  return whole === node ? null : { before: whole }
}

// Cuts `node` at `place`; `node` keeps the first part and the rest is returned. Elements cut in
// two are marked: `data-split` on the first part (a justified line is still justified),
// `data-cont` on the rest (no indent, no second bullet), and ordered lists count on.
function cut(node: Element, place: Place): Element {
  const inner = 'before' in place ? place.before.parentElement! : place.text.parentElement!
  const path: Element[] = []
  for (
    let element: Element | null = inner;
    element && node.contains(element);
    element = element.parentElement
  ) {
    path.unshift(element)
  }
  const at = document.createRange()
  if ('before' in place) at.setStartBefore(place.before)
  else at.setStart(place.text, place.offset)
  at.setEndAfter(node)
  const rest = at.extractContents().firstElementChild!

  let copy: Element | null = rest
  path.forEach((original, depth) => {
    if (!copy) return
    original.setAttribute('data-split', '')
    copy.setAttribute('data-cont', '')
    if (original.tagName === 'OL') {
      const start = Number(original.getAttribute('start') ?? 1)
      const items = original.querySelectorAll(':scope > li').length
      // An item cut in two goes on without its number, so the next item keeps its own.
      const itemCut = path[depth + 1]?.tagName === 'LI'
      copy.setAttribute('start', String(start + items - (itemCut ? 1 : 0)))
    }
    copy = copy.firstElementChild
  })
  return rest
}

export interface Flowed {
  // One text area per page, each filled to its height.
  boxes: HTMLElement[]
  // Pages with something taller than the page, which overflows it.
  tall: number[]
}

// Fills boxes from `newBox` (each an empty, laid-out text area) with `nodes`, in order.
export function flow(nodes: Element[], newBox: () => HTMLElement): Flowed {
  const boxes = [newBox()]
  const tall: number[] = []
  let box = boxes[0]
  let limit = box.getBoundingClientRect().bottom
  const next = (): void => {
    box = newBox()
    boxes.push(box)
    limit = box.getBoundingClientRect().bottom
  }
  const queue = [...nodes]
  while (queue.length) {
    const node = queue.shift()!
    box.append(node)
    if (node.getBoundingClientRect().bottom <= limit + EPS) continue
    const place = KEEP.test(node.tagName) ? null : cutPlace(node, limit)
    if (place === 'fits') continue
    if (place) {
      queue.unshift(cut(node, place))
    } else if (box.childElementCount > 1) {
      node.remove()
      queue.unshift(node)
      // A heading left last on the page goes with the text after it.
      while (box.childElementCount > 1 && KEEP.test(box.lastElementChild!.tagName)) {
        const heading = box.lastElementChild!
        heading.remove()
        queue.unshift(heading)
      }
    } else {
      tall.push(boxes.length - 1)
    }
    next()
  }
  return { boxes, tall }
}
