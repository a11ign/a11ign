A release that died on the stale consumer-gate pin is dispatched again once the pin is repaired, also when runs started by a commit status sit above it.

Acceptance:
```bash
pnpm install --frozen-lockfile
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/consumer-gate-pin-needed.test.ts
```
