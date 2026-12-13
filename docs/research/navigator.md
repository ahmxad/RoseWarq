# Book Navigator: research notes

Question: how do professional writing apps organise chapters → scenes and reference material
(characters, locations, notes), and how do they link references to chapters and scenes
(backlinks)? What should a simple RoseWarq Book Navigator learn from them?
Gathered 2026-12-13. Every claim has a link. Where a page could not be fetched, this note says so.

## Source status

| Source | Status |
| --- | --- |
| novelWriter docs (chapters and scenes, tags and references, story view, main window, editor and viewer) | Fetched. |
| Scrivener blog posts (Binder, Research folder, internal links, bookmarks, Scrivenings, Collections) | Fetched. |
| Scrivener manual PDF | **Not fetched** (over the 10 MB fetch limit; see compile-studio.md). |
| Scrivener automatic back-links | **No first-party page found.** Only an L&L forum thread; treat as unconfirmed. |
| VS Code UX guidelines (views) and Tree View API guide | Fetched. |
| Obsidian help (Backlinks, File explorer) | Fetched (`help.obsidian.md` now redirects to `obsidian.md/help`). |
| WAI-ARIA APG tree view pattern and keyboard interface page | Fetched. |

---

## 1. Findings

### 1.1 novelWriter

- **Structure comes from headings, not folders.** In a Novel root folder, `#` is a partition, `##` a
  chapter, `###` a scene, `####` a section. "It is the first heading that determines which icon
  and information is displayed in the project tree." [chapters and scenes][nw-chap]
- **Manuscript vs notes.** Novel root folders hold the manuscript; note root folders hold project
  notes. In other root folders headings "aren't treated as chapters or scenes". [nw-chap]
  Moving a document out of a Novel folder converts it to a project note. [main window][nw-main]
- **No rule on file size.** The docs do not say one document per scene or per chapter. [nw-chap]
- **Tags.** `@tag: Name` on a heading. One tag per heading, unique in the project. Metadata "is
  also associated with headings, and not the documents themselves". [tags and references][nw-tags]
- **References.** `@keyword: value1, value2` under a heading. Keywords map to note folder types:
  `@pov`, `@focus`, `@char` (Characters), `@location`, `@plot`, `@time`, `@object`, `@entity`,
  `@custom`, `@mention` (any note folder), `@story` (novel documents). [nw-tags]
- **Editor support.** Valid tags are highlighted, invalid ones get a wiggly underline; typing `@`
  on a new line auto-completes. The index can go stale: press F9 or Rebuild Index. [nw-tags]
- **Backlinks.** The viewer's References panel "contains a References tab with links to all
  documents referring back to the one you're currently viewing". In the viewer, references are
  clickable links; in the editor, Ctrl-click. [editor and viewer][nw-viewer]
- **Novel View.** An outline of headings from one Novel root, indented by heading level, with the
  open document's headings highlighted. "You cannot reorganise the entries in the novel view, or
  add any new documents"; that is done in the project tree. [nw-main]
- **Story View.** Columns of collected metadata per partition, chapter or scene, with a reference
  search box. It "depend[s] on an up to date project index". [story view][nw-story]
- **Tree basics.** Drag and drop reorders documents inside their root; root folders cannot be
  dragged (arrow buttons or Ctrl+Up/Down). Ctrl+T moves focus between tree and editor. [nw-main]

### 1.2 Scrivener (Literature & Latte)

- **Binder.** You write in the Editor and organise in the Binder; the Binder lets you "move
  elements around" and jump to any section. [Binder setups][scr-binder]
- **Draft folder holds the book.** Structure "begins in the Draft or Manuscript folder". Simplest
  setup: "new folders for chapters" and "new files for additional scenes"; some writers use one
  file per chapter. [scr-binder]
- **Fixed root folders.** "Every Scrivener project has three root folders: Draft (or Manuscript,
  in some templates), Research, and Trash." Templates add Characters, Places, Notes. The Research
  folder cannot be deleted. [Research folder][scr-research]
- **Links in text.** Select words, Link to Document, or type `[[name]]` (wikilinks, off by
  default). Clicking opens the target in a split editor. Remove Link keeps the text.
  [internal links][scr-links]
- **Bookmarks.** Document bookmarks show only on their document, in the Inspector; project
  bookmarks are global, and the Fiction template presets Characters, Places, Notes. Bookmarks are
  added by hand (drag or menu). [bookmarks][scr-bookmarks]
- **Back-links: unconfirmed.** An L&L forum answer says links leave "a backlink" in the target's
  Document Bookmarks. Forum posts are not primary sources and the manual was not fetched.
  [forum][scr-forum-back]
- **Scrivenings.** Select a folder or several documents to read and edit them "sequentially" as
  one text, with document titles and chosen separators. [Scrivenings][scr-scrivenings]
- **Collections.** "Standard Collections are simply lists of files"; Saved Search Collections are
  "a live search". [Collections][scr-collections]

### 1.3 VS Code tree views

- Do: descriptive labels and icons to tell item types apart. Don't: use tree items "as buttons to
  fire Commands", nest deeply, or "add more than three actions to an item". [UX views][vs-ux]
- View toolbar actions: "be careful not to add too many". Welcome views: only when needed, short,
  links over buttons, a button only for the primary action. [vs-ux]
- API: `view/title` menu items in group `navigation` are toolbar buttons, the rest go in `...`.
  `view/item/context` items in group `inline` show as icons on the item, the rest go in the
  context menu. `contextValue` decides which actions an item gets. [Tree View API][vs-tree]
- Welcome content shows when the view has an empty tree. [vs-tree]
- Neither page states that inline actions appear only on hover. [vs-ux], [vs-tree]

### 1.4 Obsidian

- "A backlink for a note is a link from another note to that note." **Linked mentions** come from
  real links; **unlinked mentions** are plain-text occurrences of the note's name. [Backlinks][ob-back]
- Backlinks show in a right-sidebar tab for the active note, or at the bottom of the note
  ("Backlink in document"). "Show more context" shows the whole paragraph instead of a cut line.
  [ob-back]
- File explorer toolbar: New note, New folder, sort, auto-reveal active file, expand all,
  collapse all. Right-click gives the context menu; drag moves items. [File explorer][ob-files]

### 1.5 WAI-ARIA APG tree view

- Right: open a closed node; on an open node, go to the first child. Left: close an open node; on
  a child, go to the parent. Up/Down: previous/next visible node. Home/End: first/last node.
  Enter: default action. Type-ahead is recommended (especially with more than 7 roots). `*`
  (optional) expands siblings. [APG tree][apg-tree]
- Roles: `tree` (labelled), `treeitem`, `group` for children; `aria-expanded` on parents only;
  `aria-selected` for selection. [apg-tree]
- **RTL is not covered.** The tree page only swaps keys for horizontal trees; the keyboard page
  speaks of "left to right languages" only. [apg-tree], [APG keyboard][apg-kbd]

---

## 2. Lessons for RoseWarq

1. **Two sections, fixed.** "Manuscript" (chapters, compiled) and "References" (characters,
   places, notes; never compiled). Like Scrivener's Draft vs Research and novelWriter's Novel vs
   note roots. Fixed roots, not user folders. [scr-research], [nw-main]
2. **Scenes are children of chapters, one level only.** Scrivener's chapter folder + scene files
   is the simple model. No partitions or sections. Avoid deep nesting. [scr-binder], [vs-ux]
3. **Reference kinds are a small fixed set** (Character, Place, Note), shown by icon, like
   novelWriter's folder types and Scrivener's template folders. [nw-tags], [vs-ux]
4. **Links are visual, not syntax.** novelWriter puts `@char: Name` lines in the text, needs an
   index rebuild when stale, and underlines typos. [nw-tags] Urdu prose should not carry Latin
   `@` lines that bidi-reorder and leak into compile. RoseWarq links a scene to references from a
   picker (like Scrivener's Link to Document menu) and stores them as data. [scr-links]
5. **Backlinks are a plain list.** On a reference, show "Appears in": chapter › scene items that
   open on click, like novelWriter's References tab and Obsidian's linked mentions. [nw-viewer],
   [ob-back] Computed from stored links, so there is no index to rebuild.
6. **Few actions per row.** At most three inline icons (add scene, rename, delete is plenty);
   everything else in the right-click menu. Rows are not buttons for commands. [vs-ux], [vs-tree]
7. **Pinned toolbar actions.** Section headers carry "New chapter" / "New reference" buttons,
   like VS Code `view/title` navigation actions and Obsidian's toolbar. [vs-tree], [ob-files]
8. **Empty state.** A short welcome line with one primary button ("Add first chapter"). [vs-ux]
9. **Keyboard per APG.** Roving focus, Up/Down, Home/End, Left/Right expand/collapse and parent,
   Enter opens, type-ahead. [apg-tree] For Urdu UI (`dir="rtl"`), mirror Left/Right so "toward
   the children" follows the indent side. This is a RoseWarq decision; the APG does not say it.
   [apg-kbd]
10. **Reorder in the navigator.** A keyboard move (RoseWarq's existing Alt+Up/Down; novelWriter uses
    Ctrl+Up/Down for roots) and menu items, so reordering does not need a mouse; drag later. [nw-main]
11. **Highlight the open item** and keep it revealed, like novelWriter's Novel View and Obsidian's
    auto-reveal. [nw-main], [ob-files]

---

## 3. Prototype (2026-12-13)

A throwaway HTML prototype (not kept in the repo) drew two navigators with the real theme tokens in
Sepia and Midnight (Paper's tokens failed to load there), English and Urdu, at 232 px and 200 px:

- **A**: one tree, `MANUSCRIPT` (chapters with nested scenes) then `REFERENCES` (Characters,
  Locations, Notes), and Final Preview pinned in a footer.
- **B**: a segmented "Manuscript | References" switch at the top, one list at a time, the same footer.

Chosen: **A**. Both fit at 200 px, and indentation and the chevron mirror correctly in Urdu. B gives
the chapters about four more rows, but it hides the references behind a switch, so a writer can no
longer see both while linking, and it adds a control. In A the references start below the chapters
of a long book, so a scroll is needed to reach them. Collapsed chapters by default keep that short.

## 4. Not adopted

- **Story View / Outliner columns, CSV export** of metadata. [nw-story]
- **POV, focus, plot, timeline, object, entity tags** and custom keywords. [nw-tags]
- **Partitions and sections** below/above chapter and scene. [nw-chap]
- **Heading-driven structure** (structure inferred from `#` levels in text). [nw-chap]
- **Collections** and saved searches. [scr-collections]
- **Scrivenings across chapters.** RoseWarq adopts it only within a chapter: the editor shows all
  of a chapter's scenes as one text, with a divider for each (docs/adr/0003). [scr-scrivenings]
- **Project and document bookmarks**, external file links, research file import. [scr-bookmarks],
  [scr-research]
- **Wikilinks and in-text hyperlinks** between documents. [scr-links]
- **Unlinked mentions** (name search across the book). [ob-back]
- **Graph view, timelines**, a scene corkboard (RoseWarq's corkboard stays per chapter), sort options, multi-select, expand-all `*`. [ob-files],
  [apg-tree]

---

## 5. References

- [nw-chap]: https://novelwriter.io/docs/usage/chapters_and_scenes.html
- [nw-tags]: https://novelwriter.io/docs/usage/tags_and_references.html
- [nw-story]: https://novelwriter.io/docs/user_interface/story_view.html
- [nw-main]: https://novelwriter.io/docs/user_interface/main_window.html
- [nw-viewer]: https://novelwriter.io/docs/user_interface/editor_viewer.html
- [scr-binder]: https://www.literatureandlatte.com/blog/different-ways-of-setting-up-scriveners-binder-for-your-projects
- [scr-research]: https://www.literatureandlatte.com/blog/use-scriveners-research-folder-to-store-information-about-your-project
- [scr-links]: https://www.literatureandlatte.com/blog/how-to-use-internal-links-in-scrivener-projects
- [scr-bookmarks]: https://www.literatureandlatte.com/blog/use-bookmarks-in-scrivener-projects-to-link-to-internal-and-external-files
- [scr-scrivenings]: https://www.literatureandlatte.com/blog/view-and-edit-multiple-documents-with-scrivenings
- [scr-collections]: https://www.literatureandlatte.com/blog/how-to-use-scriveners-collections-to-access-groups-of-files-or-search-results-quickly
- [scr-forum-back] (forum, not primary): https://forum.literatureandlatte.com/t/backlink/137693
- [vs-ux]: https://code.visualstudio.com/api/ux-guidelines/views
- [vs-tree]: https://code.visualstudio.com/api/extension-guides/tree-view
- [ob-back]: https://obsidian.md/help/plugins/backlinks
- [ob-files]: https://obsidian.md/help/plugins/file-explorer
- [apg-tree]: https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
- [apg-kbd]: https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/

[nw-chap]: https://novelwriter.io/docs/usage/chapters_and_scenes.html
[nw-tags]: https://novelwriter.io/docs/usage/tags_and_references.html
[nw-story]: https://novelwriter.io/docs/user_interface/story_view.html
[nw-main]: https://novelwriter.io/docs/user_interface/main_window.html
[nw-viewer]: https://novelwriter.io/docs/user_interface/editor_viewer.html
[scr-binder]: https://www.literatureandlatte.com/blog/different-ways-of-setting-up-scriveners-binder-for-your-projects
[scr-research]: https://www.literatureandlatte.com/blog/use-scriveners-research-folder-to-store-information-about-your-project
[scr-links]: https://www.literatureandlatte.com/blog/how-to-use-internal-links-in-scrivener-projects
[scr-bookmarks]: https://www.literatureandlatte.com/blog/use-bookmarks-in-scrivener-projects-to-link-to-internal-and-external-files
[scr-scrivenings]: https://www.literatureandlatte.com/blog/view-and-edit-multiple-documents-with-scrivenings
[scr-collections]: https://www.literatureandlatte.com/blog/how-to-use-scriveners-collections-to-access-groups-of-files-or-search-results-quickly
[scr-forum-back]: https://forum.literatureandlatte.com/t/backlink/137693
[vs-ux]: https://code.visualstudio.com/api/ux-guidelines/views
[vs-tree]: https://code.visualstudio.com/api/extension-guides/tree-view
[ob-back]: https://obsidian.md/help/plugins/backlinks
[ob-files]: https://obsidian.md/help/plugins/file-explorer
[apg-tree]: https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
[apg-kbd]: https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/
