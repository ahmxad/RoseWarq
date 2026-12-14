# Glossary

Words used in the code and in the interface. Compiling a book is in the second table.

## Book and navigator

| Term | Meaning |
|---|---|
| Workspace toolbar | The row under the menu bar while a book is open: panel toggles, the chapter and scene, Library, Export, Focus, Settings. Not the formatting toolbar. |
| Book Navigator | The panel beside the manuscript: Manuscript, References, and the Final Preview button. The only binder. _Avoid_: sidebar, binder (old name). |
| Manuscript | The chapters in book order: what the reader gets. Never references or notes. |
| Chapter | One file in `chapters/`, with a stable id, a title, a synopsis and a status. The unit that is numbered, compiled and snapshotted. |
| Plain chapter | A chapter that has no scenes. Every chapter written before scenes existed is one. |
| Scene | A part of a chapter's text with a stable id and a title, in an order inside its chapter. Never moves to another chapter. The reader does not see its title. |
| Scene break | The mark between two scenes in the finished book (and the writer's own `---` in the text). |
| Reference | A Character, Location or Note that supports the story: name, aliases and freeform notes. Never part of the manuscript, word counts, search or exports. _Avoid_: entity, tag, codex entry. |
| Character | A reference for a person in the story. |
| Location | A reference for a place in the story. |
| Note | A reference for research or anything else. Not the same as **chapter notes** and **book notes** in the Inspector. |
| Link | A writer-made association from a reference to a chapter or a scene, by their ids. Never inferred from the text. _Avoid_: tag, mention. |
| Dormant link | A link to a scene or chapter not in the manuscript now (a deleted scene). Kept in the file but not shown or counted, so Undo brings it back; dropped when the book opens. |
| Backlink | A link as the reference's page lists it: the chapter or scene it is linked to. |
| Final Preview | The Compile Studio opened on its Preview tab, from the navigator. Not a second preview. |

## Compiling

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

## Urdu terms

The interface uses one Urdu word for each term, everywhere it appears.

| English | Urdu | Note |
|---|---|---|
| Chapter | باب | |
| Scene | منظر | The usual word for a scene in Urdu fiction and drama. |
| View (menu) | دیکھیں | Not منظر, which is Scene. An imperative, like داخل کریں (Insert). |
| Book Navigator | کتاب کا نقشہ | |
| References | حوالہ جات | |
| Final Preview | حتمی جائزہ | |
