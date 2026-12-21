The left-the-site cut (`@a11ign/evidence`) learns the worker's `press` step (A11-808): when a capture's `probeOrder` mark names `press`, a press that left the site keeps every list and the Tab walk, and only what was read after the presses is not examined. A capture whose mark does not name it is cut exactly as before.

Without the change `press` is not a phase the reader knows, so the recorded excursion is ignored the two `A11-808` press-excursion tests fail, and the typecheck fails because `CaptureResult` cannot hold a `press` excursion.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm install --frozen-lockfile && pnpm run typecheck; node packages/guards/src/assert-glob-not-empty.ts packages/evidence/src/left-site.test.ts --min=1 --run --runner=rstest'
```
