// Temporary font check page for M1; the editor replaces it in M2.
function App(): React.JSX.Element {
  return (
    <main className="p-6 text-xl leading-loose" style={{ fontFamily: "'Noto Nastaliq Urdu'" }}>
      <p lang="ur" dir="rtl">
        تمام انسان آزاد اور حقوق و عزت کے اعتبار سے برابر پیدا ہوئے ہیں۔ ۱۲۳
      </p>
      <p lang="en" dir="ltr">
        All human beings are born free and equal in dignity and rights. 123
      </p>
    </main>
  )
}

export default App
