No test says in a comment what it needs, and `docs/pipeline.md` describes how the acceptance check finds that out from the code.

History: full

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/consumer-gate-pin-needed.test.ts
bash -c 'set -euo pipefail; ! git grep -nE "^// (requires|writes|slow-core):" -- packages scripts docs'
```
