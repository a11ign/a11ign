---
"a11ign": minor
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.46.0, still on guidepup 0.41.1 and NVDA 2026.3.2 (A11-933). Each capture starts with a new NVDA and a new browser profile, and a page that was not read fails instead of passing as an empty one. The capture protocol is 68, and captures cached at 52 or below are not reused. The CLI explains four more worker errors: `page-not-read`, `read-through-uia`, `edge-frozen` and `own-nvda-no-document`.

A worker you run yourself reads with its own NVDA build from 0.46.0. To keep guidepup's NVDA, start it with `A11Y_SCREEN_READER_BACKEND=guidepup`.
