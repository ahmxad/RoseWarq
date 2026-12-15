// Usage: node scripts/make-test-book.mjs <new folder> [words] [chapters] [scenes per chapter]
// Writes a book of mixed Urdu/English words, by default about 50,000 in 20 chapters without
// scenes, for measuring.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sample = `## ایک عنوان

یہ ایک چھوٹا سا گاؤں تھا، جہاں لوگ صبح سویرے اٹھتے اور اپنے کھیتوں کی طرف چل پڑتے تھے۔ شام کو سب **برگد** کے نیچے بیٹھ کر دن بھر کی باتیں کرتے اور *پرانی کہانیاں* سناتے۔

<!-- rw lang=en dir=ltr -->
The village was small, and everyone knew the way to the river. In the **evening** they sat under the old tree and told *stories* until the lamps were lit.

بچے گلیوں میں دوڑتے رہتے اور عورتیں تندور پر روٹیاں لگاتیں۔ دور سے ریل کی سیٹی سنائی دیتی تو سب ایک لمحے کے لیے رک جاتے۔

- پہلی بات
- دوسری بات
`
const WORDS = Number(process.argv[3] ?? 50_000)
const CHAPTERS = Number(process.argv[4] ?? 20)
const SCENES = Number(process.argv[5] ?? 0)

const folder = process.argv[2]
if (!folder) throw new Error('Give a folder for the new book')

const segmenter = new Intl.Segmenter('ur', { granularity: 'word' })
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const words = (text) =>
  [...segmenter.segment(text.replace(/<!--[\s\S]*?-->/g, ' '))].filter((part) => part.isWordLike)
    .length
const repeats = Math.max(1, Math.round(WORDS / CHAPTERS / words(sample)))

mkdirSync(join(folder, 'chapters'), { recursive: true })
const chapters = Array.from({ length: CHAPTERS }, (_, i) => i + 1)
for (const id of chapters) {
  const front = `---\ntitle: "باب ${id}"\nlang: ur\ndir: rtl\n---\n\n`
  const body = Array(repeats).fill(sample).join('\n')
  // Each scene gets an even share of the chapter's text (docs/adr/0003 marker lines).
  const per = Math.max(1, Math.floor(repeats / SCENES))
  const scened = Array.from({ length: SCENES }, (_, s) => {
    const marker = `<!-- rw scene id=c${id}s${s + 1} title="منظر ${s + 1}" -->`
    return `${marker}\n\n${Array(per).fill(sample).join('\n')}`
  }).join('\n\n')
  const text = front + (SCENES ? scened : body)
  writeFileSync(join(folder, 'chapters', `${String(id).padStart(4, '0')}.md`), text, { flag: 'wx' })
}
const book = {
  formatVersion: SCENES ? 2 : 1,
  title: 'Test book',
  lang: 'ur',
  dir: 'rtl',
  font: 'Lora Variable'
}
writeFileSync(join(folder, 'book.json'), JSON.stringify({ ...book, chapters }, null, 2) + '\n', {
  flag: 'wx'
})
console.log(`${folder}: ${CHAPTERS * repeats * words(sample)} words in ${CHAPTERS} chapters`)
