# 2. Compile Studio uses tabs above a settings panel and the page canvas

Date: 2026-12-13. Status: accepted.

## Context
A throwaway prototype (not kept in the repo) compared two layouts at 1366×768 and 900 px wide:
(A) a vertical nav rail, the settings panel and the page canvas side by side; (B) a row of tabs
over the settings panel and the canvas.

## Decision
B. At 1366 px it gives the pages about 170 px more width, which matters for facing spreads. At
900 px both stack the panel above the canvas, and A's rail turns into a row of tabs anyway.

## Consequences
The tabs are a `tablist` with arrow keys; the settings panel scrolls on its own; under 1000 px
the panel sits above the canvas with a limited height.
