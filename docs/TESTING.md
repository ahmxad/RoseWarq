# Testing RoseWarq

The aim is that a regression, a lost chapter, a security hole, a broken export or a
platform-only failure cannot reach a release unnoticed. The writer's files come first.

## Layers

| Layer | Where | Runner | What it proves |
|---|---|---|---|
| Unit | `src/**/*.test.ts`, next to the code | Vitest `unit` | Pure logic: direction, word count, search folding, Markdown, front matter, settings, autosave queue. Includes the original `bookFiles.test.ts` (real temp folders). |
| DOM | `src/**/*.dom.test.ts`, next to the code | Vitest `dom` (headless Chromium) | Code that measures laid-out text, with the app's CSS and fonts: the compile's page flow (cuts, two lines a page, headings kept with their text, lists numbered on, Urdu), composing pages (matter, contents, frames, warnings) and menu placement and focus. |
| Integration | `tests/integration/` | Vitest `integration` | Main-process modules on real temp folders and a real SQLite index, through their IPC handlers: book lifecycle, atomic saves under injected disk failures, settings files, search index, export writes, removing a recent book and moving a book to the Trash. |
| Contract | `tests/contract/` | Vitest `contract` | Promises that must not change by accident: `book.json` v1, chapter files and the `<!-- rw lang=xx dir=… -->` marker (a golden book compared byte for byte), the preload API equal to main's IPC handlers, DOCX and EPUB contents. |
| Security | `tests/security/` | Vitest `security` | Hostile paths and symlinks, hostile IPC arguments, odd Unicode and malformed files, and the config lines (fuses, CSP, sandbox) that must stay. |
| E2E | `e2e/*.spec.ts` | Playwright (Electron) | The real app, built to `out/`, driven by keyboard and mouse with its own profile: writing in Urdu and English, saving, restart, chapters, search, settings, focus mode, PDF/DOCX/EPUB export, layout at common sizes (also with the inspector open), refusing a too-deep chapter, the application menu (clicked in main), command palette, shortcuts reference and context menus; M12: chapter and book find and replace, notes, outline, inspector tabs and resize, quick open, session goal and typewriter mode; M13: snapshots (take, compare, restore, undo, delete, restart) and import (preview, retitle, reorder, skip, sources unchanged); the welcome screen: a New Book form that asks only for a title (the book is Urdu in Lora), scrolling inside the app only when the window is short, recent-book menu by mouse and keyboard, Remove from Recent, Delete Book (cancel, Trash, failure, missing folder, the book that was open), themes × languages × narrow width; the workspace toolbar (each action, no overlap from 1920 to 720 px, English and Urdu); the text style drop-down (mouse, keys, type-ahead, focus, placement in Urdu); a book's writing language and English font changed in Settings and kept; the Blush theme kept across a restart; pointer and text cursors; the corkboard: cards, synopsis and status kept across a restart, drag and Alt+arrow reorder in English and Urdu, the card menu, New Chapter and rename on a card, an order or planning changed by another program, a damaged planning file, widths down to 720 px; the Compile Studio: every tab, settings kept across leaving the Studio and a restart, only the last of two quick changes shown, a damaged `compile.json` kept until Reset, a frame nudged and dragged, running heads exported to PDF with the preview's page count, the export dialog's format notes, pages black on white in every theme; compiled PDFs read back with poppler (page size, roman and arabic numbers, odd-page chapters, blank pages, running heads, Urdu digits). |
| E2E tags | `@smoke`, `@security`, `@a11y` | Playwright `--grep` | Smoke: launch, write, save, reopen. Security: sandbox, isolation, no Node, CSP, no navigation or network. A11y: axe-core (WCAG 2.2 AA tags) and keyboard focus. |
| Stress | `tests/stress/` | Vitest `stress` | 200,000-word and 300-chapter books, 200 quick saves, 50 book switches; 300 snapshots, planning for 300 chapters, 50k-word diff and restore, Replace All with snapshots, 5 MiB and 20-file imports. Prints timings, no limits. |
| Performance | `e2e/perf.spec.ts`, `scripts/measure.sh` | Playwright `perf`, shell | App timings on the 50,000-word book (with the Compile Studio's first layout, a frame change and a page-size change) and the corkboard on a 300-chapter book; installer size and memory (PSS). Reported, not judged. |

Shared helpers live in `tests/support/`:
`tempDir()` (a folder removed when the test ends, also on failure), `fakeElectron()` (stands in
for `electron` so main code runs in Vitest), `createTestBook()` and the `urdu`, `english`, `mixed`
samples, and `docxParagraphs()`, `epubFiles()`, `pdfFacts()` for reading exports back. Big books
come from `scripts/make-test-book.mjs <folder> [words] [chapters]`, never from committed files.

Rules for new tests:
- Behaviour, not implementation: check the file on disk, the text on screen, the bytes exported.
- Real files, real SQLite, real TipTap. Mock only what a test cannot drive: OS dialogs (E2E
  replaces `dialog.showOpenDialog`/`showSaveDialog` in the main process for that run; the app has no
  test switch), native menus (E2E clicks the real application menu item in main; on macOS it replaces
  `Menu.popup` to record a context menu; on Windows and Linux the page draws the title bar's and
  the context menus, and E2E uses them like a writer), the system Trash (`shell.trashItem` moves the
  book into a test folder, or fails; `answerTrash()`), `shell.showItemInFolder` and, in the
  atomic-save test, one failing disk step.
- No sleeps to wait for a save: wait for the chapter file to contain the text (`savedChapter()`)
  or for an element. The one exception proves that a navigation does *not* happen.
- Every test gets its own temp folders and app profile; never a real userData or book folder.
- A confirmed bug gets a test that fails before the fix, in the fix's own commit.
- Paths: tests compare book-relative paths with forward slashes on every OS (`readdir` gives
  Windows' backslashes there: split on `path.sep` and join with `/`). Main never lists a book
  recursively; its own paths stay native.
- Wait for what the writer would see before the next step, never a timer. Commands do nothing while
  a chapter or book opens (`busy`), so after a click that opens one, wait for the banner to show it
  before pressing a shortcut. Measure a menu's box after its opening animation (`settled()` in
  `e2e/fixtures.ts`).

## Commands

| Command | Runs | Needs a build |
|---|---|---|
| `npm test` | unit + dom + integration + contract + security, 492 tests (about 25 s) | no |
| `npm run test:unit` / `test:dom` / `test:integration` / `test:contract` | one Vitest group | no |
| `npm run test:coverage` | `npm test` with V8 coverage → `coverage/` (text, HTML, LCOV); fails under the thresholds | no |
| `npm run test:e2e` | every E2E test except performance, 112 tests (about 9 min), windows on the desktop | builds `out/` |
| `npm run test:e2e:headless` | the same on a virtual display (Xvfb), Linux; extra arguments go to Playwright | builds `out/` |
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

The `dom` tests need Playwright's Chromium once: `npx playwright install chromium` (about 130 MiB,
in `~/.cache/ms-playwright`; CI installs it in the `test` job). It is a test tool only; the app
never uses it.

On Ubuntu 24.04 Electron's sandbox also needs
`sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`.

### Headless E2E

`npm run test:e2e:headless` (`scripts/e2e-headless.sh`) runs the E2E tests on Xvfb at 2560×1600, so
no test window shows on the desktop or takes its keyboard. A key typed elsewhere during a run used to
land in a test's field as a stray letter. It needs `xvfb-run`
(Fedora: `sudo dnf install xorg-x11-server-Xvfb`; Debian and Ubuntu: `sudo apt-get install xvfb`)
and stops with that message when it is missing; it never falls back to showing windows. Traces and
failure screenshots go to `test-results/` as in `test:e2e`. CI's `e2e` job runs it too.

- Plain `xvfb-run` is not enough in a Wayland session: Electron still opens its windows on the
  desktop's compositor. The script unsets `WAYLAND_DISPLAY` and sets `XDG_SESSION_TYPE=x11`.
- The screen must be larger than the largest window a test asks for (1920×1080 in
  `layout.spec.ts`); Xvfb's default (640×480) is far too small, so the script asks for 2560×1600.
- Chromium's own headless platform (`--ozone-platform=headless`) needs no package, but Electron 45
  crashes there on a window with a title bar overlay, which RoseWarq's is.

### Where each suite runs

| | Local | CI (each PR and push to main) | Nightly | Release (tag `v*`) |
|---|---|---|---|---|
| format, typecheck, lint | `verify` | `quality` | | yes |
| Vitest unit, dom…security | `npm test` | `test` on Linux, Windows, macOS; coverage on Linux | | 3 OSes |
| npm audit | | `security` (high and above), dependency review on PRs | `audit` (any level) | |
| E2E | `test:e2e`, `test:e2e:headless` | `e2e`, Linux (`test:e2e:headless`) | `e2e`, 3 OSes | |
| Smoke | `test:smoke` | `smoke`, Windows and macOS | (in E2E) | 3 OSes |
| Packaged app (fonts, licenses, IPC, stays up) | `scripts/check-package.sh` | `package`, Linux unpacked | `package`, all installers | all installers + Linux launch check |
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
| Compiled pages wrong: missing or repeated text, wrong numbers, frames on the wrong side | `pages.test.ts` (numbering styles, restarts, odd starts and blank pages, hidden numbers, overrides), `layouts.test.ts` (frame boxes for every anchor and side, LTR and RTL binding, fields, snapping, units, dragging back to x and y), `quick.test.ts`; E2E `compile.spec.ts` (every paragraph marker once and in order in the PDF, chapter starts against the contents, numbers per section, running heads on odd body pages only, Urdu digits) |
| Preview and PDF disagreeing, or an old compile shown | ADR 0001: the PDF prints the preview's own page elements; E2E `compile.spec.ts` (PDF page count equals the preview's; two quick changes leave only the last pages) |
| Compile settings lost, overwritten or damaged | `compile.test.ts` shared (every bad value takes its default; unique ids; limits) and integration (`.rosewarq/compile.json` only; another program's change refused; a damaged or newer file never written; Reset only when asked; presets in the profile, imported and exported through the dialogs); `paths.test.ts`, `ipc-input.test.ts`; E2E `compile.spec.ts` (restart, damaged file) |
| DOCX or EPUB not following the settings | `exports.test.ts` (page size, gutter and mirrored margins, section numbering and odd-page starts, frames in headers and footers with PAGE fields, title page, copyright and contents field; EPUB author, matter pages in reading order, landmarks, typography); E2E `export.spec.ts`; EPUBCheck |
| Renderer reaching Node or arbitrary IPC | `preload-ipc.test.ts`, `packaging-config.test.ts`, E2E `security.spec.ts` |
| Fonts missing offline | E2E checks Nastaliq is loaded (`document.fonts`); `check-package.sh` checks the packaged fonts and licenses |
| A command that runs twice, on the wrong chapter or while disabled | `commands.test.ts` (one shortcut each, physical keys for an Urdu layout), `useCommands.test.ts`, `menu.test.ts` (shown, not registered, accelerators; context menus name their chapter; a pick in the page's menu runs once, only from the menu shown last); E2E `menu.spec.ts` (context menus: Bold, direction, chapter actions, Copy and Paste) |
| Hostile menu IPC (`menu:state`, `menu:popup`, `menu:click`, `command`) | `menu.test.ts`, `ipc-input.test.ts`, `preload-ipc.test.ts` |
| Replace losing marks, direction or ZWNJ; matching across letter forms | `find.test.ts` (literal, case, whole word with Urdu marks and ZWNJ, first character's marks, one undo step), `replaceBook.test.ts` (through the Markdown reader; files it cannot keep are skipped); E2E `find.spec.ts` |
| Book replace overwriting a chapter changed elsewhere, or half applied | `replace-chapters.test.ts` (every mtime checked before any write; a failed write puts the earlier chapters back); E2E `find.spec.ts` (changed on disk after the preview: nothing replaced) |
| Notes leaking into the manuscript, counts, search or exports | `notes.test.ts`, `search.test.ts` (notes not indexed); E2E `inspector.spec.ts` (not in binder or word count), `export.spec.ts` (not in DOCX or EPUB) |
| Session goal counting wrongly | `session.test.ts` (net of deletions, several chapters); E2E `writing.spec.ts` |
| Snapshot lost, overwritten or changed | `snapshots.test.ts` (byte for byte with BOM and CRLF, ids unique in one millisecond, damaged metadata listed and kept, delete removes two files only); `paths.test.ts` (`.rosewarq` or a snapshot as a link out of the book) |
| Restore destroying the current text | `snapshots.test.ts` (current text snapshotted first, restore undone, changed-on-disk refused); E2E `snapshots.spec.ts` |
| Replace All without a way back | `replace-chapters.test.ts` (one snapshot per changed chapter, shared operation; a failed snapshot replaces nothing; rollback; a failed rollback names the files and points to Snapshots) |
| Snapshots in the binder, counts, search or exports | `snapshots.test.ts` (`openBook` unchanged), `search.test.ts`, E2E `snapshots.spec.ts` (binder, word count), `export.spec.ts` (DOCX, EPUB, PDF pages) |
| Import overwriting or losing text | `import.test.ts` (ids skip listed and unlisted chapter files, notes and snapshot folders; a failed write leaves `book.json` and removes only its own files; limits; encodings), `importFile.test.ts` (Markdown kept verbatim when the editor cannot keep it; text that looks like Markdown stays text; differences reported); E2E `import.spec.ts` (sources byte for byte) |
| Title bar covering, dragging or duplicating things (Window Controls Overlay) | `window.test.ts` (frame options per platform; button colors equal the `main.css` tokens); `menu.test.ts` (title bar groups served from the one menu as data: labels, keys, checks, disabled items, submenus; odd groups and coordinates refused; no in-window menu bar; button colors follow theme and focus mode); E2E `titlebar.spec.ts` (menus under their buttons, Alt + letter by physical key, ↑ ↓ Home End, letters, submenus, ← → to the next group, hover, disabled items, clicks outside, focus given back, inside the window at 760 px and in a corner, mirrored in Urdu), `accessibility.spec.ts` (axe on open menus, Paper and Midnight, English and Urdu), `menu.spec.ts`, `focus.spec.ts` |
| Chapter order lost or overwritten (binder, menu, corkboard) | `bookFiles.test.ts` (a reorder refused when `book.json` changed on disk); E2E `corkboard.spec.ts` (order on screen goes back, the other program's order kept; drag and keys in both directions checked in `book.json` and the binder), `drop.test.ts` (drop position in LTR and RTL rows) |
| Synopsis or status lost, attached to the wrong chapter, or leaking into the text | `plan.test.ts` shared and integration (`.rosewarq/planning.json` keyed by chapter id across reorders; another program's change, a damaged or newer file refused and left unchanged; unknown entries kept; a reused id forgotten; chapter files, snapshots, restores and word counts untouched), `atomic-save.test.ts`, `book-format.test.ts` (golden bytes), `ipc-input.test.ts`, `paths.test.ts`, `search.test.ts` (not indexed); E2E `corkboard.spec.ts` (restart, Reload and Keep mine), `export.spec.ts` (not in DOCX or EPUB), `accessibility.spec.ts` (axe on the board, editing and the card menu in every theme, English and Urdu) |
| Delete Book trashing the wrong folder, or half a book | `recent-books.test.ts` (whole folder with chapters, notes, assets and snapshots moves together; only after that the entry and index go; a Trash failure, a missing folder, a path not in the list, a relative path, a symlinked book, a non-book folder and a folder that is or holds home are refused with nothing moved; the open book is let go); `menu.test.ts` (Delete disabled for a book that cannot be read); E2E `welcome.spec.ts` (Cancel, Escape and Enter keep the book) |
| Remove from Recent touching files | `recent-books.test.ts`, E2E `welcome.spec.ts` (folder tree unchanged, also after restart) |
| An existing book changed by opening it, or text lost when scenes are added | `scenes.test.ts` shared (a chapter without markers is read and written byte for byte; titles with `-->`, quotes and Urdu), integration `scenes.test.ts` (on a copy of `v1-mixed`: open writes nothing; the first scene keeps every byte and moves `book.json` to format 2; plain writes stay format 1; replace, restore and import move it too), `markdown.test.ts` (round trips with scenes), `book-format.test.ts` (format 3 refused, nothing written) |
| Scene dividers lost, duplicated or typed into | editor `scenes.test.ts` (add, rename, move, delete with undo, Delete across dividers keeps them, paste never copies one); E2E `navigator.spec.ts` (Select All and Delete, Undo, the file after each step) |
| Scene titles printed, or breaks doubled | `markdown.test.ts` (reader breaks), `exports.test.ts` (DOCX and EPUB: two breaks, no titles); E2E `navigator.spec.ts` (Final Preview pages) |
| Search or counts naming the wrong scene | `searchText.test.ts`, `search.test.ts` (scene of a result; an old index rebuilt), `stats.test.ts` |
| References lost, overwritten, or leaking into the book | `references.test.ts` shared (validation, pruning) and integration (`notes/references.json` and one note each; reorder keeps links; another program's change, a damaged or newer file refused and left unchanged; a deleted reference's note removed), `paths.test.ts`, `ipc-input.test.ts`, `preload-ipc.test.ts`; E2E `navigator.spec.ts` (`book.json` untouched, restart) |
| A deleted scene's links lost, or shown while it is gone | `references.test.ts` shared (`pruneLinks`) and integration (a dormant link written and read back); E2E `navigator.spec.ts` (delete, Undo, Redo, restart, links in the Inspector, counts and the file after each step) and `snapshots.spec.ts` (a restored scene and its links shown at once) |
| An input method's composition across scene dividers duplicating text or losing a divider | E2E `navigator.spec.ts` through Chromium's IME path (Urdu, English, mixed; cancel; one Undo, Redo; restart; a selection made by keyboard just before) |
| A scene or reference deleted without asking, or by Enter | E2E `navigator.spec.ts` (Cancel focused, Enter, Escape and a click outside keep it; focus comes back; Urdu right to left; axe in every theme and language) |
| Move Scene Earlier or Later offered where it cannot move | `menu.test.ts` (first, last, only, unknown), E2E `menu.spec.ts` (context menu and Alt+arrows at both ends) |
| An Urdu scene name turning the status bar's count around | E2E `navigator.spec.ts` (name and count in order, English and Urdu interface) |
| Navigator not usable by keyboard or screen reader, or wrong in Urdu | E2E `navigator.spec.ts` (arrows, F2, Alt+arrows, menu key; → or ← by reading direction; axe on the navigator, lists and profiles in Paper, Sepia, Midnight and Blush, English and Urdu; 760 px) |
| Platform differences | the whole Vitest suite on 3 OSes; smoke on Windows and macOS each PR; full E2E on 3 OSes nightly |

## Coverage

Measured by `npm run test:coverage` over `src/**`, without the React components, `src/main/index.ts`
(window wiring) and type declarations. The `dom` tests count too: V8 measures them in Chromium and
Vitest merges them into the same report. Coverage is a diagnostic: a gap is a question, not a reason
for an empty assertion.

Two different things are called coverage here, and they do not add up:

- **Code coverage** (the percentages below) comes only from Vitest: V8 counts the lines and branches
  the unit, dom, integration, contract and security tests run. Nothing else feeds it.
- **Behavioural coverage** comes from the Playwright E2E tests: they prove workflows in the real
  app (the components, `index.ts`, the editor plugin, IPC from the real page) but are **not
  instrumented**, so they add nothing to the percentages. "E2E covers it" below means a workflow test
  exercises that code, not that its lines are counted.

| | Statements | Branches |
|---|---|---|
| Before this work (47 tests) | 55.4 % | 52.5 % |
| After the testing foundation (146 tests) | 89.3 % | 79.1 % |
| After the pre-CI review (154 tests) | 89.7 % | 79.3 % |
| After M11, menu and commands (195 tests) | 90.5 % | 83.6 % |
| After M12, writing tools (241 tests) | 92.6 % | 85.7 % |
| After M13, snapshots and import (291 tests) | 93.8 % | 87.5 % |
| Before the stabilization milestone, at `67c2c13` (440 tests) | 80.6 % | 80.5 % |
| After the stabilization milestone (448 tests) | 80.6 % | 80.7 % |
| After M14, CI recovery (492 tests) | 94.9 % | 90.6 % |

From the Compile Studio until M14 the global thresholds were not met. CI at `1794062` failed
`test (ubuntu-latest)` with 80.12 % statements, 79.84 % branches, 80.56 % functions and 80.25 %
lines, and `src/shared/*.ts` at 98.95 / 98.68. The Compile Studio's `compose.ts` and `flow.ts` (0 %)
measure laid-out text, which Node cannot. `useReferences.ts` and `ui/menus.ts` had no unit tests, and
`src/shared/references.ts` missed 3 branches. M14 left the thresholds as they were and added
tests: the `dom` project for the layout code, `references/store.ts` (the save queue, moved out of its
hook), nested labels in `strings.ts` and the missing branches. It now measures 94.94 % statements,
90.57 % branches, 92.94 % functions and 95.8 % lines, with `src/shared/*.ts` at 100 %. Writing those
tests found three bugs, each fixed with its test:
- An empty `{author}` on the title page stopped the whole compile.
- The "frame reaches past the page" warning never showed.
- A font that failed to load stopped the compile instead of warning.

How to read the thresholds: the global four are for all of `src/**` (minus the exclusions in
`vitest.config.mts`); a file pattern with its own numbers must meet those as well. A failure names
the metric and the pattern. Find the files with `coverage/index.html` and add tests there.

Thresholds are the measured floor (93 / 87 / 92 functions / 94 lines), with stricter gates for
`bookFiles.ts` (≥ 99 / 98), `snapshots.ts` (97 / 94), `importFiles.ts` (94 / 90: the branch for a
file that cannot be removed after a failed import is not reached by a test), `searchText.ts`, `markdown.ts`/`saver.ts`/`wordCount.ts` and
`src/shared/*.ts` (100). Raise them when coverage grows; never lower them to pass. Known gaps:
the plugin views of `direction.ts`, `typewriter.ts` and `find.ts` (E2E `writing.spec.ts`,
`find.spec.ts`; they could be `dom` tests next), the `useReferences` and `useCommands` hook bodies and
`zoom.ts` (React and the page; the
pure parts, `menuState`, `runCommand`, `commandForKey` and `formatOf`, are unit tested and E2E
`menu.spec.ts` runs the rest). Excluded files are listed in `vitest.config.mts`.

## Performance and memory

`scripts/measure.sh` starts the packaged Linux app (`dist/linux-unpacked`) with a fresh profile,
waits 60 s idle, and sums the PSS of every process in the app's session. `RUNS=3` repeats it and
prints the median. Compare only runs on the same machine, with the same build type and conditions.
| Build | AppImage | deb | No book (PSS) | 50k-word book (PSS) |
|---|---|---|---|---|
| M10, as reported | 117.4 MiB | | 250 MiB | 272 MiB |
| 2026-12-12, Fedora, median of 3 (248 247 251 / 272 270 271) | 117.4 MiB | 93.6 MiB | 248 MiB | 271 MiB |
| Before M11 (Electron 45.7), Fedora KDE Wayland, median of 3 (266 268 269) | 118.3 MiB | 95.6 MiB | | 268 MiB |
| After M11, same machine, median of 3 (261 271 277) | 118.3 MiB | 95.6 MiB | | 271 MiB |
| After M12, same machine, median of 3 (289 291 289 / 301 308 306) | 118.3 MiB | 95.6 MiB | 289 MiB | 306 MiB |
| Same day: before M12 and after M12, alternating, from `/home` (308 309 308 / 304 302 302) | | | | 308 / 302 MiB |
| After M13, same machine, median of 3 (290 293 293 / 235 287 286; book in `/tmp`) | 118.3 MiB | 95.6 MiB | 293 MiB | 286 MiB |
| After the Compile Studio, same machine, median of 3 (182 274 274 / 287 287 289; book in `/tmp`) | 118.3 MiB | 95.7 MiB | 274 MiB | 287 MiB |
| After the Book Navigator, scenes and references, same machine, median of 3 (246 245 271 / 288 289 288; book in `/tmp`) | 118.3 MiB | 95.7 MiB | 246 MiB | 288 MiB |
| After the stabilization work, alternating with `67c2c13`, both builds and the book in `/tmp`, median of 3 (267 267 268 / 283 284 280; `67c2c13`: 268 267 265 / 280 284 276) | 118.3 MiB | 95.7 MiB | 267 MiB | 283 MiB |
| After the UI refinement (toolbar rows, Blush), app run from `/home`, book in `/tmp`, median of 3 (270 283 283 / 298 296 293) | 118.4 MiB | 95.7 MiB | 283 MiB | 296 MiB |
| After M14, app run from `/home` on Xvfb (not the desktop, so not directly comparable with the rows above), book in `/tmp`, median of 3 (272 223 255 / 275 277 276) | 118.4 MiB | 95.7 MiB | 255 MiB | 276 MiB |

A 155,000-word book of 200 chapters with 8 scenes each (`make-test-book.mjs <folder> 160000 200 8`)
measures 300 MiB (301 300 299).

The M12 rise against the M11 row is the machine, not the code: the commit before M12, measured
alternately with M12 on the same day and from the same disk, uses as much or more. The same build
also measures about 30 MiB less when it runs from tmpfs (`/tmp`) than from the encrypted `/home`
disk, so compare runs from the same folder. Measured from `/home`, the stabilization build was
about 16 MiB above `67c2c13` run from `/tmp` (289 / 301); with both in `/tmp` they are the same.

Stress and app timings are artifacts of the nightly run. Thresholds come later, once repeated runs
show how much they vary; shared CI runners are too noisy for small memory differences.

### M13 timings (stress suite, this machine, 2026-12-12)

| Work | ms |
|---|---|
| Snapshot of a 50,000-word chapter | 29 |
| List 300 snapshots (metadata only) | 195 |
| Diff of a 50,000-word chapter, one paragraph changed / every line changed (refused) | 5 / 47 |
| Restore a 50,000-word chapter (snapshot first) | 26 |
| Replace All in 40 chapters, with 40 snapshots | 213 |
| Read / prepare a 5 MiB text file for the preview | 59 / 3355 |
| Prepare 20 mixed files (≈1.4 MiB), import 21 chapters, index them | 2462 / 120 / 796 |

### Compile Studio timings (`perf.spec.ts`, this machine, 2026-12-13)

The 50,000-word Urdu book, A4 defaults, 260 pages. Each time is from the action to the page count
shown, including the 250 ms the Studio waits for more changes.

| Work | ms |
|---|---|
| Open the Studio: every page laid out | 5939 |
| Move the page number (the text is not laid out again) | 1430 |
| Change the page size to A5 (every page laid out again) | 9068 |

Laying out text is about 35 ms a page of Nastaliq. The compile gives the window back between
chapters; a newer change stops an older compile there. The preview lays out only the pages in view.

Preparing 5 MiB takes about 3 s while the window waits, so a batch stops at 10 MiB (a 100,000-word
novel is about 1 MiB); one file stops at 5 MiB.

Typing with Statistics open (M12 reported 1.3 s against 1.1 s for 200 characters): measured again
with a warm-up and five alternating rounds on the same chapter of the 50,000-word book, with
Playwright tracing on: 2212 ms median without (2062–2522), 2398 ms with (2140–2673). About 8 % and
the ranges overlap, though four of five pairs go the same way. Statistics does no counting per
keystroke (its counts and the word count wait 300 ms after typing; the selection check returns at
once for an empty selection), so the rest is not its code. In `npm run test:performance` after
M13 the two timings were 3987 and 3937 ms (with Statistics faster). Left as is; no threshold.

### Navigator timings (`perf.spec.ts`, this machine, 2026-12-13)

The 200-chapter book with 8 scenes each; each time includes Playwright's own work per key.

| Work | ms |
|---|---|
| Start with the book to its first chapter | 2305 |
| Open 50 chapters in the tree by keyboard (up to 608 rows) | 6436 |
| 100 rows down by keyboard | 3495 |
| Open scene 6 of chapter 40 | 448 |
| Type 200 characters in a chapter with scenes (the same book without scenes: 2392) | 3164 |
| New Scene, named | 1061 |

Before rows re-rendered only when they changed, 100 rows down took 10,528 ms. After the scene
typing fixes below (2026-12-14): start 1695, 50 chapters 4033, 100 rows 2430, scene 6 opened 319,
type 200 characters with scenes 1533 (was 3164), New Scene 585.

### Editing with scenes (`perf.spec.ts`, this machine, 2026-12-14)

Method: the same 160,000-word, 200-chapter text as three books, with 0, 3 or 8 scenes per chapter;
chapter 40 open; six rounds, the first a warm-up, median of the other five; Playwright tracing off
(it adds its own work to every key). Each time includes Playwright's own work per key, so only the
columns compare, not the absolute numbers with the table above (that day's machine was slower).

CPU profiles (`PROFILE=1`) and a timeline showed the renderer's own JavaScript was a small part of a
key (counting the scene's words about 0.2 ms). Most of it was Chromium layerizing the page each
frame, which grew with the navigator's rows: each row's hidden buttons (`opacity-0`) kept their own
paint chunks. Hidden with `visibility` instead, typing got faster in every book. Mixed text was also
slowed by the whole app re-rendering at each new word, as the caret's scene word count was worked out
on every key; it now follows the chapter's count after a pause.

| Work (no scenes / 3 / 8 per chapter) | Before | After |
|---|---|---|
| Type 200 Urdu characters | 1092 / 1314 / 1286 | 960 / 1027 / 1051 |
| Type 200 mixed characters | 1634 / 2362 / 2359 | 1398 / 1458 / 1487 |
| One key, to the next frame | 26 / 29 / 30 | 23 / 24 / 25 |
| Type over a selection three lines up | 69 / 87 / 84 | 66 / 73 / 73 |
| Undo × 10 | 100 / 132 / 132 | 100 / 133 / 126 |
| Redo × 10 | 234 / 272 / 269 | 218 / 236 / 232 |
| Open chapter 40 | 266 / 291 / 302 | 266 / 293 / 288 |
| Open its last scene (3 / 8 scenes) | 125 / 116 | 111 / 115 |
| Autosave, key to file (includes the save delay) | about 1050 | about 1040 |

With 8 scenes, typing Urdu is now 9 % slower than without scenes (was 18 %), mixed 6 % (was 44 %).
A later run on the finished milestone (a busier machine: every number higher) kept the same shape:
Urdu 1021 / 1098 / 1137, mixed 1512 / 1584 / 1641, one key 24 / 26 / 27. The last-scene row is from
that run.
The rest of the gap is the navigator's rows themselves: with it hidden, all three books type alike.

## Security checks

| Property | Checked by |
|---|---|
| Renderer sandboxed, isolated, no Node (`require`, `process` undefined) | E2E `security.spec.ts` (`@security`), `packaging-config.test.ts` |
| Strict CSP, no inline script, no network request, no navigation or popups | E2E `security.spec.ts`, `packaging-config.test.ts` |
| Only `window.api` is exposed, equal to main's IPC channels | `preload-ipc.test.ts` |
| Every IPC call comes from our window's top frame showing our page | `src/main/ipc.ts`; `ipc-sender.test.ts` (no frame, iframe, web page, other file, no window); `packaging-config.test.ts` (no handler bypasses it); E2E and `check-package.sh` (real, packaged page accepted) |
| Hostile IPC arguments refused before any file is touched | `ipc-input.test.ts` |
| Paths, UNC paths and symlinks stay inside the book | `paths.test.ts`, `bookFiles.test.ts` |
| Malformed or duplicate-id `book.json`, odd Unicode, too-deep chapters never rewrite files | `book-format.test.ts`, `book-lifecycle.test.ts`, `documents.test.ts`, E2E `invalid.spec.ts` |
| Fuses off, app only from asar | `packaging-config.test.ts` |
| Dependencies | `npm audit --audit-level=high` in CI and nightly; dependency review on PRs; Dependabot |

The IPC sender check follows Electron's security checklist. The page is the `file://` URL of
`out/renderer/index.html` (packaged or `npm start`) or the dev server's origin (`npm run dev`), as
`index.ts` loads it; query and hash are ignored. All three were checked by hand on Linux on 2026-12-12.

## Known limits

- The packaged app cannot be driven by Playwright: its fuses turn off the inspector. E2E drives the
  same code built to `out/` with the development Electron; the packaged app gets a start-and-stay-up
  check, a font listing and a book opened over IPC (`scripts/check-package.sh`).
- PDF checks cover the header, page count and end marker. Nastaliq text extracts from the PDF as
  separate letters (accepted in M5), so its text is not compared; check PDFs by eye (below).
- Chapters nested more than 100 levels deep (lists or quotes, by sign or by indentation) are
  refused with a message, before parsing; the file is never written. The Markdown library itself
  overflows at about 350. Tested at 100 and 101 (`markdown.test.ts`, E2E `invalid.spec.ts`).
- A `book.json` that lists a chapter twice is refused with "book.json lists chapter N more than
  once"; it is never repaired or renumbered.
- `tar` is pinned to 8.1.7 with `overrides` in `package.json`: electron-builder 26.18 still asks for
  tar 7, which has high-severity advisories. Remove the override when electron-builder moves to
  tar 8. Eleven moderate advisories (glob, minimatch in electron-builder) have no fix yet; they are
  build tools, not shipped.
- `plist` is overridden to 5.0.1 the same way: electron-builder's macOS tools ask for plist 3, which
  has a high-severity advisory. Remove it when they move to plist 5.
- On Windows the search index file stays open, so tests that delete it are skipped there and temp
  cleanup tolerates `EBUSY`.
- Snapshots are never pruned. A chapter's folder grows by one copy of the chapter per snapshot;
  the Snapshots tab shows the count and total size.
- A snapshot whose metadata is missing or does not match its text is listed as damaged and can
  still be compared, restored or deleted; it is never removed automatically.
- Comparisons stop at 20,000 lines or 2,000 changed lines; restore still works without one.
- Import reads UTF-8, and UTF-16 with a byte order mark; other encodings are refused, never guessed.
  Spaces at the end of a text line before a line break are not kept, and the preview says so.
- A crash during an import can leave chapter files that `book.json` does not list. They are never
  overwritten or deleted; import them again with File → Import.
- The window buttons are drawn by the system, outside the page: Playwright cannot press them or
  drag the window, so E2E drives minimize, maximize and full screen from main and checks the
  page's drag regions and layout; real drags, double-clicks and edge resizes are in the UAT list.
  On Linux the menu is kept in the window (`ELECTRON_FORCE_WINDOW_MENU_BAR`) and hidden there, so a
  desktop's global menu panel (KDE on X11) does not show it a second time.
- Dialog backdrops dim the page but not the window buttons over its corner.
- axe runs in its legacy mode, because its default mode opens a page, which Electron forbids.
- Chromium rounds a PDF page's size to about 0.2 mm (A5 prints as 420 × 594.96 pt); the compile
  tests allow 1 pt.
- DOCX follows the compile settings only as far as Word can (the Studio lists what is left out):
  `{pages}` counts the whole document, frames lose backgrounds and borders, inserted blank pages
  show Word's headers, Urdu page numbers are written 1, 2, 3, page exceptions are dropped and
  right-to-left books bind on the left. The contents field is filled when Word opens the file;
  LibreOffice shows it after Tools → Update. DOCX is checked as XML and, by hand, in LibreOffice.
- EPUB is reflowable: page size, margins, numbers, headers and frames are left out by design.
- The compile has been run on Linux only; Windows and macOS print through the same Chromium code
  but are not yet checked by eye.
- A book with scenes is format 2; RoseWarq versions before scenes refuse it rather than show the
  markers as text. A chapter without scenes is never changed by this version.
- A deleted scene's links are kept, dormant, while the book is open, so Undo brings them back with
  the scene; when the book is opened again they are dropped (at the next save of the references). A
  snapshot restored after that brings the scene back without them.
- Scene breaks are the only way scenes appear in the compiled book (no titles, no setting).
- The status bar's word count for the caret's scene follows typing after a short pause, like the
  chapter's count, not at every key.
- Two rare E2E failures were each seen once or twice before M14. The first composition after launch
  committed twice (about 1 in 15 runs of a probe, 0 in 48 with logging). The command palette opened
  with a stray letter already in its field (once in about 180 runs; the trace shows it there before
  the test typed). M14 found that in a Wayland session even `xvfb-run` left the test windows on the
  desktop, where they took keys typed elsewhere: the likely cause of the stray letters, and possibly
  of the double composition. On Xvfb (`test:e2e:headless`) the composition test passed 40 of 40
  runs; it checks that the first composition commits once, on screen and in the saved file. No
  change to the input-method code was made without a failure to reproduce. Chromium's IME path is
  not a real input method, so real Urdu input methods stay in the UAT list.
- Commands (menu, keys, palette) do nothing while a chapter or book is opening; a shortcut pressed
  in that moment is dropped, not queued. A test must wait for the chapter to show first (CI at
  `1794062` failed `navigator.spec.ts` this way).
- M14's full runs (three in a row on Xvfb) found one more race, now fixed: Book › Language and
  Typography… sometimes opened Settings at the top, not at the book's section.
- A selection across scene dividers loses its text, never the dividers, on Backspace, Delete, Cut,
  typing or an input method's composition (the text goes when the composition starts, so a cancelled
  composition leaves it cleared; one Undo brings it back). E2E drives the composition through
  Chromium's IME path (CDP `Input.imeSetComposition`), not a real input method; through CDP, composing
  into an empty paragraph doubles its first letter in any chapter, so real input methods are in the
  UAT list.
- Screenshots at 1280×720, 1366×768, 1920×1080, 1024 and 760 px wide are attached to the
  layout test for people to look at; they are not compared, as fonts render differently per OS.

## Acceptance

Automated (the E2E test names use these words):

- Given a title and a place to keep it, when the writer creates an English or Urdu book, then a
  new folder with that title holds a version 1 book, which opens at chapter 1. With no title the
  form asks for one; a folder of that name already there is refused and left unchanged.
  (`manuscript`, `welcome`, `book-lifecycle`, `bookFiles`)
- Given the welcome screen, when the writer opens the help (i), then five steps explain where books
  are kept, in English and Urdu, from the keyboard. (`accessibility`)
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
- Given an invalid book (bad JSON, a chapter listed twice) or a chapter nested too deep, when it is
  opened, then an error says why and no file changes. (`book-lifecycle`, `book-format`, `invalid`)
- Given unsaved text on macOS, when the writer quits, then the text is saved and the app quits.
  (`persistence`, CI smoke on macOS)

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
| Without help, the (i) dialog explains how to create and reopen a book (English and Urdu) | | | | | |
| On Windows and macOS: the picker opens in Documents and its button reads "Create book here" | | | | | |
| Pure Urdu text: joins, dots and stacks look right (Nastaliq) | | | | | |
| Nastaliq lines do not touch at the default line height | | | | | |
| Pure English text | | | | | |
| Mixed paragraphs: English words inside Urdu read in the right order | | | | | |
| Enter keeps the paragraph's direction | | | | | |
| Direction override sticks while typing | | | | | |
| Caret and selection move as expected with the arrow keys in RTL | | | | | |
| Urdu keyboard layout and IME: shortcuts still work | | | | | |
| IME composition over a selection across scene dividers, and into an empty paragraph | | | | | |
| **Persistence** | | | | | |
| Add, rename and reorder chapters | | | | | |
| Save, close, reopen: nothing lost | | | | | |
| Kill the app 2 s after typing: text on disk | | | | | |
| Save status is trustworthy (Saving… / Saved / Not saved) | | | | | |
| **Export** | | | | | |
| PDF opens in a real PDF reader; Nastaliq and RTL correct | | | | | |
| DOCX opens in LibreOffice and Microsoft Word, right to left | | | | | |
| EPUB passes EPUBCheck; RTL in Calibre / Apple Books | | | | | |
| **Compile Studio** | | | | | |
| Preview and printed PDF match page for page (English, Urdu, mixed, facing) | | | | | |
| Roman front matter, arabic chapters, chapters on odd pages with blank pages | | | | | |
| Running heads mirror on facing pages; none on chapter openings | | | | | |
| A frame dragged, resized, nudged and typed into lands where shown | | | | | |
| Presets apply, save, export and import between profiles | | | | | |
| DOCX from the Studio in Word: headers, page numbers, sections, contents | | | | | |
| Language and direction metadata in the exported files | | | | | |
| **Platforms** | | | | | |
| Linux (AppImage, deb) | | | | | |
| Windows (NSIS installer, SmartScreen note) | | | | | |
| macOS (dmg, Gatekeeper note, arm64 and x64) | | | | | |
| **Usability and accessibility** | | | | | |
| Keyboard only: every action reachable, focus always visible | | | | | |
| Screen reader announces dialogs, save status and search results | | | | | |
| Paper, Sepia, Midnight and Blush themes: Nastaliq readable | | | | | |
| English interface | | | | | |
| Urdu interface: labels natural and mirrored correctly | | | | | |
| Narrow window (760 px): chapters panel usable | | | | | |
| 1280×720, 1366×768, 1920×1080 | | | | | |
| Focus mode easy to enter and leave | | | | | |
| **Title bar** | | | | | |
| Drag by empty title bar space; menus and buttons never start a drag | | | | | |
| Double-click empty title bar space maximizes and restores | | | | | |
| Resize from every edge and corner | | | | | |
| Minimize, maximize, restore and close with the system buttons; close saves a pending edit | | | | | |
| Windows 11: snap layouts on hovering maximize; high DPI (150 %) | | | | | |
| macOS: traffic lights centered in the bar; File, Edit, … in the system menu bar only; full screen | | | | | |
| GNOME and XFCE: buttons, drag and resize | | | | | |
| Alt + underlined letter opens a menu; ← → move along the bar (English and Urdu) | | | | | |
| Windows/Linux menus: themed in Paper, Sepia, Midnight, Blush; a screen reader (NVDA, Orca) reads items, checks and submenus | | | | | |
| Delete Book on each OS: the book appears in the system Trash (Recycle Bin, Finder Trash, desktop Trash) and restores intact | | | | | |
| Error messages say what happened and what to do | | | | | |
| 200 % text zoom: nothing cut off | | | | | |
