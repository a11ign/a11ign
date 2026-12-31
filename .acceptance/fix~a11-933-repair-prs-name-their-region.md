The pull requests that `consumer-gate-pin.yml` and `docs-pin-write.yml` open name every path they change on an `Outside-Region:` line of its own.

Acceptance:

```bash
pnpm exec rstest run --config=scripts/rstest/rstest.config.ts packages/guards/src/repair-prs-name-their-region.test.ts
```
