---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.23.8, so its captures change (A11-771). The Tab walk ends on the page or at its cap, never on the clock; a page that opens a JavaScript dialog fails the capture at once; every capture carries `dialogEvents`; the structure sweeps end on a step plan from the page's census. The capture protocol is 37, and captures cached at 36 or below are not reused. Five new fault codes (`page-js-dialog`, `focus-walk-deadline`, `structure-sweeps-skipped`, `ended-on-error-page`, `page-typed-into`) come with remediation text. An install of the published package still gets the worker that `@a11ign/screenreader-fleet` pins.
