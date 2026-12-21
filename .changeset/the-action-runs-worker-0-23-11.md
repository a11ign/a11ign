---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.23.11, so its captures change (A11-793). On a frozen page the reload before the Tab walk prepares the page as the first load did, so the deadline sweeps reach the rest of an infinite feed; the focus reset records `startMoved`; and the configured walks no longer type into a focused field. The capture protocol is 38, and captures cached at 37 or below are not reused. No fault code is added.
