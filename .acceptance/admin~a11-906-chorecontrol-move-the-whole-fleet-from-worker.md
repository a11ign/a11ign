The GitHub Action runs `@a11ign/screenreader-worker` 0.30.0 (guidepup 0.41.1, NVDA 2026.3.2, capture protocol 50), with a remediation for each of its nine new fault codes (A11-906, step 1 of 3).

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/auth/leak-check.test.ts packages/evidence/src/wire-request-describes-the-wire.test.ts
```
