The left-the-site cut (`@a11ign/evidence`) learns the worker's `press` step (A11-808): when a capture's `probeOrder` mark names `press`, a press that left the site keeps every list and the Tab walk, and only what was read after the presses is not examined. A capture whose mark does not name it is cut exactly as before.

Without the change `press` is not a phase the reader knows, so the recorded excursion is ignored and the three `A11-808` press tests fail.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm install --frozen-lockfile >/dev/null; node packages/guards/src/assert-glob-not-empty.ts packages/evidence/src/left-site.test.ts --min=1 --run --runner=rstest'
```
