# Toolbars and drop-downs: research notes

Question: how do desktop apps separate application menus from workspace controls, and how should
an app-drawn drop-down behave? Gathered 2026-12-14. Every claim has a link.

## Findings

- **VS Code** splits the window into the Activity Bar ("a core navigation surface"), sidebars,
  editor, panel and status bar, each with its own toolbar: View, Sidebar, Editor and Panel
  toolbars. Editor Actions are "icon buttons in the Editor Toolbar", scoped to the editor; the
  Command Palette and context menus are separate. The overview page does not describe the title bar.
  <https://code.visualstudio.com/api/ux-guidelines/overview>
- **Obsidian** has a ribbon on the left "when turned on", sidebars that "can be collapsed", tab
  groups in the centre and a status bar. Its help page does not describe an app menu bar.
  <https://obsidian.md/help/User+interface/Workspace>
- **WAI-ARIA APG select-only combobox**: `role=combobox` on the button; "DOM focus remains on
  the combobox"; the lit option is its `aria-activedescendant`. Closed: ↓, Enter and Space open it
  on the current value; Home and End open it at the first or last option; letters open it at a
  match, and the same letter again cycles. Open: ↑↓ stop at the ends; Enter and Space choose and
  close; Escape closes and keeps the value; Tab chooses and moves on.
  <https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/>

## What RoseWarq takes

- Three rows, each with one job: the menu bar (menus and the book's title), a workspace toolbar
  (panel toggles, where the writer is, the book's actions) and the editor's formatting toolbar.
  See `docs/adr/0005-toolbar-rows.md`.
- `ui/Select.tsx` follows the APG pattern, with two differences: Tab closes without choosing, as
  a native `<select>` does, and PageUp/PageDown and Alt+arrows are not handled (lists are short).
