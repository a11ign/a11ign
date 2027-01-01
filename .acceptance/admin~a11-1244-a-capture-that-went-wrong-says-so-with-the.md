A page still sealed by a modal dialog after the worker's entry is `contained`, whether or not anything in the dialog took focus (`sealedAfter: true` on the last `sealedModal` mark). `sealedAfter` `false`, `null` or absent is judged as before. The warning, the remediation text, the Action's summary and the docs no longer say the dialog was what was read.

The marks in these tests are built by hand from the worker's shape (screenreader-worker #307); no box capture of a modal that takes no focus was taken. Without the `sealedAfter` condition in `packages/evidence/src/verify.ts`, the first A11-1244 test fails.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm run build'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/evidence/src/verify.test.ts packages/cli/src/report.test.ts packages/cli/src/sealed-capture.test.ts packages/cli/src/action/summary.test.ts packages/cli/src/fault-remediation.test.ts'
```
