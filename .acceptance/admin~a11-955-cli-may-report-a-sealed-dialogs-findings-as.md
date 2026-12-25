A capture read inside a modal that seals the page is `contained`, whatever the census counts. A doubted capture is reported as not read by the text report, `--compare-axe` and `--evidence-pack`; `--json` marks it. A sealed capture is taken once.

The fixture is trimmed from the real captures of fleet job `fj-20261222T231231Z-2d27cd`. The CLI tests run the real CLI against a loopback worker with a stub in place of the Python scorer. Remove both `sealingModalRead(capture) !== null` lines from `packages/evidence/src/verify.ts` and seven tests fail.

The Action's stale-pack cleanup is tested by running the capture step's own shell over a pack an earlier run left; with `rm` made a no-op that test fails.

`layerOf` bounds the digits it reads, by the ticket's Decisions (2026-12-25); its test times a 100,000-digit string.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm run build'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/evidence/src/verify.test.ts packages/cli/src/report.test.ts packages/cli/src/sealed-capture.test.ts packages/cli/src/action/summary.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/multi-page.test.ts packages/cli/src/evidence-pack-wiring.test.ts packages/cli/src/forms/open-check.test.ts packages/judge/src/layers.test.ts'
```
