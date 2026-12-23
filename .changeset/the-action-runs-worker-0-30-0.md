---
"a11ign": minor
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.30.0, on the same guidepup 0.41.1 and NVDA 2026.3.2 (A11-906). A modal dialog open as the page loads is now read and no longer closed first (unless focus is in a field of a dialog that leaves the rest of the page reachable), dialogs inside frames are recorded, a page's own dialog fails a cold capture at once, and the new `read-only-blank` and `own-nvda-*` faults say what to try. The capture protocol is 50, and captures cached at 41 or below are not reused.
