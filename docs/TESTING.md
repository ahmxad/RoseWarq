# Testing RoseWarq

The aim is that a regression, a lost chapter, a security hole, a broken export or a
platform-only failure cannot reach a release unnoticed. The writer's files come first.

## Layers

| Layer | Where | Runner | What it proves |
|---|---|---|---|
| Unit | `src/**/*.test.ts`, next to the code | Vitest `unit` | Pure logic: direction, word count, search folding, Markdown, front matter, settings, autosave queue. Includes the original `bookFiles.test.ts` (real temp folders). |
| Integration | `tests/integration/` | Vitest `integration` | Main-process modules on real temp folders and a real SQLite index, through their IPC handlers: book lifecycle, atomic saves under injected disk failures, settings files, search index, export writes. |
| Contract | `tests/contract/` | Vitest `contract` | Promises that must not change by accident: `book.json` v1, chapter files and the `<!-- rw lang=xx dir=… -->` marker (a golden book compared byte for byte), the preload API equal to main's IPC handlers, DOCX and EPUB contents. |
| Security | `tests/security/` | Vitest `security` | Hostile paths and symlinks, hostile IPC arguments, odd Unicode and malformed files, and the config lines (fuses, CSP, sandbox) that must stay. |
| E2E | `e2e/*.spec.ts` | Playwright (Electron) | The real app, built to `out/`, driven by keyboard and mouse with its own profile: writing in Urdu and English, saving, restart, chapters, search, settings, focus mode, PDF/DOCX/EPUB export, layout at common sizes. |
| E2E tags | `@smoke`, `@security`, `@a11y` | Playwright `--grep` | Smoke: launch, write, save, reopen. Security: sandbox, isolation, no Node, CSP, no navigation or network. A11y: axe-core (WCAG 2.2 AA tags) and keyboard focus. |
| Stress | `tests/stress/` | Vitest `stress` | 200,000-word and 300-chapter books, 200 quick saves, 50 book switches. Prints timings, no limits. |
| Performance | `e2e/perf.spec.ts`, `scripts/measure.sh` | Playwright `perf`, shell | App timings on the 50,000-word book; installer size and memory (PSS). Reported, not judged. |

Shared helpers live in `tests/support/`:
`tempDir()` (a folder removed when the test ends, also on failure), `fakeElectron()` (stands in
for `electron` so main code runs in Vitest), `createTestBook()` and the `urdu`, `english`, `mixed`
samples, and `docxParagraphs()`, `epubFiles()`, `pdfFacts()` for reading exports back. Big books
come from `scripts/make-test-book.mjs <folder> [words] [chapters]`, never from committed files.

Rules for new tests:
- Behaviour, not implementation: check the file on disk, the text on screen, the bytes exported.
- Real files, real SQLite, real TipTap. Mock only what a test cannot drive: OS dialogs (E2E
  replaces `dialog.showOpenDialog`/`showSaveDialog` in the main process for that run; the app has no
  test switch) and, in the atomic-save test, one failing disk step.
- No sleeps to wait for a save: wait for the chapter file to contain the text (`savedChapter()`)
  or for an element. The one exception proves that a navigation does *not* happen.
- Every test gets its own temp folders and app profile; never a real userData or book folder.
- A confirmed bug gets a test that fails before the fix, in the fix's own commit.

## Commands

| Command | Runs | Needs a build |
|---|---|---|
| `npm test` | unit + integration + contract + security (about 10 s) | no |
| `npm run test:unit` / `test:integration` / `test:contract` | one Vitest group | no |
| `npm run test:coverage` | `npm test` with V8 coverage → `coverage/` (text, HTML, LCOV); fails under the thresholds | no |
| `npm run test:e2e` | every E2E test except performance (about 2 min) | builds `out/` |
| `npm run test:smoke` | E2E `@smoke` only | builds `out/` |
| `npm run test:security` | Vitest security + E2E `@security` | builds `out/` |
| `npm run test:accessibility` | E2E `@a11y` | builds `out/` |
| `npm run test:performance` | app timings on a generated 50k-word book | builds `out/` |
| `npm run test:stress` | the stress suite (about 15 s) | no |
| `npm run test:ci` | `test:coverage`, then `test:e2e` | builds `out/` |
| `npm run verify` | format check, typecheck, lint, `npm test` | no |
| `npm run build:linux && RUNS=3 scripts/measure.sh [book]` | installer size, memory (median of 3) | builds installers |

Sanity check after changing one subsystem: `npm test -- direction` (or `markdown`, `searchText`,
`saver`, `export`): Vitest runs only files whose path contains the word.

On Linux without a desktop, prefix E2E commands with `xvfb-run -a`. On Ubuntu 24.04 Electron's
sandbox also needs `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`.

### Where each suite runs

| | Local | CI (each PR and push to main) | Nightly | Release (tag `v*`) |
|---|---|---|---|---|
| format, typecheck, lint | `verify` | `quality` | | yes |
| Vitest unit…security | `npm test` | `test` on Linux, Windows, macOS; coverage on Linux | | 3 OSes |
| npm audit | | `security` (high and above), dependency review on PRs | `audit` (any level) | |
| E2E | `test:e2e` | `e2e`, Linux | `e2e`, 3 OSes | |
| Smoke | `test:smoke` | `smoke`, Windows and macOS | (in E2E) | 3 OSes |
| Packaged app | `scripts/check-package.sh` | `package`, Linux unpacked | `package`, all installers | all installers + Linux launch check |
| EPUBCheck 5.4.0 | by hand | | `epubcheck` | |
| Stress, performance, memory | on demand | | `stress`, `performance` | |

### Required checks (set by hand)

A workflow file cannot set branch protection. In GitHub, Settings → Branches → a rule for `main`:
require a pull request, require status checks to pass and the branch to be up to date, and select
`quality`, `test (ubuntu-latest)`, `test (windows-latest)`, `test (macos-latest)`, `security`,
`e2e`, `smoke (windows-latest)`, `smoke (macos-latest)` and `package`. The checks appear in the list
after the CI workflow has run once. Turn on Dependabot alerts and the dependency graph
(Settings → Code security) too: dependency review needs it.

## Risk → test map

| Risk | Covered by |
|---|---|
| Wrong paragraph direction or language | `direction.test.ts`; E2E `manuscript.spec.ts` (typing Urdu, Enter, English line, override) |
| Mixed RTL/LTR text lost on save | `markdown.test.ts` round trips; `book-format.test.ts` golden book byte for byte |
| ZWNJ, harakat, Arabic/Urdu letter variants | `searchText.test.ts`; `search.test.ts`; E2E `search.spec.ts` |
| Lost keystrokes (autosave, chapter switch, close) | `saver.test.ts`; E2E `persistence.spec.ts` (close right after typing), `chapters.spec.ts` |
| Half-written or overwritten files | `atomic-save.test.ts` (write, sync, rename failures); stale-mtime conflict in `book-lifecycle.test.ts` |
| Path traversal, symlinks, odd names | `security/paths.test.ts`, `bookFiles.test.ts`, `ipc-input.test.ts` |
| Malformed `book.json`, chapters, settings | `book-format.test.ts`, `book-lifecycle.test.ts`, `settings.test.ts`, `documents.test.ts` (never rewritten) |
| Stale or broken search index | `search.test.ts` (changed, removed, unreadable chapters; deleted and garbage index files) |
| Broken exports | `exports.test.ts` (DOCX XML, EPUB package); E2E `export.spec.ts` (PDF, DOCX, EPUB from the app); nightly EPUBCheck |
| Renderer reaching Node or arbitrary IPC | `preload-ipc.test.ts`, `packaging-config.test.ts`, E2E `security.spec.ts` |
| Fonts missing offline | E2E checks Nastaliq is loaded (`document.fonts`); `check-package.sh` checks the packaged fonts and licenses |
| Platform differences | the whole Vitest suite on 3 OSes; smoke on Windows and macOS each PR; full E2E on 3 OSes nightly |

## Coverage

Measured by `npm run test:coverage` over `src/**`, without the React components, `src/main/index.ts`
(window wiring) and type declarations: those run only inside Electron and E2E covers them.
Coverage is a diagnostic: a gap is a question, not a reason for an empty assertion.

| | Statements | Branches |
|---|---|---|
| Before this work (47 tests) | 55.4 % | 52.5 % |
| Now (146 tests) | 89.3 % | 79.1 % |

Thresholds are the measured floor (89 / 79 / 85 functions / 89 lines), with stricter gates for
`bookFiles.ts` (≥ 99 / 98), `searchText.ts`, `markdown.ts`/`saver.ts`/`wordCount.ts` and
`src/shared/*.ts` (100). Raise them when coverage grows; never lower them to pass. Known gaps:
`direction.ts` (24 %: its TipTap plugin needs a DOM; E2E covers it), `print.ts`, `strings.ts`.

## Performance and memory

`scripts/measure.sh` starts the packaged Linux app (`dist/linux-unpacked`) with a fresh profile,
waits 60 s idle, and sums the PSS of every process in the app's session. `RUNS=3` repeats it and
prints the median. Compare only runs on the same machine, with the same build type and conditions.
| Build | AppImage | deb | No book (PSS) | 50k-word book (PSS) |
|---|---|---|---|---|
| M10, as reported | 117.4 MiB | | 250 MiB | 272 MiB |
| 2026-12-12, Fedora, median of 3 (248 247 251 / 272 270 271) | 117.4 MiB | 93.6 MiB | 248 MiB | 271 MiB |

Stress and app timings are artifacts of the nightly run. Thresholds come later, once repeated runs
show how much they vary; shared CI runners are too noisy for small memory differences.

## Known limits

- The packaged app cannot be driven by Playwright: its fuses turn off the inspector. E2E drives the
  same code built to `out/` with the development Electron; the packaged app gets a start-and-stay-up
  check and a font listing (`scripts/check-package.sh`).
- PDF checks cover the header, page count and end marker. Nastaliq text extracts from the PDF as
  separate letters (accepted in M5), so its text is not compared; check PDFs by eye (below).
- More than about 350 nested list levels overflow the Markdown library's stack. The chapter then
  shows an error and nothing is written. Tested to 200 levels.
- `readBook` accepts duplicate chapter ids in a hand-edited `book.json` (`[1, 1]`). Not a data
  risk; the wanted behaviour (refuse or repair) is not decided.
- IPC handlers do not check the sender frame. With one window, blocked navigation and popups
  and a strict CSP, only the app's own page can call them; revisit if a second window or remote
  content is ever added.
- On Windows the search index file stays open, so tests that delete it are skipped there and temp
  cleanup tolerates `EBUSY`.
- axe runs in its legacy mode, because its default mode opens a page, which Electron forbids.
- Screenshots at 1280×720, 1366×768, 1920×1080, 1024 and 760 px wide are attached to the
  layout test for people to look at; they are not compared, as fonts render differently per OS.

## Acceptance

Automated (the E2E test names use these words):

- Given an empty folder, when the writer creates an English or Urdu book, then a version 1 book
  opens at chapter 1. (`manuscript`, `book-lifecycle`)
- Given an Urdu book, when the writer types Urdu and presses Enter, then the next paragraph stays
  right to left; an English line turns left to right and Enter keeps that. (`manuscript`)
- Given a paragraph, when the writer applies bold, italic, a heading, a list, a quote and a
  direction override, then the toolbar shows them and the file keeps them. (`manuscript`)
- Given saved text, when the app restarts and the recent book opens, then all of it is back; text
  typed just before closing is on disk too. (`persistence`)
- Given a book, when chapters are added, renamed, moved and opened, then order and titles survive a
  restart. (`chapters`)
- Given Urdu and English chapters, when the writer searches, including with Arabic letter forms,
  then the matching chapter opens. (`search`)
- Given the settings, when theme, sizes and interface language change, then the interface mirrors
  for Urdu and everything survives a restart. (`settings`)
- Given focus mode, when the writer types and presses Escape, then the text is intact. (`focus`)
- Given a book, when the writer exports PDF, DOCX or EPUB, then each file is whole and keeps order,
  language and direction. (`export`, nightly EPUBCheck)
- Given an invalid book, when it is opened, then an error shows and no file changes.
  (`book-lifecycle`, `book-format`)

## Manual UAT checklist

Machines cannot judge whether Nastaliq looks right, whether Urdu labels read naturally, or whether
the app feels trustworthy. Copy this table per release; leave a row empty rather than guess.
Windows and macOS have **not** been tested by hand yet, and the Urdu interface text has **not** been
reviewed by a native speaker.

| Check | Tester | OS | Result | Date | Notes |
|---|---|---|---|---|---|
| **Writing** | | | | | |
| Create an English book without instructions | | | | | |
| Create an Urdu book | | | | | |
| Pure Urdu text: joins, dots and stacks look right (Nastaliq) | | | | | |
| Nastaliq lines do not touch at the default line height | | | | | |
| Pure English text | | | | | |
| Mixed paragraphs: English words inside Urdu read in the right order | | | | | |
| Enter keeps the paragraph's direction | | | | | |
| Direction override sticks while typing | | | | | |
| Caret and selection move as expected with the arrow keys in RTL | | | | | |
| Urdu keyboard layout and IME: shortcuts still work | | | | | |
| **Persistence** | | | | | |
| Add, rename and reorder chapters | | | | | |
| Save, close, reopen: nothing lost | | | | | |
| Kill the app 2 s after typing: text on disk | | | | | |
| Save status is trustworthy (Saving… / Saved / Not saved) | | | | | |
| **Export** | | | | | |
| PDF opens in a real PDF reader; Nastaliq and RTL correct | | | | | |
| DOCX opens in LibreOffice and Microsoft Word, right to left | | | | | |
| EPUB passes EPUBCheck; RTL in Calibre / Apple Books | | | | | |
| Language and direction metadata in the exported files | | | | | |
| **Platforms** | | | | | |
| Linux (AppImage, deb) | | | | | |
| Windows (NSIS installer, SmartScreen note) | | | | | |
| macOS (dmg, Gatekeeper note, arm64 and x64) | | | | | |
| **Usability and accessibility** | | | | | |
| Keyboard only: every action reachable, focus always visible | | | | | |
| Screen reader announces dialogs, save status and search results | | | | | |
| Paper, Sepia and Midnight themes: Nastaliq readable | | | | | |
| English interface | | | | | |
| Urdu interface: labels natural and mirrored correctly | | | | | |
| Narrow window (760 px): chapters panel usable | | | | | |
| 1280×720, 1366×768, 1920×1080 | | | | | |
| Focus mode easy to enter and leave | | | | | |
| Error messages say what happened and what to do | | | | | |
| 200 % text zoom: nothing cut off | | | | | |
