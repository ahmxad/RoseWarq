# 4. References are an index file and one note file each, linked by ids

Date: 2026-12-13. Status: accepted.

## Context
Characters, locations and notes need a name, aliases, freeform notes in Urdu and English, and links
to chapters and scenes that survive renames and reordering. novelWriter links them with `@tag`
lines written in the text; RoseWarq keeps the prose free of syntax.

## Decision
`notes/references.json` holds each reference's id, kind, name, aliases and links
(`{ chapter, scene? }` by id). It is checked whole: a damaged or newer file is shown and never
written. Each reference's notes are `notes/references/<id>.md`, read and written like book notes,
so the same editor gives each paragraph its own direction. Saving the index drops links whose
chapter or scene is gone and removes the note files of deleted references.

## Considered options
- **One Markdown file per reference with links in its front matter**: readable in other editors,
  but adding a link from the Inspector would write the file the notes editor has open.
- **Notes inside the JSON**: one file, but every keystroke rewrites every reference.
