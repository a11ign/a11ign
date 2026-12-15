A11-589, step 1 of 2 (step 2 is the `SECURITY.md` sentences): the CLI explains the `foreign-window` fault, and the core's worker pin moves from `0.13.13` to `0.14.0`, the release that raises it. `package.json` (`dependencies` and `pnpm.overrides`), `pnpm-lock.yaml` and the guard that pins the consumed version move together.

`fault-remediation.test.ts` reads the worker's fault codes from the installed package, so on `0.14.0` it fails until `foreign-window` has an entry. Its new case checks the entry's wording, including that a takeover after the page opened is not minimised. The guard fails if the manifest or the lockfile does not resolve `0.14.0`.

`@a11ign/evidence` declares what the new worker records (`stateChanges[].restored` and `restoreError`, `observed.focusOrder.leftOpen`). `wire-types-describe-the-wire.test.ts` reads those from the installed worker, and `tsc` checks the types.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/fault-remediation.test.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/evidence/src/wire-types-describe-the-wire.test.ts'
```
