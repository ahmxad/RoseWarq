# 1. RoseWarq paginates the book itself and prints those pages

Date: 2026-12-13. Status: accepted.

## Context
Compile Studio needs page numbers in several styles per section, running heads with the chapter
title, free-positioned text frames, chapter-opening and blank-page exceptions, and a preview that
is the PDF. Chromium's CSS paged media (`@page` margin boxes, named pages) has fixed margin-box
slots, no per-page variables beyond the page counter, and no way to read back which content landed
on which page. The PDF was made by `printToPDF` on chapter HTML, so nobody knew the pages.

## Decision
The renderer flows each part's HTML into fixed-size page `div`s (`compile/flow.ts`): blocks are
added one at a time; an overflowing block is split at the first line that does not fit (binary
search over logical character offsets, `Range.extractContents`, which keeps `dir`, `lang`, lists
and marks). A pure planner numbers the pages and picks their layouts; frames are drawn on each
page with fields filled. The preview shows these page elements; PDF export prints the same
elements with `@page { size: W H; margin: 0 }` and `printToPDF({ preferCSSPageSize: true })`.

A spike (2026-12-13) printed 16 composed A5 pages of mixed Urdu and English to 16 PDF pages of
the same size with the same text on each page, once the fonts were loaded before measuring.

## Consequences
- Preview and PDF are the same layout; the only difference is screen against print rasterising.
- Fonts must be loaded (`document.fonts.load`) before a compile measures anything.
- DOCX and EPUB cannot reuse the pages: Word and e-readers paginate themselves. They read the same
  settings and say what they cannot keep (`unsupported()`).
- No dependency is added; pagination is our code to maintain.
