Closes: none — step 1 of 2 of A11-771; the control pin PR and the fleet roll-out close it.

Lands `@a11ign/screenreader-worker` 0.23.8 on main (`^0.23.8` in `dependencies`, `0.23.8` in `pnpm.overrides`, which is what resolves it), so the Action and the core install what the A11-769 gate measured (fj-20261220T201008Z-362e5a: 99.7% overall, focusOrder 99.9%, 63 pages). The extraction guard now names 0.23.8, and the five fault codes the worker adds since 0.20.1 have remediation text, which `fault-remediation.test.ts` requires. The protocol move 31 → 37 is recorded in `docs/capture-protocol-version-history.md`.

What the command proves: the lockfile installs 0.23.8 at protocol 37 with the integrity npm reports, the NVDA pin did not move, and the guard and remediation tests pass. On main the install is 0.20.1, so the first checks fail there.

Acceptance:
pnpm install --frozen-lockfile && grep -q '"version": "0.23.8"' node_modules/@a11ign/screenreader-worker/package.json && grep -rqE 'CAPTURE_PROTOCOL_VERSION = 37' node_modules/@a11ign/screenreader-worker/dist/ && test "$(npm view @a11ign/screenreader-worker@0.23.8 dist.integrity)" = "$(node -e "const y=require('yaml');console.log(y.parse(require('fs').readFileSync('pnpm-lock.yaml','utf8')).packages['@a11ign/screenreader-worker@0.23.8'].resolution.integrity)")" && grep -q '"@guidepup/setup": "0.29.3"' package.json && pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/cli/src/fault-remediation.test.ts
