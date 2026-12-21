Closes: none — step 1 of 3 of A11-793; control's pin pull request and the fleet roll-out close it.

Lands `@a11ign/screenreader-worker` 0.23.11 on main (`^0.23.11` in `dependencies`, `0.23.11` in `pnpm.overrides`, which is what resolves it), so the Action and the core install what the A11-793 gate measured on the fleet. The extraction guard now names 0.23.11, and the protocol move 37 → 38 is recorded in `docs/capture-protocol-version-history.md`.

What the command proves: the lockfile installs 0.23.11 at protocol 38 with the integrity npm reports, the NVDA pin did not move, and the guard test passes. On main the install is 0.23.8, so the first checks fail there.

Acceptance:
pnpm install --frozen-lockfile && grep -q '"version": "0.23.11"' node_modules/@a11ign/screenreader-worker/package.json && grep -rqE 'CAPTURE_PROTOCOL_VERSION = 38' node_modules/@a11ign/screenreader-worker/dist/ && test "$(npm view @a11ign/screenreader-worker@0.23.11 dist.integrity)" = "$(node -e "const y=require('yaml');console.log(y.parse(require('fs').readFileSync('pnpm-lock.yaml','utf8')).packages['@a11ign/screenreader-worker@0.23.11'].resolution.integrity)")" && grep -q '"@guidepup/setup": "0.29.3"' package.json && pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts
