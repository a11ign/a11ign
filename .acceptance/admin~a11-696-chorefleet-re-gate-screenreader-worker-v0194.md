A11-696 (https://linear.app/a11ign/issue/A11-696/chorefleet-re-gate-screenreader-worker-v0194-on-the-8-trial-boxes-move), step 1 of 2: the core resolves `@a11ign/screenreader-worker` 0.19.4, so control can put `--trial-core` and `core.commit` on a commit whose lockfile installs 0.19.4 (a box gets its worker release from the core's lockfile).

What the change does: `package.json`'s range and `pnpm.overrides` pin, and `pnpm-lock.yaml`, move the worker from 0.19.0 to 0.19.4; the extraction guard expects 0.19.4; the protocol history gains the 27 to 28 entry.

Acceptance:

```bash
pnpm install --frozen-lockfile
# the installed release is 0.19.4 and holds capture protocol 28
grep -q '"version": "0.19.4"' node_modules/@a11ign/screenreader-worker/package.json
grep -rqE 'CAPTURE_PROTOCOL_VERSION = 28' node_modules/@a11ign/screenreader-worker/dist/
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/guards/src/worker-fleet-delete.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/auth/leak-check.test.ts
pnpm run typecheck
grep -q '^## 27 → 28 (2026-12-17)' docs/capture-protocol-version-history.md
grep -q '"@guidepup/setup": "0.29.3"' package.json
```

**What the block shows:** the core installs 0.19.4 with an integrity under every importer that declares the worker, that release is protocol 28, and `@guidepup/setup` (the NVDA pin) has not moved.

**What it does not show:** a capture, or the fleet. The fleet runs `deploy-pins.json`'s `core.commit`, not core `main`; nothing on a box changes until step 2.
