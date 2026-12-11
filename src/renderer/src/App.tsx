import { useState } from 'react'
import languages from '../../shared/languages.json'
import Editor from './editor/Editor'

const fontOf = (code: string): string => languages.find((l) => l.code === code)!.font

// Urdu has one bundled font, so only the English font can be switched.
const englishFonts: string[] = [fontOf('en'), fontOf('ur')]

function App(): React.JSX.Element {
  const [englishFont, setEnglishFont] = useState<string>(fontOf('en'))
  const style = {
    '--font-ur': `'${fontOf('ur')}'`,
    '--font-en': `'${englishFont}'`
  } as React.CSSProperties

  return (
    <main className="mx-auto max-w-3xl p-6" style={style}>
      <label className="mb-3 block text-sm">
        English font{' '}
        <select
          className="rounded border px-2 py-1"
          value={englishFont}
          onChange={(e) => setEnglishFont(e.target.value)}
        >
          {englishFonts.map((font) => (
            <option key={font} value={font}>
              {font.replace(' Variable', '')}
            </option>
          ))}
        </select>
      </label>
      {/* The book language becomes a book setting in M3. */}
      <Editor bookLang="ur" />
    </main>
  )
}

export default App
