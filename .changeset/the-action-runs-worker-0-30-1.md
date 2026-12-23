---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.30.1 (A11-882). When the Tab walk ends in the browser's own controls, the keyboard goes back to the page before anything is pressed. Before, a page with form fields could report that none was reached.
