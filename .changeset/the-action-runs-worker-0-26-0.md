---
"a11ign": minor
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.26.0 on `@guidepup/guidepup` 0.41.1, so it drives **NVDA 2026.3.2** instead of 2026.1.1, and announcements can differ (A11-813). This fixes GHSA-pgj9-93hp-rgjq and GHSA-39p5-r5x9-2v8x. **Node 24 or later is now required:** the Action's `node-version` input defaults to 24, and a workflow that sets an older one fails at install. The capture protocol is 41, and captures cached at 38 or below are not reused. Controls are pressed only after the page has been read, and a sweep from the top records the page's first element.
