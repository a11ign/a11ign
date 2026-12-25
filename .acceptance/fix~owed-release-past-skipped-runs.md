When a pin repair merges to `main` after this change, `consumer-gate-pin.yml` starts the release again if the newest release run that a commit status did not start died in `consumer-gate / check-pin`.

Acceptance:
```bash
pnpm install --frozen-lockfile
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/consumer-gate-pin-needed.test.ts
```
