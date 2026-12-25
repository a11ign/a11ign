---
"@a11ign/evidence": patch
"@a11ign/judge": patch
"a11ign": patch
---

A page that a modal dialog seals is read from inside the dialog, and is now refused (`contained`) however small it is, instead of being reported as the page. A doubted capture's text report prints no findings, outcomes or conformance statements, `--compare-axe` says a11ign did not run, and `--evidence-pack` writes no pack. `--json` still carries the result with `captureVerified: false`, and its `earl` block asserts nothing.

`layerOf` reads a criterion number in linear time; it answers the same for every real criterion.
