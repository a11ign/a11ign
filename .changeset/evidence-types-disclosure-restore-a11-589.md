---
"@a11ign/evidence": patch
---

`CaptureInteraction.stateChanges[]` declares `restored?: boolean | null` and `restoreError?: string`, and `CaptureResult.observed[]` declares `leftOpen?: string[]` (A11-589): what `@a11ign/screenreader-worker` 0.14.0 records about closing the disclosures it opened before the Tab walk. Absent on a capture from an earlier worker. A type-only addition.
