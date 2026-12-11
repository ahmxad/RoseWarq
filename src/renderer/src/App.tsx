import Editor from './editor/Editor'

function App(): React.JSX.Element {
  return (
    <main className="mx-auto max-w-3xl p-6">
      {/* The book language becomes a book setting in M3. */}
      <Editor bookLang="ur" />
    </main>
  )
}

export default App
