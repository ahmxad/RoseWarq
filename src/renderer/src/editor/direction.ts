import languages from '../../../shared/languages.json'

export type Dir = 'ltr' | 'rtl'

// Digits, punctuation and tatweel are not strong, so they never decide a direction.
export function firstStrongDir(text: string): Dir | null {
  const letter = /(?!ـ)\p{L}/u.exec(text)
  if (!letter) return null
  return /\p{Script=Arabic}/u.test(letter[0]) ? 'rtl' : 'ltr'
}

// The book language if it is written that way, otherwise the first language that is.
export function langFor(dir: Dir, bookLang: string): string {
  const book = languages.find((l) => l.code === bookLang && l.dir === dir)
  return (book ?? languages.find((l) => l.dir === dir))?.code ?? bookLang
}
