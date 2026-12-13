# Compile Studio: research notes

Research for the RoseWarq compile and page layout milestone. Gathered 2026-12-13.
Every claim has a link. Where a page could not be fetched, this note says so.

## Source status

| Source | Status |
| --- | --- |
| Adobe InDesign helpx (all 5 pages asked for, plus `using/text-variables.html`) | **Not fetched.** Every request got HTTP 403. The InDesign facts below come from web search result summaries of those helpx pages. Check them before you quote them. |
| Scrivener manual PDF (`Scrivener_Manual-Mac.pdf`) | **Not fetched.** It is larger than the 10 MB fetch limit. L&L blog posts and a placeholder list were used instead. |
| Scrivener blog posts and the placeholder list | Fetched. |
| EPUB 3.4 and EPUB Reading Systems 3.4 | Fetched. |
| Electron `printToPDF`, MDN `@page` | Fetched. |
| Microsoft Learn Open XML pages (`titlePg`, `evenAndOddHeaders`, `framePr`, `pgNumType`, number formats) | Fetched. |

---

## 1. Important concepts

### 1.1 Adobe InDesign (from search summaries; direct fetch returned 403)

- **Parent pages.** A parent page holds items that repeat on every page it is applied to.
  Page number markers belong on parents because "they update everywhere those parents are applied".
  [add-page-numbers-and-markers][id-pagenum]
- **Based-on parents.** One parent can be based on another. The child inherits all of the base's
  items, and changes to the base update the child and its document pages. "Based On Parent" is set
  in Parent Options; "None" removes the base. [create-parent-pages][id-create],
  [manage-parent-items][id-manage]
- **Overriding parent items.** Ctrl+Shift click (Cmd+Shift on macOS) on a parent item makes an
  editable local copy that stays linked. Only the changed attributes stop updating. "Restore"
  removes the local copy. "Detach" breaks the link for good. A parent item can be locked against
  overrides. [manage-parent-items][id-manage]
- **Page number marker.** Insert it in a text frame on the parent (Type > Insert Special Character >
  Markers > Current Page Number). On the parent it shows the parent's prefix; on a document page it
  shows the real number. [add-page-numbers-and-markers][id-pagenum]
- **Facing pages.** With facing pages, put separate number frames on the left and right parent
  pages. [add-page-numbers-and-markers][id-pagenum]
- **Sections and numbering.** Layout > Numbering & Section Options, on a document page. "Start
  Section" marks a page as the start of a new section. The Style menu (for example Roman) applies
  only to the current section. The start number is always typed as an Arabic numeral. Clearing
  "Start Section" removes the section. [document-numbering-options][id-numbering]
- **Running headers via text variables.** The "Running Header (Paragraph Style)" variable takes text
  from the first or last paragraph of a chosen style on the page. If there is none on the page, it
  uses an earlier one. The variable is placed in a header or footer on a parent page.
  [create-running-headers-footers][id-running], [text-variables][id-textvars]
- **Last Page Number.** Used for "Page X of Y". Its Scope is the section or the whole document.
  It shows the last page *number*. It does not count pages. [text-variables][id-textvars]
- **First-page exceptions.** The summaries did not cover this. The InDesign way to do it is a
  different parent, or "None", on that page. Not verified, because the pages could not be fetched.

### 1.2 Scrivener Compile

- **Content is separate from output.** Writers format text any way they like. Compile overrides that
  formatting "depending on the output requirements". [Redesigning Compile][scr-redesign]
- **Compile Formats are reusable.** Formats are project-agnostic, so one format can serve many
  projects. Project choices (contents, metadata) are set apart from the format.
  [Redesigning Compile][scr-redesign]
- **Section Types vs Section Layouts.** A Section Type says what a document *is* (chapter heading,
  scene). It belongs to the project. A Section Layout says how it *looks*. It belongs to the
  Compile Format. At compile time the user assigns a layout to each type.
  [Redesigning Compile][scr-redesign], [Using Section Layouts][scr-layouts]
- **Default types by structure.** Types can be assigned by outline level (folder level 1, file
  level 2, and so on), so most documents need no manual setting. [Using Section Layouts][scr-layouts]
- **Layouts include page breaks and numbering.** The default Chapter Heading layout adds a page break
  and a "Chapter One" title. The "As-Is" layout keeps editor formatting.
  [Using Section Layouts][scr-layouts]
- **Front and back matter.** These live in folders outside the Manuscript folder. Compile has "Add
  front matter" and "Add back matter" options with a chosen sub-folder, one per output (manuscript,
  paperback, ebook). The main text stays the same. [Front and back matter][scr-front]
- **Placeholders.** `<$p>` is the current page number in a header or footer. `<$p-r>` and `<$P-R>`
  give lower and upper Roman numerals, "mainly intended for use on front matter pages".
  `<$pagecount>` works only in headers and footers. `<$pageGroupTitle>` is the title of the document
  after the most recent page break, so it gives chapter titles in headers. `<$BLANK_PAGE>` keeps a
  page blank on purpose. Only some placeholders work in headers and footers.
  [Placeholder list][scr-placeholders] (a PDF hosted on the L&L forum; it reads like Scrivener's own
  placeholder reference, but the manual itself could not be fetched to confirm).
- **Where headers and footers are set.** Per search summaries of L&L forum threads, they sit in the
  Compile Format under Page Settings > Header & Footer Text. Forum posts are not primary sources.
  [forum thread][scr-forum-hf]

### 1.3 EPUB 3.4 and EPUB Reading Systems 3.4

- **Status.** EPUB 3.4 is a W3C Candidate Recommendation Draft dated 3 December 2026.
  [EPUB 3.4][epub34] EPUB Reading Systems 3.4 is a Candidate Recommendation Draft dated
  21 July 2026. [EPUB RS 3.4][epubrs34]
- **Layouts.** `rendition:layout` is `reflowable` (the default), `pre-paginated` (each spine item is
  one page), or `roll` (fixed-layout documents in a continuous scroll). [EPUB 3.4 §6.2, §6.3][epub34]
- **Fixed-layout size.** XHTML fixed-layout documents take their size from a required
  `viewport` meta `width` and `height`. [EPUB 3.4 §7.3.2][epub34] Reading systems size the initial
  containing block from it and clip content outside it. [EPUB RS 3.4 §7.3.1][epubrs34]
- **Reflowable is required, pagination is not.** Reading systems "MUST support reflowable layouts".
  Dynamic pagination is optional. For pre-paginated content they must make exactly one page per
  spine item and should not add margins, headers or footers. [EPUB RS 3.4 §6.1][epubrs34]
- **User styles.** Reading systems "MAY allow users to set default themes and style preferences"
  that change the publication's design. [EPUB RS 3.4 §7.4.1][epubrs34]
- **page-progression-direction.** An attribute on `spine`: `ltr`, `rtl` or `default`. It "sets the
  global direction in which the content flows". `default` means the reading system chooses.
  [EPUB 3.4 §5.8.1][epub34]
- **toc nav.** Exactly one `toc nav` is required. [EPUB 3.4 §8.2, §8.4.2][epub34]
- **page-list nav.** Optional. "The page list provides navigation to static page boundaries in the
  content." Page breaks are marked with `epub:type="pagebreak"` and `role="doc-pagebreak"`.
  [EPUB 3.4 §8.2, §8.4.3][epub34] Reading systems *should* (not must) offer navigation to it.
  [EPUB RS 3.4 §8][epubrs34]
- **landmarks nav.** Optional. Each link must have an `epub:type`; `bodymatter` and `toc` are advised.
  [EPUB 3.4 §8.4.4][epub34]
- **epub:type.** Whitespace-separated structural semantics, not allowed on `head`. It does not help
  accessibility the way ARIA roles do. [EPUB 3.4 §7.1.3.1, §7.4.3.2][epub34]

### 1.4 Chromium printing (Electron and CSS)

- `printToPDF` options: `pageSize` takes a name or `{ width, height }` in inches; `margins` default
  to 1 cm each; `preferCSSPageSize` defaults to `false`, and then "content is scaled to fit the
  paper"; `printBackground` defaults to `false`; `displayHeaderFooter` with `headerTemplate` and
  `footerTemplate` uses classes `date`, `title`, `url`, `pageNumber`, `totalPages`;
  `generateTaggedPDF` and `generateDocumentOutline` are experimental.
  [Electron webContents][electron]
- `@page` sets `size` and `margin`, has `:first`, `:left`, `:right`, `:blank`, and named pages via the
  `page` property. MDN lists `@page` as Baseline 2024. It lists margin boxes (`@top-center` and so
  on) but the fetched text gave no Chrome version for them. [MDN @page][mdn-page]

### 1.5 Word (DOCX, ISO/IEC 29500 via Microsoft Learn)

- **`titlePg`** (on `sectPr`): the section uses a separate first-page header and footer. If it is
  true and no first-page header exists, a blank one is used. [TitlePage][ms-titlepg]
- **`evenAndOddHeaders`** (in `settings`, so document-wide): odd and even pages use different
  headers. Pages are counted "starting from one, regardless of the page numbering settings for the
  section". [EvenAndOddHeaders][ms-evenodd]
- **`pgNumType`** (on `sectPr`): page numbering for the section; `w:start` restarts, `w:fmt` sets the
  format. [PageNumberType][ms-pgnum]
- **Number formats** include `decimal`, `lowerRoman`, `upperRoman`, `arabicAbjad`, `arabicAlpha`,
  `hindiNumbers`. There is **no Urdu or Extended Arabic-Indic digit format**.
  [NumberFormatValues][ms-numfmt]
- **`framePr`** makes a paragraph part of a text frame with a size and position (`w`, `h`, `x`, `y`,
  `hAnchor`, `vAnchor`, `wrap`). Adjacent paragraphs with identical `framePr` share one frame. The
  frame is anchored to the next non-frame paragraph. [FrameProperties][ms-framepr]
- **Fields.** Word has `NUMPAGES` and `SECTIONPAGES` fields. [List of field codes][ms-fields]
  The vendored `docx` 9.16.2 library exposes them as `PageNumber.TOTAL_PAGES` ("total number of
  pages in the document") and `PageNumber.TOTAL_PAGES_IN_SECTION`, plus `frame` paragraphs,
  `titlePage` and `evenAndOddHeaderAndFooters`
  (local source: `node_modules/docx/dist/index.d.ts`).

---

## 2. Useful interaction patterns for a simple author-facing tool

1. **Write once, lay out later** (Scrivener). Chapters stay plain text. Page design lives in
   reusable layouts applied at compile time. [scr-redesign]
2. **Assign by kind, not by page** (Scrivener section types; InDesign parents). The author says
   "chapter opener uses layout X". Pages follow. [scr-layouts], [id-create]
3. **One base layout, small variations** (InDesign "Based On Parent"). "Chapter opener" is based on
   "Body page" and only hides the running header. Edits to the base flow down. [id-create]
4. **Show inherited items, make them clearly inherited** (InDesign shows parent items with a dotted
   border and needs a deliberate action to override). [id-manage] RoseWarq: inherited frames are
   shown dimmed and are hidden with one toggle, not edited in place.
5. **Fields, not typed numbers** (InDesign markers, Scrivener placeholders). The author types
   `{page}` once in a layout frame. [id-pagenum], [scr-placeholders]
6. **Sections own numbering** (InDesign sections, Word `pgNumType`). Roman front matter, then
   Arabic from 1 for the main text. [id-numbering], [ms-pgnum]
7. **Per-output front matter** (Scrivener). Keep the option in mind; not needed now. [scr-front]
8. **Preview is the output.** Not taken from a source; it follows from RoseWarq's design below.

---

## 3. Format-specific technical limitations

### 3.1 PDF via Chromium `printToPDF`

- Default margins are 1 cm and default page size is Letter. RoseWarq must pass the book's page size
  and zero margins, or the page divs get shrunk or cut. [electron]
- Without `preferCSSPageSize`, content is scaled to fit the paper. Set `@page { size; margin: 0 }`
  to match the page div and turn `preferCSSPageSize` on. [electron], [mdn-page]
- `printBackground` is off by default. Turn it on if any frame has a fill. [electron]
- The built-in header and footer templates only know `pageNumber` and `totalPages` of the printed
  PDF. They cannot do section numbering, Roman or Urdu digits, or chapter titles. RoseWarq draws
  its own frames inside each page div, so keep `displayHeaderFooter` off. [electron]
- Each page div must end with a forced page break and be exactly one sheet tall, so one div is one
  PDF page. This is a design rule, not a sourced fact; it needs an E2E test.
- Tagged PDF and outline are experimental. Do not promise accessible PDF. [electron]

### 3.2 DOCX (Word sections, fields, frames)

- Word paginates itself. RoseWarq cannot force its own page breaks inside paragraphs. DOCX pages
  will not match the PDF line for line.
- Front, main and back matter map to Word sections. Each gets `pgNumType` with `start` and `fmt`.
  [ms-pgnum]
- **Urdu digits:** OOXML has no Urdu number format. [ms-numfmt] Write `decimal` and treat Urdu
  digits in Word page numbers as a known gap. How Word shapes digits in RTL text was not
  researched; test it in Word before promising anything.
- `{pages}` → `NUMPAGES` counts the whole document; a "Page X of Y" per section needs
  `SECTIONPAGES`. [ms-fields] Decide per field and say which in the UI tooltip.
- `{chapter}` and `{section}` titles: no field was researched that pulls a chapter title into a
  header (Word has `STYLEREF`, but it was not fetched). Simplest safe path: one Word section per
  chapter with the title written into that section's header as plain text.
- First page: `titlePg` per section. Even and odd: `evenAndOddHeaders` is document-wide, not
  per section, and counts from 1 in each section regardless of numbering. [ms-titlepg], [ms-evenodd]
- Free-positioned text frames → `framePr` paragraphs. They are anchored to the next normal
  paragraph, so they flow with text and are not true page-fixed objects outside headers. Use them
  inside headers and footers (where page-relative position is stable) and for title pages.
  [ms-framepr]
- A layout's frame that is not in the header or footer band cannot repeat on every page in Word
  unless it goes into the header part. Put repeating frames in the header part even if they sit
  low on the page.

### 3.3 EPUB: reflowable vs fixed

- Reflowable is the default and the only layout reading systems must paginate on their own.
  Dynamic pagination is optional. [epubrs34]
- Reflowable EPUB **cannot promise** fixed frame positions, running headers, footers, or physical
  page numbers. The reading system controls the page, and users may change styles. [epubrs34]
- So page layouts, frames and fields do not apply to EPUB. Section boundaries become spine items,
  and `toc nav` (required) plus `landmarks` (`toc`, `bodymatter`) carry the structure. [epub34]
- Set `page-progression-direction="rtl"` for Urdu books, `ltr` for English. [epub34]
- `page-list` only points to "static page boundaries" marked with `pagebreak` in the content, and
  reading systems only *should* show it. It would tie EPUB to one print edition. [epub34], [epubrs34]
- Fixed layout (`pre-paginated`) would keep positions but needs one XHTML file per page with a
  viewport size, and gets scaled to the screen. That defeats reflow for long Urdu text on phones.
  [epub34], [epubrs34]

---

## 4. Recommended RoseWarq architecture

This matches the design already chosen. The sources above support it.

### 4.1 Pagination in the DOM

- Flow each chapter's HTML into fixed-size page divs. When a block overflows the text area, split it
  with `Range.extractContents` at the last line that fits and carry the rest to the next page.
- Pagination runs in the renderer with the real fonts (Noto Nastaliq Urdu, Lora), so Nastaliq line
  heights and bidi are what Chromium draws. The preview shows these same divs, and PDF prints them.
  This is the one source of truth that Chromium's own header templates cannot give. [electron]

### 4.2 Page layouts (parent-page equivalent)

- A **page layout** has a name, an optional `basedOn` (one chain, no cycles), and a list of text
  frames. Page size and margins are one setting for the whole book. Like InDesign "Based On Parent", a layout inherits all frames
  of its base. [id-create], [id-manage]
- A layout can **hide** an inherited frame (for example, a chapter opener hides the running header).
  No per-frame override and no detach: this keeps InDesign's dotted-border rule simple. A whole
  page can use another layout (anchored to a chapter and its nth page). [id-manage]
- Facing pages without separate left/right layouts: a frame is placed from the inside or outside
  edge, so it mirrors by itself, and can be limited to odd or even pages. [id-pagenum]
- First-page exception: assign a different layout to a section's first page (or a chapter's first
  page). This is how InDesign does it with a different parent, and it maps to Word's `titlePg`.
  [ms-titlepg]

### 4.3 Text frames and fields

- A frame has a position, size, alignment, direction and text with fields:
  `{page} {pages} {book} {author} {chapter} {section} {date}`.
- `{page}` uses the section's numbering style. `{pages}` is the last page number of the page's
  section, like InDesign's Last Page Number with section scope, so "12 of 240" counts the body
  only. [id-textvars]
- `{chapter}` is the title of the chapter that owns the page (like `<$pageGroupTitle>`).
  [scr-placeholders]

### 4.4 Sections

- Three sections: front, main, back. Each has a numbering style (`arabic`, `lower-roman`,
  `upper-roman`, `urdu`) and a restart flag with a start number, like InDesign Numbering & Section
  Options and Word `pgNumType`. [id-numbering], [ms-pgnum]
- Each section picks a default layout and an opener layout; this is Scrivener's "assign layout to
  type" pattern, cut down to three fixed types. [scr-layouts]

### 4.5 Exporters

| Output | Mapping |
| --- | --- |
| Preview | The paginated page divs. |
| PDF | Same page divs; `printToPDF` with `preferCSSPageSize: true`, zero margins, `printBackground: true`, `displayHeaderFooter: false`. [electron] |
| DOCX | Front/main/back (and chapters, if needed for `{chapter}`) → Word sections with `pgNumType`. Layout frames → header/footer parts with `framePr` paragraphs. `{page}` → `PAGE`, `{pages}` → `NUMPAGES`. Opener layout → `titlePg`. Left/right → `evenAndOddHeaders` (document-wide). `urdu` style → `decimal` (known gap). [ms-titlepg], [ms-evenodd], [ms-framepr], [ms-pgnum], [ms-numfmt] |
| EPUB | Reflowable. Layouts and frames ignored. `toc nav`, `landmarks`, `page-progression-direction` by book language. [epub34] |

---

## 5. Excluded from this milestone

- **Fixed-layout EPUB.** One file per page, scaled to the screen; bad for long Urdu text.
  [epub34], [epubrs34]
- **EPUB page-list.** Optional, only "should" be shown, and ties the EPUB to one print edition.
  [epub34], [epubrs34]
- **Cover images.** Scrivener handles covers per output format; not needed for page layouts now.
  [scr-front]
- **Drop caps.** Word has them in `framePr` (`dropCap`), but they add a second frame type.
  [ms-framepr]
- **Bleed and crop marks.** `printToPDF` has no option for them. [electron]
- **Per-paragraph style system.** Scrivener warns that body styles can hide layout formatting;
  keep one body style. [scr-layouts]
- **InDesign-like threaded frames.** Only the main text area flows; layout frames hold fields and
  short text.
- **Detaching or editing** an inherited frame on one page. [id-manage]

---

## 6. References

InDesign (HTTP 403 on direct fetch; facts from search summaries):

- [id-create]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-and-manage-parent-pages/create-parent-pages.html
- [id-manage]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-and-manage-parent-pages/manage-parent-items.html
- [id-pagenum]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/page-numbers-chapters-and-sections/add-page-numbers-and-markers.html
- [id-numbering]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/page-numbers-chapters-and-sections/document-numbering-options.html
- [id-running]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/page-numbers-chapters-and-sections/create-running-headers-footers.html
- [id-textvars]: https://helpx.adobe.com/indesign/using/text-variables.html
- Not reached at all: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-and-manage-parent-pages/about-parent-pages.html

Scrivener:

- [scr-redesign]: https://www.literatureandlatte.com/blog/scrivener-3-redesigning-compile
- [scr-layouts]: https://www.literatureandlatte.com/blog/using-section-layouts-to-compile-your-scrivener-project
- [scr-front]: https://www.literatureandlatte.com/blog/how-to-use-front-and-back-matter-when-you-compile-your-scrivener-projects
- [scr-placeholders]: https://forum.literatureandlatte.com/uploads/short-url/dGWrmCx2JRStsWXHZG9rkT5YWIj.pdf
- [scr-forum-hf] (forum, search summary only): https://forum.literatureandlatte.com/t/modifying-headers-and-footers-in-compile/41095
- Manual (too large to fetch): https://www.literatureandlatte.com/docs/Scrivener_Manual-Mac.pdf

EPUB:

- [epub34]: https://www.w3.org/TR/epub-34/
- [epubrs34]: https://www.w3.org/TR/epub-rs-34/

Chromium and CSS:

- [electron]: https://www.electronjs.org/docs/latest/api/web-contents#contentsprinttopdfoptions
- [mdn-page]: https://developer.mozilla.org/en-US/docs/Web/CSS/@page

Word / Open XML:

- [ms-titlepg]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.titlepage
- [ms-evenodd]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.evenandoddheaders
- [ms-pgnum]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.pagenumbertype
- [ms-numfmt]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.numberformatvalues
- [ms-framepr]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.frameproperties
- [ms-fields] (field names only): https://support.microsoft.com/en-us/word/list-of-field-codes-in-word

[id-create]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-and-manage-parent-pages/create-parent-pages.html
[id-manage]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-and-manage-parent-pages/manage-parent-items.html
[id-pagenum]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/page-numbers-chapters-and-sections/add-page-numbers-and-markers.html
[id-numbering]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/page-numbers-chapters-and-sections/document-numbering-options.html
[id-running]: https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/page-numbers-chapters-and-sections/create-running-headers-footers.html
[id-textvars]: https://helpx.adobe.com/indesign/using/text-variables.html
[scr-redesign]: https://www.literatureandlatte.com/blog/scrivener-3-redesigning-compile
[scr-layouts]: https://www.literatureandlatte.com/blog/using-section-layouts-to-compile-your-scrivener-project
[scr-front]: https://www.literatureandlatte.com/blog/how-to-use-front-and-back-matter-when-you-compile-your-scrivener-projects
[scr-placeholders]: https://forum.literatureandlatte.com/uploads/short-url/dGWrmCx2JRStsWXHZG9rkT5YWIj.pdf
[scr-forum-hf]: https://forum.literatureandlatte.com/t/modifying-headers-and-footers-in-compile/41095
[epub34]: https://www.w3.org/TR/epub-34/
[epubrs34]: https://www.w3.org/TR/epub-rs-34/
[electron]: https://www.electronjs.org/docs/latest/api/web-contents#contentsprinttopdfoptions
[mdn-page]: https://developer.mozilla.org/en-US/docs/Web/CSS/@page
[ms-titlepg]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.titlepage
[ms-evenodd]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.evenandoddheaders
[ms-pgnum]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.pagenumbertype
[ms-numfmt]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.numberformatvalues
[ms-framepr]: https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.frameproperties
[ms-fields]: https://support.microsoft.com/en-us/word/list-of-field-codes-in-word
