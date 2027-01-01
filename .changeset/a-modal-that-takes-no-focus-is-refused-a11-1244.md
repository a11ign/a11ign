---
"@a11ign/evidence": patch
"a11ign": patch
---

A page that stays sealed by a modal dialog in which nothing takes focus is now refused (`contained`), instead of being reported as the page. `sealingModalRead` reads the new `sealedAfter` field of the worker's `sealedModal` mark; a capture without it is judged as before. The warning for a sealed page now says the screen reader could not read the page.
