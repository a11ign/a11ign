The report says `cantTell`, not `inapplicable`, for 2.4.1 and 2.4.2 when the capture's link press was not measured (`routeChange.error`, or `announced: null`), and the published capture type declares that record (A11-1105, step 1 of 4).

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm run build'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/judge/src/outcomes.test.ts packages/judge/src/rules.test.ts packages/evidence/src/wire-types-describe-the-wire.test.ts'
bash -c 'set -euo pipefail; pnpm run typecheck'
```
