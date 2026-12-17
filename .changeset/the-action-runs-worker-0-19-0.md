---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.19.0, so its captures change (A11-673). The Tab walk stays in the page: it ends where focus leaves the document, records none of Edge's own controls, ends a lap on the first element's identity, and starts from the document start (A11-666). Each capture starts clean and reads a calmed page: a fresh browser with no history, cookies or storage, reduced motion and animations paused, so a second pass no longer reads a link as `visited` (A11-667). The capture protocol is 27, and captures cached at 25 or 26 are not reused. An install from npm still gets the worker that `@a11ign/screenreader-fleet` pins.
