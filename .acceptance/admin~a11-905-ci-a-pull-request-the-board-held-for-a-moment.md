A pull request the board holds (`hold:board`) keeps `deliberateRefusals` waiting, so `gate` is not turned red. Nothing is rerun: a code run already red from a hold is rerun by hand, and no job gets a new permission. A failed `ts`, `acceptance` or any other job still fails both kinds of run.

The tests run the shell taken out of the parsed `ci.yml` behind fake `gh`, `agent-org` and `sleep`.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/ci-agreement-step-cancelled.test.ts packages/guards/src/ci-poll-retries-5xx.test.ts
```

no-release: CI workflow, its tests and a doc; no published package changes
