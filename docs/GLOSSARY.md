# Glossary

Words used for compiling a book, in the code (`src/shared/compile.ts`, `src/renderer/src/compile/`)
and in the interface.

| Term | Meaning |
|---|---|
| Compile Studio | The view where the writer sets how the finished book looks and previews it. |
| Compile settings | `.rosewarq/compile.json`: the book's **format** and **matter**. Never in `book.json` or chapter files. |
| Format | Page setup, typography, chapter openings, sections, page layouts and overrides. What a **preset** holds; usable for any book. |
| Preset | A named format: built in, or saved by the writer in `userData/compile-presets.json` and exported as a `.json` file. |
| Matter | The book's own extras: author and the front and back matter items. Not part of a preset. |
| Matter item | A generated part before or after the chapters (title page, copyright, dedication, contents, preface, appendix…). Never a chapter: not in the binder, word counts, search or snapshots. |
| Part | One unit that flows onto pages: a matter item or a chapter. |
| Section | Front matter, main (the chapters) or back matter. Each has its page number style, restart and layouts. |
| Page layout | A reusable page design with text frames (InDesign's parent page). Can be **based on** another layout and hide frames it inherits. |
| Role | What a page is in its part: **opening** (first page), **body** (the rest) or **blank** (inserted so a part starts on an odd page). Each section maps roles to layouts. |
| Override | One page (the nth page of a chapter) that uses another layout. Reported when it no longer matches a page. |
| Text frame | A positioned box of text on a layout. Placed from an **anchor** edge (left, right, centre, inside, outside; top or bottom), so inside/outside frames mirror on facing pages. |
| Field | `{page}`, `{pages}`, `{book}`, `{author}`, `{chapter}`, `{section}`, `{date}`, `{year}` in a frame or matter text, filled in per page. `{pages}` is the last page number of the page's section. |
| Odd / even page | Page numbering parity counted over the whole book. Odd pages are rectos; in a right-to-left book they sit on the left of a spread. |
| Flow | Splitting a part's HTML into page-sized content boxes (`compile/flow.ts`). |
| Composition | The result of a compile: page elements and warnings. The preview shows it and PDF prints it. |
| Adapter | The code that turns compile settings into one export format: PDF (prints the composition), DOCX, EPUB. |
