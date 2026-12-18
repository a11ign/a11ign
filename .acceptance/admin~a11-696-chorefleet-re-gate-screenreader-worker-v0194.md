A11-696 (https://linear.app/a11ign/issue/A11-696/chorefleet-re-gate-screenreader-worker-v0194-on-the-8-trial-boxes-move), step 2 of 3 (the owner's Decision of 12:45 gates v0.20.1 in place of v0.19.4): the core resolves `@a11ign/screenreader-worker` 0.20.1, so control can put `--trial-core` and `core.commit` on a commit whose lockfile installs 0.20.1.

What the change does: `package.json`'s range and `pnpm.overrides` pin, and `pnpm-lock.yaml`, move the worker from 0.19.4 to 0.20.1; the extraction guard expects 0.20.1; the protocol history gains the 28 to 29, 29 to 30 and 30 to 31 entries.

Acceptance:

```bash
pnpm install --frozen-lockfile
# the installed release is 0.20.1 and holds capture protocol 31
grep -q '"version": "0.20.1"' node_modules/@a11ign/screenreader-worker/package.json
grep -rqE 'CAPTURE_PROTOCOL_VERSION = 31' node_modules/@a11ign/screenreader-worker/dist/
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/guards/src/worker-fleet-delete.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/auth/leak-check.test.ts
pnpm run typecheck
grep -q '^## 30 → 31 (2026-12-18)' docs/capture-protocol-version-history.md
grep -q '"@guidepup/setup": "0.29.3"' package.json
```

**What the block shows:** the core installs 0.20.1 with an integrity under every importer that declares the worker, that release is protocol 31, and `@guidepup/setup` (the NVDA pin) has not moved.

**What it does not show:** a capture, or the fleet. The fleet runs `deploy-pins.json`'s `core.commit`, not core `main`; nothing on a box changes until the control step.
