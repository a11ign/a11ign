---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.14.0 (capture protocol 25), so its captures change (A11-589). A disclosure button the sweep opened is pressed a second time to close it before the Tab walk, so its handler runs twice, and one not shown closed again is listed in `observed.focusOrder.leftOpen`. What is only inside a disclosure that closed is no longer swept or pressed, so a form behind a "Show search" button can now report no form changes, and a `forms` config may not find its fields there. When another window, such as Edge's Copilot or Microsoft 365 Copilot, holds the foreground as the page opens, the worker minimises it and tries again. A capture whose foreground it still holds, or takes while the page is being read, fails with `foreign-window`, and the CLI says what happened, what to try and where to look. An install from npm still gets the worker that `@a11ign/screenreader-fleet` 0.14.0 pins, 0.13.13.
