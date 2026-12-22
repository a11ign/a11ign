The GitHub Action runs `@a11ign/screenreader-worker` 0.26.0 on guidepup 0.41.1 (NVDA 2026.3.2) and needs Node 24 (A11-813, step 3 of 5).

The extraction guard fails if the installed worker is not 0.26.0.

Acceptance:

```bash
pnpm install --frozen-lockfile && pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts
```
