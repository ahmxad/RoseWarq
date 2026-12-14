# 3. Scenes are marked sections of their chapter's file

Date: 2026-12-13. Status: accepted.

## Context
Chapters need scenes: each with a stable id, a title, its own text, an order, word counts and links
to references. Every existing book has chapters with no scenes, and their text must never be lost,
duplicated or rewritten to open them. Snapshots, restore, Replace All, import, search, word counts
and the compile all work on chapter files.

## Decision
A scene starts at a marker line in the chapter file:
`<!-- rw scene id=k3f9a2b1 title="Arrival" -->`. A chapter with no marker is a plain chapter, read
and written as before. When a plain chapter gets its first scene, one marker goes at the top of its
body, so the old text becomes Scene 1 in one atomic write of the same file.

The editor shows the whole chapter, with a divider for each scene (Scrivener's Scrivenings). Scene
commands are editor transactions, so undo, autosave and the changed-on-disk check stay as they are.
A guard keeps the dividers: only scene commands may remove one, and a paste never copies one.

A book whose chapters contain a marker has `formatVersion: 2`. Main raises it before the first such
write, so a RoseWarq from before scenes refuses the book instead of showing markers as text.

## Considered options
- **A file per scene** (`chapters/0001/…`): every chapter-file feature (snapshots, Replace All,
  search, import, restore, `.orig`) would need a second level, and converting a chapter would move
  its text into new files: several writes that a crash can split, and two copies for a moment.
- **One scene in the editor at a time**: no guard needed, but a chapter could no longer be read and
  searched as one text, and scene commands would be file rewrites without undo.

## Consequences
- Search and word counts already ignore HTML comments, so scene titles are never counted or found.
- The compile turns scene boundaries into scene breaks; titles never print or reach the contents.
- Undoing a deleted scene brings back its text and its links (dormant meanwhile, ADR 0004); after
  the book is closed and opened again they are gone.
