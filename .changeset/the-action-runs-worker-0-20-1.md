---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.20.1, so its captures change (A11-696). Sweeps start at the document's end and walk the page once from it, a Tab walk begins inside an open modal dialog, a capture refused for a foreground shell or foreign window is retaken, and a worker that is asked for `frozenPage` captures the page with outside requests blocked. The capture protocol is 31, and captures cached at 28 or below are not reused. An install from npm still gets the worker that `@a11ign/screenreader-fleet` pins.
