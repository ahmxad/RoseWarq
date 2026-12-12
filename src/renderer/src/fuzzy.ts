// How well `query` matches `text`: null unless every letter of the query appears in order.
// Letters in a row and at a word start score more; a shorter text wins a tie.
export function fuzzyScore(query: string, text: string): number | null {
  const wanted = query.toLocaleLowerCase().replace(/\s+/gu, '')
  const hay = text.toLocaleLowerCase()
  let score = 0
  let from = 0
  let previous = -2
  for (const letter of wanted) {
    const at = hay.indexOf(letter, from)
    if (at === -1) return null
    score += 1
    if (at === previous + letter.length) score += 3
    if (at === 0 || /[\s\p{P}]/u.test(hay[at - 1])) score += 2
    previous = at
    from = at + letter.length
  }
  return score - hay.length / 1000
}
