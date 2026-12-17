A11-673 (https://linear.app/a11ign/issue/A11-673/chorefleet-gate-screenreader-worker-0190-on-self-agreement-on-one-box), step 1 of 3: the core resolves `@a11ign/screenreader-worker` 0.19.0, so control can put its `core.commit` on a commit whose lockfile installs 0.19.0 (a box gets its worker release from the core's lockfile).

What the change does: `package.json`'s range and `pnpm.overrides` pin, and `pnpm-lock.yaml`, move the worker from 0.15.0 to 0.19.0; the extraction guard expects 0.19.0; the protocol history gains the 25 to 26 and 26 to 27 entries.

Acceptance:

```bash
pnpm install --frozen-lockfile
# the installed release is 0.19.0 and holds capture protocol 27
grep -q '"version": "0.19.0"' node_modules/@a11ign/screenreader-worker/package.json
grep -rqE 'CAPTURE_PROTOCOL_VERSION = 27' node_modules/@a11ign/screenreader-worker/dist/
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/guards/src/worker-fleet-delete.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/auth/leak-check.test.ts
pnpm run typecheck
grep -q '^## 26 → 27 (2026-12-17)' docs/capture-protocol-version-history.md
```

**What the block shows:** the core installs 0.19.0 with an integrity under every importer that declares the worker, and that release is protocol 27.

**What it does not show:** a capture, or the fleet. The fleet runs `deploy-pins.json`'s `core.commit`, not core `main`; nothing on a box changes until control's pin moves (step 3).
