// The `dom` project's page: the app's stylesheet (its fonts and the compile's page rules), with the
// fonts loaded before a test measures text.
import '../../src/renderer/src/assets/main.css'

await Promise.all(
  ['16px "Noto Nastaliq Urdu"', '16px "Lora Variable"', 'italic 16px "Lora Variable"'].map((font) =>
    document.fonts.load(font, 'aب')
  )
)
