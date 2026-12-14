# RoseWarq Plan

Scope: Urdu and English only (other languages paused); Linux ships AppImage and deb from M9.

Priorities: small installer > low RAM/CPU > correct Urdu/Nastaliq + bidi on 3 OSes > minimal code.
Every milestone ends with: `npm run typecheck && npm run lint` (and `npx vitest run` once added),
then `scripts/measure.sh` → report **installer size** and **total RAM (PSS, all processes, sample book open, 60 s idle)**.

## Assumptions (no answer needed unless wrong)
- `CLAUDE.md` is in root folder; M1 creates a short one from the brief's rules.
- UI language is English only for now → i18next, Zustand, shadcn/ui, Motion, Lucide not needed in any milestone below.
- Linux targets: AppImage + deb (snap dropped). macOS unsigned/not notarized. Windows NSIS.
- Book format: `book.json` = `{ formatVersion: 1, title, lang, dir, font, chapters: [1, 3, 2] }`.
  Chapter = `chapters/0001.md`, front matter `title`, `lang`, `dir`. `notes/`, `assets/` created, unused until needed.
- Paragraph marker: `<!-- rw lang=en dir=ltr -->` on the line before a paragraph, written only when it differs from the chapter's lang/dir.
- Front matter is 3 flat keys → small hand parser with a test, no `yaml` dependency.
- Search index lives in `userData/index/<book-path-hash>.db`, never in the book folder.

## M1 — Scaffold hygiene, security, Tailwind, fonts
- [x] Goal: clean empty shell, locked down, three fonts bundled and checked against samples.
- [x] Files: `src/main/index.ts` (sandbox: true, contextIsolation, nodeIntegration off, drop ping IPC),
  `src/preload/index.ts` + `index.d.ts` (drop blanket `electronAPI`, expose empty typed `api`),
  `src/renderer/index.html` (CSP: `default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'`),
  delete `Versions.tsx`, `*.svg`, `base.css`; `main.css` → Tailwind + `@font-face`; `App.tsx` → sample text page;
  `electron.vite.config.ts` (Tailwind plugin); `electron-builder.yml` (appId `org.rosewarq.app`, productName RoseWarq,
  `asar: true`, `electronLanguages: [en-US]`, AppImage+deb, remove camera/mic entitlements, remove placeholder publish URL);
  `scripts/measure.sh`; `CLAUDE.md`.
- [x] Deps: `tailwindcss@4.3.5`, `@tailwindcss/vite@4.3.5` (dev); fonts `@fontsource/noto-nastaliq-urdu@5.3.1`,
  `@fontsource/noto-naskh-arabic@5.3.1`, `@fontsource/scheherazade-new@5.3.1` — import only the arabic + latin subsets.
  Check font version with `fc-scan --format '%{fontversion}'`; if Nastaliq < 4.000, vendor woff2 from the
  notofonts release into `src/renderer/src/assets/fonts/` with `OFL.txt` instead.
- [x] Accept: app shows Urdu, English, Arabic, Persian, Sindhi, Pashto, Shahmukhi lines in each font; no tofu, Nastaliq
  joins and stacking look right; DevTools: no CSP errors, `window.require` undefined; packaged app opens fonts offline.
- [x] Risk: Fontsource ships an older Noto Nastaliq build (pre-4.000).

## M2 — Editor, direction, font switcher
- [x] Goal: one TipTap editor with correct per-paragraph direction and a book-level font choice.
- [x] Files: `src/shared/languages.json` (code, name, dir, font, script for ur, en);
  `src/renderer/src/editor/Editor.tsx`; `editor/direction.ts` (pure `firstStrongDir(text)` + small extension);
  `editor/direction.test.ts`; `App.tsx` (font select, LTR/RTL override button).
- [x] Direction rules: default from book lang; Enter copies previous paragraph's lang/dir; when a paragraph goes from
  "no strong char" to "has one", set dir from it (lang = book lang if same script, else first language of that script);
  after that only the override command changes it. Use TipTap's `textDirection`/`setTextDirection` where it already does this.
- [x] Deps: `@tiptap/react@3.35.2`, `@tiptap/pm@3.35.2`, `@tiptap/starter-kit@3.35.2`; `vitest@5.1.2` (dev).
- [x] Accept: Urdu book → type Urdu, Enter → caret stays right; type English on empty line → flips LTR, Enter keeps LTR;
  override flips a paragraph and survives further typing; digits/punctuation don't flip; font switch is instant.
- [x] Risk: TipTap's `auto` mode fights the custom rule (empty-paragraph LTR); IME composition and ZWNJ edge cases.

## M3 — Book folder save/load
- [x] Goal: create/open a book folder, load and save one chapter, lossless round trip.
- [x] Files: `src/main/book.ts` (IPC: create, open via dialog, readChapter, writeChapter — atomic tmp+rename,
  every path checked to stay inside the open book folder); `src/preload/index.ts` (typed `api.book.*`);
  `src/shared/types.ts`; `src/renderer/src/book/markdown.ts` (front matter + rw markers ↔ TipTap JSON);
  `book/markdown.test.ts` (round trip keeps per-paragraph lang/dir, bold/italic/headings/lists/quotes).
- [x] Deps: `@tiptap/markdown@3.35.2`.
- [x] Accept: create book, write mixed Urdu/English with overrides, quit, reopen → identical; `.md` opens cleanly in
  another editor; malformed `book.json` shows an error, never overwrites the file.
- [x] Risk: `@tiptap/markdown` can't attach the comment marker to the next paragraph → needs a custom tokenizer.

## M4 — Chapter sidebar, autosave, word count
- [x] Goal: navigate/add/rename/reorder chapters; nothing is ever lost; live word count.
- [x] Files: `src/renderer/src/book/Sidebar.tsx`; `src/main/book.ts` (addChapter = next free id, order/title updates);
  `book/wordCount.ts` (`Intl.Segmenter` `isWordLike`) + test; `Editor.tsx` (debounced 1 s autosave, flush on chapter
  switch and on window close via main `close` → renderer flush → close).
- [x] Deps: none.
- [x] Accept: kill -9 two seconds after typing → text on disk; switching chapters frees the old one (heap stable);
  Urdu word count matches a manual count on a sample paragraph; reorder changes only `book.json`.
- [x] Risk: close-race loses last keystrokes; reading titles from every chapter's front matter is slow on huge books.

## M5 — PDF export
- [x] Goal: whole-book PDF that looks like the editor.
- [x] Files: `src/main/pdf.ts` (IPC: save dialog → `webContents.printToPDF` on the main window);
  `src/renderer/src/export/PrintView.tsx` (renders all chapters via TipTap `generateHTML` into a print-only node, removed after);
  `print.css` (`@media print`: hide UI, page size, margins, chapter page breaks).
- [x] Deps: none.
- [x] Accept: 3-chapter mixed book → PDF with correct Nastaliq, RTL alignment, one chapter per page start; RAM returns to
  baseline after export. Known: Nastaliq text copies as separated letters (accepted).
- [x] Risk: long books make the print render slow/heavy.

## M6 — Settings and themes
- [x] Goal: light/dark/sepia theme, editor font size and line height, recent books; persisted.
- [x] Files: `src/main/settings.ts` (`userData/settings.json`, validated on read); preload `api.settings`;
  `main.css` (theme CSS variables); `src/renderer/src/Settings.tsx`.
- [x] Deps: none.
- [x] Accept: change theme/size, restart → kept; corrupt `settings.json` → defaults, no crash; reopen recent book works.
- [x] Risk: theme colors with low contrast for Nastaliq's thin strokes.

## M7 — Search index
- [x] Goal: full-text search across the book, rebuildable any time.
- [x] Files: `src/main/search.ts` (FTS5 table, rebuild on open, update on chapter save); `src/shared/normalize.ts`
  (Arabic-script folding: ي→ی, ك→ک, ه/ہ, strip harakat, ZWNJ/tatweel) + test; `src/renderer/src/Search.tsx`.
- [x] Deps: `better-sqlite3@13.2.0` — ask first: Electron's built-in `node:sqlite` may do FTS5 with zero install size and no native rebuild.
- [x] Accept: Urdu query finds words regardless of ی/ي variant; deleting the index file → rebuilt silently; click result opens chapter.
- [x] Risk: native module rebuild per OS/arch; FTS5 tokenizer splitting Urdu words wrongly.

## M8 — Security hardening and DOCX export
- [x] Goal: fuses off (RunAsNode, NODE_OPTIONS, inspect args), app only from asar; DOCX keeps RTL and fonts.
- [x] Files: `electron-builder.yml` (`electronFuses`); `src/main/export.ts`; `src/renderer/src/export/docx.ts`. Deps: `docx@9.16.2`.
- [x] Accept: `ELECTRON_RUN_AS_NODE=1` gives no Node runtime; DOCX opens RTL in Word and LibreOffice.

## M9 — EPUB export and packaging
- [x] Goal: EPUB 3 (XHTML with `dir`/`lang`, embedded fonts); installers for all three OSes (`.github/workflows/release.yml`).
- [x] Deps: `jszip@3.10.2`. Accept: `epubcheck` passes, RTL in Calibre/Apple Books; installers run; sizes per OS.
- [x] Risk: e-readers ignore embedded Nastaliq font; unsigned macOS build blocked by Gatekeeper.

## M11 — Application menu, commands, palette, context menus
- [x] Goal: a native menu bar on all three OSes; menu, shortcuts, palette and context menus run one typed command registry.
- [x] Files: `src/shared/commands.ts` (ids, en/ur labels, groups, shortcuts) + test; `src/main/menu.ts` (template from
  renderer state, `menu:state`, `menu:popup`, `command` event) + test; preload `api.menu`; `src/renderer/src/useCommands.ts`;
  `Palette.tsx` (command palette and keyboard shortcuts dialog); `Toolbar.tsx` (font select → Format › Typography);
  `Sidebar.tsx` and `Editor.tsx` (context menus); Insert › Scene break (`---`).
- [x] Deps: none.
- [x] Accept: menu visible on Linux and Windows, app menu on macOS; labels follow the interface language; book commands
  disabled without a book; each command runs once from menu, key or palette, also with an Urdu keyboard layout;
  toolbar has no font select; scene break round-trips and exports.
- [x] Risk: GTK menus may not mirror for Urdu; macOS key equivalents depend on the keyboard layout.

## M12 — Writing tools
- [x] Goal: find and replace, outliner, inspector with book and chapter notes, statistics, session goal, typewriter mode.
- [x] Files: find/replace on ProseMirror text (chapter) and on parsed chapter files (book, after a flush, with a preview);
  outliner from `OpenedBook` + `chapterWords`; `notes/book.md`, `notes/chapters/0001.md` via path-checked IPC.
- [x] Deps: none.
- [x] Accept: replacement keeps marks, lang/dir and ZWNJ; notes never exported, counted or searched; goal counts deletions.
- [x] Risk: a match across formatting boundaries; replacing in a chapter another program changed.

## M13 — Snapshots and import
- [x] Goal: chapter snapshots with compare and safe restore; Markdown and plain-text import.
- [x] Files: `.rosewarq/snapshots/0001/<time>.md` (atomic; restore snapshots the current text first); small line diff;
  import preview, new chapter ids, atomic `book.json`, index update.
- [x] Deps: none.
- [x] Accept: snapshots never in chapters, counts, search or exports; restore is reversible; import never overwrites.
- [x] Risk: snapshot folders growing large (no automatic pruning).

## M14 — CI recovery and test infrastructure
- [x] Goal: CI green on the configured gates again, E2E that does not take the desktop's keyboard, and the small
  reliability fixes left from earlier reviews; no new features, no version change.
- [x] Files: `vitest.config.mts` `dom` project (headless Chromium) with `compose`, `flow` and `menus` tests;
  `references/store.ts` (save queue out of its hook); `scripts/e2e-headless.sh` (`test:e2e:headless`, Xvfb);
  `recent-books`, `navigator` and `titlebar` test fixes; welcome preview fonts; references conflict focus; scene moves
  off for an unknown position.
- [x] Deps: `@vitest/browser-playwright@5.1.2` (dev; Playwright's Chromium for tests only).
- [ ] Accept: `npm run test:coverage` passes the unchanged thresholds; CI `test` on 3 OSes, `e2e` and `smoke` pass after
  the push; three full headless E2E runs in a row pass; Linux build size and memory reported.
- [x] Risk: layout tests in Playwright's Chromium, not Electron's; Xvfb needed for headless E2E; real Urdu input
  methods are still checked by hand.
