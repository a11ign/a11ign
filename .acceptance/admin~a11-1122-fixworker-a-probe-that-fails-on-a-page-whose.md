The report's activation sentence counts the form controls a capture records as never offered to the activation probe (`notReached`), with the reason, and no longer says every control was offered (A11-1122, step 3 of 4).

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm run build'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/evidence/src/conformance.test.ts'
```
