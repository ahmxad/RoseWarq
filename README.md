<p align="center">
  <img src="build/icon.png" alt="RoseWarq logo" width="128" height="128" />
</p>

<h1 align="center">RoseWarq</h1>

<p align="center">A quiet place to write books in Urdu and English.</p>

<p align="center">
  <a href="https://ahmxad.github.io/RoseWarq/">Website</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/ahmxad/RoseWarq/releases/latest">Download</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/ahmxad/RoseWarq/issues">Report an Issue</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey" alt="Cross-platform" />
  <img src="https://img.shields.io/badge/Language-English%20%7C%20Urdu-blue" alt="Languages" />
  <img src="https://img.shields.io/badge/License-Apache%202.0-green" alt="Apache 2.0 License" />
  <img src="https://img.shields.io/badge/Status-Beta-orange" alt="Beta" />
</p>

RoseWarq is a free writing app for books and novels. Urdu is set in beautiful Nastaliq, and you
can mix Urdu and English in the same book. It works completely offline: your writing never leaves
your computer.

## Screenshots

<p align="center">
  <img src="docs/screenshots/welcome.png" alt="The welcome screen, with a new book form and an Urdu and English font preview" width="49%" />
  <img src="docs/screenshots/editor.png" alt="The editor with an Urdu Nastaliq heading above an English line" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/corkboard.png" alt="The corkboard with a card for each chapter, its summary, status and word count" width="49%" />
  <img src="docs/screenshots/compile-studio.png" alt="The Compile Studio previewing a printed page before export to PDF, DOCX or EPUB" width="49%" />
</p>

## What you can do

- Write in Urdu (Nastaliq) and English, even in the same paragraph or chapter
- Organize your book into chapters, and rename or reorder them any time
- Your work saves itself as you type
- Search the whole book
- Export to PDF, Word (DOCX) or EPUB for e-readers
- Choose a Paper, Sepia, Midnight or Blush theme, and use focus mode to hide everything but your text
- Use the app in English or Urdu

## Download

Get the latest version from the
[Releases page](https://github.com/ahmxad/RoseWarq/releases/latest) and pick the file for your
computer:

| Computer             | File                     |
| -------------------- | ------------------------ |
| Windows              | `…-setup.exe`            |
| Mac with Apple chip  | `…-arm64.dmg`            |
| Mac with Intel chip  | `…-x64.dmg`              |
| Linux                | `.AppImage` or `.deb`    |

### The first time you open it

RoseWarq is free and made by volunteers, so it is not registered with Microsoft or Apple. Your
computer may warn you the first time. This is normal.

- **Windows:** if you see "Windows protected your PC", click **More info**, then **Run anyway**.
- **Mac:** drag RoseWarq into Applications and open it. When macOS stops it, open **System
  Settings → Privacy & Security**, scroll down and click **Open Anyway**. If macOS says the app is
  damaged, open Terminal and run:
  `xattr -d com.apple.quarantine /Applications/RoseWarq.app`
- **Linux:** for the AppImage, right-click it, open **Properties** and allow it to run as a
  program. Or double-click the `.deb` to install it.

## Where your books are kept

Each book is a normal folder on your computer, with the book's title as its name. You choose
where it goes, such as your Documents folder. Inside it, every chapter is a plain text file. To
back up a book, copy its folder.

## Feedback

Found a problem or have an idea? Tell us on the
[Issues page](https://github.com/ahmxad/RoseWarq/issues).

## License

RoseWarq is free and open source under the [Apache License 2.0](LICENSE). It uses the Noto
Nastaliq Urdu and Lora fonts, under the SIL Open Font License.
