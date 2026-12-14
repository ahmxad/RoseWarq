# 5. Menus, workspace controls and formatting each get their own row

Date: 2026-12-14. Status: accepted.

## Context
The title bar held the menus, the book's title and chapter, and eight workspace buttons, so it had
no clear order. Two layouts were compared: (A) the single row as it was, and (B) the menus alone in
the title bar with the buttons in a row under it, as VS Code and Obsidian keep window chrome apart
from view controls (`docs/research/toolbars.md`).

## Decision
B. Row 1 (`.titlebar`, moves the window): logo, menus, the book's title. Row 2 (`.workspace-bar`,
`role=toolbar` "Workspace", only with a book open and not in focus mode): navigator and corkboard
toggles, the chapter and scene, Library, Export, Focus, Settings, inspector toggle. Row 3: the
editor's formatting toolbar, in the editor only. Both upper rows sit in the page's `<header>`.

## Consequences
36 px more chrome with a book open. The welcome screen shows row 1 only. At 720 px everything fits
without an overflow menu: the place is cut short and the menus fold into one button, as before.
On macOS row 1 holds only the traffic lights and the title.
