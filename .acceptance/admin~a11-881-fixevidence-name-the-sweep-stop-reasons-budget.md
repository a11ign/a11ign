The report and the completeness check now know the sweep stop reasons `budget` and `met`: both are `capped` (not `faulted`), both stay incomplete, and each is explained in plain words (A11-881). `browseModeNotEstablished` gets words too, and stays `faulted`.

Take `budget` or `met` out of `KIND_BY_REASON` or `SWEEP_STOP_GLOSS` and these tests fail.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/evidence/src/truncation.test.ts packages/evidence/src/conformance.test.ts
```
