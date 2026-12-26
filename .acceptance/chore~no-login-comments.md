No test file declares `// no-token:`, and the lint refuses a new one. atomaut v0.470.5 no longer reads it.

Acceptance:

```bash
bash -c 'set -euo pipefail; ! git grep -nE "^[[:space:]]*(//|/?[*]+)[[:space:]]*no-token" -- packages scripts'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/entry-points.test.ts packages/guards/src/comments-as-data-refused.test.ts
```
